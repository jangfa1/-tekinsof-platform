"use server";

import { getDb } from "@tekinsof/core/db/client";
import { reassignLeads } from "@tekinsof/core/leads/reassign";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { authorize } from "@/lib/actor";

// Bulk reassignment from the list: the checked rows arrive as repeated `leadIds` fields. The
// list's filters travel in `back` so Gerencia lands on the same view.
export async function reassignSelected(formData: FormData) {
  const query = new URLSearchParams(String(formData.get("back") ?? ""));
  function done(params: Record<string, string>): never {
    for (const key of ["ok", "error", "e_toUserId"]) query.delete(key);
    for (const [key, value] of Object.entries(params)) query.set(key, value);
    redirect(`/leads?${query.toString()}`);
  }
  const actor = await authorize("leads.assign");
  if (!actor.ok) done({ error: actor.error.message });
  const result = await reassignLeads(getDb(), actor.data, {
    leadIds: formData.getAll("leadIds").map(String),
    toUserId: String(formData.get("toUserId") ?? ""),
  });
  if (!result.ok) {
    const fields = result.error.fields ?? {};
    done(
      fields.toUserId
        ? { e_toUserId: fields.toUserId }
        : { error: fields.leadIds ?? result.error.message },
    );
  }
  revalidatePath("/leads");
  const { leads, opportunities } = result.data;
  done({
    ok: `${leads} lead${leads === 1 ? "" : "s"} reasignado${leads === 1 ? "" : "s"}${
      opportunities ? ` (${opportunities} oportunidad${opportunities === 1 ? "" : "es"})` : ""
    }`,
  });
}
