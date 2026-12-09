"use server";

import { getDb } from "@tekinsof/core/db/client";
import { type activityTypes, addActivity, completeActivity } from "@tekinsof/core/leads/activities";
import { decimalToCents } from "@tekinsof/core/marketing/spend";
import { closeOpportunity } from "@tekinsof/core/sales/opportunities";
import { updateOpportunity } from "@tekinsof/core/sales/opportunity-edit";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { fieldErrors } from "@/components/edit-controls";
import { authorize } from "@/lib/actor";

const str = (formData: FormData, name: string) => String(formData.get(name) ?? "");

function back(id: string, params: Record<string, string>): never {
  redirect(`/oportunidades/${id}?${new URLSearchParams(params).toString()}`);
}

function failure(
  id: string,
  error: { message: string; fields?: Record<string, string> },
  editing = false,
): never {
  back(id, { ...fieldErrors(error), ...(editing ? { editar: "datos" } : {}) });
}

export async function close(formData: FormData) {
  const id = str(formData, "opportunityId");
  const actor = await authorize("opportunities.read");
  if (!actor.ok) failure(id, actor.error);
  const result = await closeOpportunity(getDb(), actor.data, {
    opportunityId: id,
    outcome: str(formData, "outcome") as "ganada" | "perdida",
    lostReason: str(formData, "lostReason"),
  });
  if (!result.ok) failure(id, result.error);
  back(id, { ok: result.data.stage === "ganada" ? "¡Oportunidad ganada!" : "Oportunidad cerrada" });
}

export async function logActivity(formData: FormData) {
  const id = str(formData, "opportunityId");
  const actor = await authorize("opportunities.read");
  if (!actor.ok) failure(id, actor.error);
  const due = str(formData, "dueAt");
  const result = await addActivity(getDb(), actor.data, {
    opportunityId: id,
    type: str(formData, "type") as (typeof activityTypes)[number],
    subject: str(formData, "subject"),
    notes: str(formData, "notes"),
    // <input type="datetime-local"> has no zone: it is Lima wall time (UTC−05:00, no DST).
    dueAt: due ? `${due}:00-05:00` : undefined,
  });
  if (!result.ok) failure(id, result.error);
  back(id, { ok: "Actividad registrada" });
}

export async function finishActivity(formData: FormData) {
  const id = str(formData, "opportunityId");
  const actor = await authorize("opportunities.read");
  if (!actor.ok) failure(id, actor.error);
  const result = await completeActivity(getDb(), actor.data, str(formData, "activityId"));
  if (!result.ok) failure(id, result.error);
  back(id, { ok: "Actividad completada" });
}

export async function editOpportunity(formData: FormData) {
  const id = str(formData, "opportunityId");
  const actor = await authorize("opportunities.read");
  if (!actor.ok) failure(id, actor.error);
  const amountCents = decimalToCents(str(formData, "amount") || "0");
  if (amountCents === null) {
    failure(id, { message: "Datos inválidos", fields: { amountCents: "Monto inválido" } }, true);
  }
  const result = await updateOpportunity(getDb(), actor.data, {
    opportunityId: id,
    title: str(formData, "title"),
    amountCents,
    currency: str(formData, "currency") as "PEN" | "USD",
    expectedCloseOn: str(formData, "expectedCloseOn"),
    companyId: str(formData, "companyId"),
    contactId: str(formData, "contactId"),
  });
  if (!result.ok) failure(id, result.error, true);
  revalidatePath("/oportunidades");
  back(id, { ok: result.data.changed.length ? "Datos actualizados" : "No había cambios" });
}
