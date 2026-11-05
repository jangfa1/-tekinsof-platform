import { and, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { writeAudit } from "../audit/audit.ts";
import { type Actor, can } from "../auth/permissions.ts";
import type { DbOrTx } from "../db/client.ts";
import { leads, opportunities, outbox, quotes, users } from "../db/schema.ts";
import { err, ok, type Result, validationError } from "../result.ts";
import { openStages } from "../sales/opportunities.ts";

// Quotes that have not reached the client yet move with their opportunity; sent, accepted or
// rejected ones keep the seller who issued them (history).
export const movableQuoteStatuses = ["borrador", "pendiente_aprobacion", "aprobada"] as const;

export type ReassignSummary = { leads: number; opportunities: number; quotes: number };

const toUserId = z.string().trim().min(1, "Elige a quién reasignar");

const reassignLeadsInput = z.object({
  leadIds: z.array(z.uuid()).min(1, "Selecciona al menos un lead").max(200, "Máximo 200 leads"),
  toUserId,
});

const reassignPortfolioInput = z
  .object({ fromUserId: z.string().trim().min(1, "Elige de quién reasignar"), toUserId })
  .refine((v) => v.fromUserId !== v.toUserId, {
    path: ["toUserId"],
    message: "Elige a otra persona",
  });

const notOwnedBy = (column: typeof leads.ownerId | typeof opportunities.ownerId, userId: string) =>
  or(isNull(column), ne(column, userId));

async function findAssignee(db: DbOrTx, userId: string) {
  const [user] = await db
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        eq(users.id, userId),
        eq(users.isActive, true),
        inArray(users.role, ["ventas", "gerencia"]),
      ),
    );
  return user;
}

const invalidAssignee = () =>
  err("VALIDATION_ERROR", "Datos inválidos", { toUserId: "Elige un vendedor activo" });

// Moves the leads and opportunities to `to`, with the opportunities' unsent quotes; one audit row
// per lead and per opportunity, and one `lead/reassigned` event so the new owner is told.
async function transfer(
  tx: DbOrTx,
  actor: Actor,
  to: string,
  leadRows: { id: string; ownerId: string | null }[],
  opportunityRows: { id: string; ownerId: string }[],
  now: Date,
): Promise<ReassignSummary> {
  const leadIds = leadRows.map((row) => row.id);
  const opportunityIds = opportunityRows.map((row) => row.id);
  if (leadIds.length > 0) {
    await tx.update(leads).set({ ownerId: to, assignedAt: now }).where(inArray(leads.id, leadIds));
  }
  let movedQuotes: { opportunityId: string }[] = [];
  if (opportunityIds.length > 0) {
    await tx
      .update(opportunities)
      .set({ ownerId: to })
      .where(inArray(opportunities.id, opportunityIds));
    movedQuotes = await tx
      .update(quotes)
      .set({ ownerId: to })
      .where(
        and(
          inArray(quotes.opportunityId, opportunityIds),
          inArray(quotes.status, [...movableQuoteStatuses]),
        ),
      )
      .returning({ opportunityId: quotes.opportunityId });
  }
  for (const row of leadRows) {
    await writeAudit(tx, {
      actorId: actor.id,
      action: "lead.reassigned",
      targetType: "lead",
      targetId: row.id,
      metadata: { from: row.ownerId, to },
    });
  }
  for (const row of opportunityRows) {
    await writeAudit(tx, {
      actorId: actor.id,
      action: "opportunity.reassigned",
      targetType: "opportunity",
      targetId: row.id,
      metadata: {
        from: row.ownerId,
        to,
        quotes: movedQuotes.filter((quote) => quote.opportunityId === row.id).length,
      },
    });
  }
  if (leadIds.length > 0 || opportunityIds.length > 0) {
    await tx.insert(outbox).values({
      eventName: "lead/reassigned",
      payload: { leadIds, opportunityIds, toUserId: to, actorId: actor.id },
    });
  }
  return {
    leads: leadIds.length,
    opportunities: opportunityIds.length,
    quotes: movedQuotes.length,
  };
}

// Gerencia picks leads (detail page or the list's checkboxes) and gives them to another seller.
export async function reassignLeads(
  db: DbOrTx,
  actor: Actor,
  input: z.input<typeof reassignLeadsInput>,
  now: Date = new Date(),
): Promise<Result<ReassignSummary>> {
  if (!can(actor, "leads.assign")) return err("FORBIDDEN", "Solo Gerencia puede reasignar leads");
  const parsed = reassignLeadsInput.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);
  const { toUserId: to } = parsed.data;
  const leadIds = [...new Set(parsed.data.leadIds)];
  if (!(await findAssignee(db, to))) return invalidAssignee();

  return db.transaction(async (tx) => {
    const found = await tx
      .select({ id: leads.id, ownerId: leads.ownerId })
      .from(leads)
      .where(and(inArray(leads.id, leadIds), isNull(leads.deletedAt)))
      .for("update");
    if (found.length === 0) return err("NOT_FOUND", "Lead no encontrado");
    const leadRows = found.filter((row) => row.ownerId !== to);
    if (leadRows.length === 0) {
      return err("CONFLICT", "Los leads elegidos ya pertenecen a esa persona");
    }
    const opportunityRows = await tx
      .select({ id: opportunities.id, ownerId: opportunities.ownerId })
      .from(opportunities)
      .where(
        and(
          inArray(
            opportunities.leadId,
            leadRows.map((row) => row.id),
          ),
          inArray(opportunities.stage, [...openStages]),
          isNull(opportunities.deletedAt),
          notOwnedBy(opportunities.ownerId, to),
        ),
      )
      .for("update");
    return ok(await transfer(tx, actor, to, leadRows, opportunityRows, now));
  });
}

// A seller leaves: every lead they own and every open opportunity they own (with its unsent
// quotes) goes to someone else in one step.
export async function reassignPortfolio(
  db: DbOrTx,
  actor: Actor,
  input: z.input<typeof reassignPortfolioInput>,
  now: Date = new Date(),
): Promise<Result<ReassignSummary>> {
  if (!can(actor, "leads.assign")) return err("FORBIDDEN", "Solo Gerencia puede reasignar leads");
  const parsed = reassignPortfolioInput.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);
  const { fromUserId: from, toUserId: to } = parsed.data;
  if (!(await findAssignee(db, to))) return invalidAssignee();

  return db.transaction(async (tx) => {
    const leadRows = await tx
      .select({ id: leads.id, ownerId: leads.ownerId })
      .from(leads)
      .where(and(eq(leads.ownerId, from), isNull(leads.deletedAt)))
      .for("update");
    const opportunityRows = await tx
      .select({ id: opportunities.id, ownerId: opportunities.ownerId })
      .from(opportunities)
      .where(
        and(
          eq(opportunities.ownerId, from),
          inArray(opportunities.stage, [...openStages]),
          isNull(opportunities.deletedAt),
        ),
      )
      .for("update");
    return ok(await transfer(tx, actor, to, leadRows, opportunityRows, now));
  });
}

// What a seller still holds: shown before deactivating them.
export async function countPortfolio(
  db: DbOrTx,
  userId: string,
): Promise<{ leads: number; opportunities: number }> {
  const [leadCount] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(leads)
    .where(and(eq(leads.ownerId, userId), isNull(leads.deletedAt)));
  const [opportunityCount] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(opportunities)
    .where(
      and(
        eq(opportunities.ownerId, userId),
        inArray(opportunities.stage, [...openStages]),
        isNull(opportunities.deletedAt),
      ),
    );
  return { leads: leadCount?.n ?? 0, opportunities: opportunityCount?.n ?? 0 };
}
