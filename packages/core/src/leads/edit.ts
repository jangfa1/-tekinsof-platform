import { and, eq, isNull } from "drizzle-orm";
import type { z } from "zod";
import { writeAudit } from "../audit/audit.ts";
import { changedFields } from "../audit/changes.ts";
import { type Actor, can } from "../auth/permissions.ts";
import { normalizePhonePe } from "../crm/accounts.ts";
import type { DbOrTx } from "../db/client.ts";
import { leads } from "../db/schema.ts";
import { err, ok, type Result, validationError } from "../result.ts";
import { editLeadInput } from "./schemas.ts";

// Fixes the data a lead arrived with. The owner (or Gerencia) may do it; the audit row keeps the
// previous values. Attribution, consent and status are not editable here.
export async function updateLeadDetails(
  db: DbOrTx,
  actor: Actor,
  input: z.input<typeof editLeadInput>,
): Promise<Result<{ leadId: string; changed: string[] }>> {
  const parsed = editLeadInput.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);
  const { leadId, phone: rawPhone, ...data } = parsed.data;
  const phone = rawPhone ? normalizePhonePe(rawPhone) : null;
  if (rawPhone && !phone) {
    return err("VALIDATION_ERROR", "Datos inválidos", { phone: "Teléfono inválido" });
  }
  const values = {
    fullName: data.fullName,
    email: data.email ?? null,
    phone,
    companyName: data.companyName ?? null,
    serviceInterest: data.serviceInterest ?? null,
    message: data.message ?? null,
  };

  return db.transaction(async (tx) => {
    const [lead] = await tx
      .select({
        ownerId: leads.ownerId,
        fullName: leads.fullName,
        email: leads.email,
        phone: leads.phone,
        companyName: leads.companyName,
        serviceInterest: leads.serviceInterest,
        message: leads.message,
      })
      .from(leads)
      .where(and(eq(leads.id, leadId), isNull(leads.deletedAt)))
      .for("update");
    if (!lead) return err("NOT_FOUND", "Lead no encontrado");
    if (!can(actor, "leads.update_own", { ownerId: lead.ownerId })) {
      return err("FORBIDDEN", "Solo el dueño del lead o Gerencia pueden editarlo");
    }
    const { ownerId, ...before } = lead;
    const changes = changedFields(before, values);
    const changed = Object.keys(changes);
    if (changed.length === 0) return ok({ leadId, changed });
    await tx.update(leads).set(values).where(eq(leads.id, leadId));
    await writeAudit(tx, {
      actorId: actor.id,
      action: "lead.updated",
      targetType: "lead",
      targetId: leadId,
      metadata: { changes },
    });
    return ok({ leadId, changed });
  });
}
