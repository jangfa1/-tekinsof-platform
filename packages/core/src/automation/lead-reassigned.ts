import { asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import type { DbOrTx } from "../db/client.ts";
import { leads, opportunities, users } from "../db/schema.ts";
import { escapeHtml, type Mailer } from "../integrations/graph.ts";
import { ok, type Result, validationError } from "../result.ts";

export type LeadReassignedDeps = { mailer: Mailer; systemSender: string; crmBaseUrl: string };

const payload = z.object({
  leadIds: z.array(z.uuid()).default([]),
  opportunityIds: z.array(z.uuid()).default([]),
  toUserId: z.string().min(1),
});

const LISTED = 20;

// `lead/reassigned`: one email to the new owner listing what they received. Only rows they still
// own are listed, so a quick second reassignment never tells them about work that left again.
export async function handleLeadReassigned(
  db: DbOrTx,
  deps: LeadReassignedDeps,
  input: unknown,
): Promise<Result<{ notified: boolean }>> {
  const parsed = payload.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);
  const { leadIds, opportunityIds, toUserId } = parsed.data;
  const [owner] = await db
    .select({ name: users.name, email: users.email, isActive: users.isActive })
    .from(users)
    .where(eq(users.id, toUserId));
  if (!owner?.isActive) return ok({ notified: false });

  const leadRows = leadIds.length
    ? await db
        .select({ id: leads.id, name: leads.fullName, ownerId: leads.ownerId })
        .from(leads)
        .where(inArray(leads.id, leadIds))
        .orderBy(asc(leads.fullName))
    : [];
  const opportunityRows = opportunityIds.length
    ? await db
        .select({ id: opportunities.id, name: opportunities.title, ownerId: opportunities.ownerId })
        .from(opportunities)
        .where(inArray(opportunities.id, opportunityIds))
        .orderBy(asc(opportunities.title))
    : [];
  const mineLeads = leadRows.filter((row) => row.ownerId === toUserId);
  const mineOpportunities = opportunityRows.filter((row) => row.ownerId === toUserId);
  if (mineLeads.length === 0 && mineOpportunities.length === 0) return ok({ notified: false });

  const list = (rows: { id: string; name: string }[], path: string) => {
    const items = rows
      .slice(0, LISTED)
      .map(
        (row) =>
          `<li><a href="${escapeHtml(`${deps.crmBaseUrl}/${path}/${row.id}`)}">${escapeHtml(row.name)}</a></li>`,
      );
    const more = rows.length > LISTED ? `<li>y ${rows.length - LISTED} más</li>` : "";
    return `<ul>${items.join("")}${more}</ul>`;
  };
  const parts = [
    mineLeads.length ? `${mineLeads.length} lead${mineLeads.length === 1 ? "" : "s"}` : "",
    mineOpportunities.length
      ? `${mineOpportunities.length} oportunidad${mineOpportunities.length === 1 ? "" : "es"}`
      : "",
  ].filter(Boolean);
  const summary = parts.join(" y ");

  const sent = await deps.mailer.send({
    from: deps.systemSender,
    to: [owner.email],
    subject: `Se te reasignaron ${summary}`,
    html: [
      `<p>Hola ${escapeHtml(owner.name)}, Gerencia te reasignó ${escapeHtml(summary)}.</p>`,
      mineLeads.length ? `<p><strong>Leads</strong></p>${list(mineLeads, "leads")}` : "",
      mineOpportunities.length
        ? `<p><strong>Oportunidades</strong></p>${list(mineOpportunities, "oportunidades")}`
        : "",
      "<p>Revisa su historial en el CRM antes del siguiente contacto.</p>",
    ].join(""),
  });
  return ok({ notified: sent.ok });
}
