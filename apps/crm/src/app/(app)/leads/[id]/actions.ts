"use server";

import { getDb } from "@tekinsof/core/db/client";
import { type activityTypes, addActivity, completeActivity } from "@tekinsof/core/leads/activities";
import { updateLeadDetails } from "@tekinsof/core/leads/edit";
import { changeLeadStatus } from "@tekinsof/core/leads/leads";
import { reassignLeads } from "@tekinsof/core/leads/reassign";
import { updateLeadQualification } from "@tekinsof/core/scoring/lead-scoring";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { authorize } from "@/lib/actor";

// Outcomes come back through the query: `ok`/`error` messages and `e_<field>` errors, so the page
// stays a server component and works without JavaScript.
function str(formData: FormData, name: string): string {
  return String(formData.get(name) ?? "");
}

function back(id: string, params: Record<string, string>): never {
  redirect(`/leads/${id}?${new URLSearchParams(params).toString()}`);
}

function failure(
  id: string,
  error: { message: string; fields?: Record<string, string> },
  editing = false,
): never {
  const params: Record<string, string> = { error: error.message };
  if (editing) params.editar = "datos";
  for (const [field, message] of Object.entries(error.fields ?? {})) params[`e_${field}`] = message;
  back(id, params);
}

export async function changeStatus(formData: FormData) {
  const leadId = str(formData, "leadId");
  const actor = await authorize("leads.read");
  if (!actor.ok) failure(leadId, actor.error);
  const to = str(formData, "to") as Parameters<typeof changeLeadStatus>[2]["to"];
  const result = await changeLeadStatus(getDb(), actor.data, {
    leadId,
    to,
    reason: str(formData, "reason"),
  });
  if (!result.ok) failure(leadId, result.error);
  back(leadId, { ok: "Estado actualizado" });
}

export async function logActivity(formData: FormData) {
  const leadId = str(formData, "leadId");
  const actor = await authorize("leads.read");
  if (!actor.ok) failure(leadId, actor.error);
  const due = str(formData, "dueAt");
  const result = await addActivity(getDb(), actor.data, {
    leadId,
    type: str(formData, "type") as (typeof activityTypes)[number],
    subject: str(formData, "subject"),
    notes: str(formData, "notes"),
    // <input type="datetime-local"> has no zone: it is Lima wall time (UTC−05:00, no DST).
    dueAt: due ? `${due}:00-05:00` : undefined,
  });
  if (!result.ok) failure(leadId, result.error);
  back(leadId, { ok: "Actividad registrada" });
}

export async function finishActivity(formData: FormData) {
  const leadId = str(formData, "leadId");
  const actor = await authorize("leads.read");
  if (!actor.ok) failure(leadId, actor.error);
  const result = await completeActivity(getDb(), actor.data, str(formData, "activityId"));
  if (!result.ok) failure(leadId, result.error);
  back(leadId, { ok: "Actividad completada" });
}

export async function qualifyLead(formData: FormData) {
  const leadId = str(formData, "leadId");
  const actor = await authorize("leads.read");
  if (!actor.ok) failure(leadId, actor.error);
  const result = await updateLeadQualification(
    getDb(),
    actor.data,
    {
      leadId,
      companySize: str(formData, "companySize"),
      budgetRange: str(formData, "budgetRange"),
      companyType: str(formData, "companyType"),
    },
    new Date(),
  );
  if (!result.ok) failure(leadId, result.error);
  back(leadId, { ok: result.data ? `Calificación: ${result.data.grade}` : "Datos guardados" });
}

export async function reassignLead(formData: FormData) {
  const leadId = str(formData, "leadIds");
  const actor = await authorize("leads.assign");
  if (!actor.ok) failure(leadId, actor.error);
  const result = await reassignLeads(getDb(), actor.data, {
    leadIds: [leadId],
    toUserId: str(formData, "toUserId"),
  });
  if (!result.ok) failure(leadId, result.error);
  revalidatePath("/leads");
  const { opportunities, quotes } = result.data;
  const extra = opportunities
    ? ` con ${opportunities} oportunidad${opportunities === 1 ? "" : "es"} y ${quotes} cotización${quotes === 1 ? "" : "es"}`
    : "";
  back(leadId, { ok: `Lead reasignado${extra}` });
}

export async function updateLead(formData: FormData) {
  const leadId = str(formData, "leadId");
  const actor = await authorize("leads.read");
  if (!actor.ok) failure(leadId, actor.error);
  const result = await updateLeadDetails(getDb(), actor.data, {
    leadId,
    fullName: str(formData, "fullName"),
    phone: str(formData, "phone"),
    email: str(formData, "email"),
    companyName: str(formData, "companyName"),
    serviceInterest: str(formData, "serviceInterest"),
    message: str(formData, "message"),
  });
  // Errors keep the form open so the person can fix the field.
  if (!result.ok) failure(leadId, result.error, true);
  revalidatePath("/leads");
  back(leadId, { ok: result.data.changed.length ? "Datos actualizados" : "No había cambios" });
}
