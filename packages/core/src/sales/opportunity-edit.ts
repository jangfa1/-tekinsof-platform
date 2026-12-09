import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { writeAudit } from "../audit/audit.ts";
import { changedFields } from "../audit/changes.ts";
import { type Actor, can } from "../auth/permissions.ts";
import { listCompanyOptions } from "../crm/contact-queries.ts";
import type { DbOrTx } from "../db/client.ts";
import { companies, contacts, opportunities, quotes } from "../db/schema.ts";
import { movableQuoteStatuses } from "../leads/reassign.ts";
import { err, ok, type Result, validationError } from "../result.ts";
import { openStages } from "./opportunities.ts";

const blank = (value: unknown) => (value === "" || value === null ? undefined : value);

export const editOpportunityInput = z.object({
  opportunityId: z.uuid(),
  title: z.string().trim().min(2, "Indica un título").max(200),
  amountCents: z.number("Monto inválido").int("Monto inválido").min(0, "Monto inválido"),
  currency: z.enum(["PEN", "USD"], "Moneda inválida"),
  expectedCloseOn: z.preprocess(blank, z.iso.date("Fecha inválida").optional()),
  companyId: z.preprocess(blank, z.uuid("Empresa inválida").optional()),
  contactId: z.preprocess(blank, z.uuid("Contacto inválido").optional()),
});

// Corrects an opportunity's data. Open ones: their owner or Gerencia. Won or lost ones change the
// sales figures, so only Gerencia. A new company or contact also reaches the quotes that have not
// been sent yet, so the document the client receives shows the corrected data.
export async function updateOpportunity(
  db: DbOrTx,
  actor: Actor,
  input: z.input<typeof editOpportunityInput>,
): Promise<Result<{ opportunityId: string; changed: string[] }>> {
  const parsed = editOpportunityInput.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);
  const { opportunityId, ...data } = parsed.data;
  const values = {
    title: data.title,
    amountCents: data.amountCents,
    currency: data.currency,
    expectedCloseOn: data.expectedCloseOn ?? null,
    companyId: data.companyId ?? null,
    contactId: data.contactId ?? null,
  };

  if (values.companyId) {
    const [company] = await db
      .select({ id: companies.id })
      .from(companies)
      .where(and(eq(companies.id, values.companyId), isNull(companies.deletedAt)));
    if (!company)
      return err("VALIDATION_ERROR", "Datos inválidos", { companyId: "Empresa no encontrada" });
  }
  if (values.contactId) {
    const [contact] = await db
      .select({ companyId: contacts.companyId })
      .from(contacts)
      .where(and(eq(contacts.id, values.contactId), isNull(contacts.deletedAt)));
    if (!contact)
      return err("VALIDATION_ERROR", "Datos inválidos", { contactId: "Contacto no encontrado" });
    if (contact.companyId && values.companyId && contact.companyId !== values.companyId) {
      return err("VALIDATION_ERROR", "Datos inválidos", {
        contactId: "El contacto pertenece a otra empresa",
      });
    }
  }

  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        ownerId: opportunities.ownerId,
        stage: opportunities.stage,
        title: opportunities.title,
        amountCents: opportunities.amountCents,
        currency: opportunities.currency,
        expectedCloseOn: opportunities.expectedCloseOn,
        companyId: opportunities.companyId,
        contactId: opportunities.contactId,
      })
      .from(opportunities)
      .where(and(eq(opportunities.id, opportunityId), isNull(opportunities.deletedAt)))
      .for("update");
    if (!row) return err("NOT_FOUND", "Oportunidad no encontrada");
    const { ownerId, stage, ...before } = row;
    const open = (openStages as readonly string[]).includes(stage);
    const allowed = open
      ? can(actor, "opportunities.write_own", { ownerId })
      : can(actor, "opportunities.write_any");
    if (!allowed) {
      return err(
        "FORBIDDEN",
        open ? "Sin permiso" : "Solo Gerencia puede editar una oportunidad cerrada",
      );
    }
    const changes = changedFields(before, values);
    const changed = Object.keys(changes);
    if (changed.length === 0) return ok({ opportunityId, changed });
    await tx.update(opportunities).set(values).where(eq(opportunities.id, opportunityId));
    if (changes.companyId || changes.contactId) {
      await tx
        .update(quotes)
        .set({ companyId: values.companyId, contactId: values.contactId })
        .where(
          and(
            eq(quotes.opportunityId, opportunityId),
            inArray(quotes.status, [...movableQuoteStatuses]),
          ),
        );
    }
    await writeAudit(tx, {
      actorId: actor.id,
      action: "opportunity.updated",
      targetType: "opportunity",
      targetId: opportunityId,
      metadata: { changes },
    });
    return ok({ opportunityId, changed });
  });
}

// Options for the edit form's selects.
export async function listAccountOptions(db: DbOrTx) {
  const [companyRows, contactRows] = await Promise.all([
    listCompanyOptions(db),
    db
      .select({ id: contacts.id, name: contacts.fullName, companyName: companies.name })
      .from(contacts)
      .leftJoin(companies, eq(contacts.companyId, companies.id))
      .where(isNull(contacts.deletedAt))
      .orderBy(contacts.fullName),
  ]);
  return { companies: companyRows, contacts: contactRows };
}
