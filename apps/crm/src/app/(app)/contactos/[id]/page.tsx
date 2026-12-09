import { can } from "@tekinsof/core/auth/permissions";
import { updateContact } from "@tekinsof/core/crm/accounts";
import { getContact, listCompanyOptions } from "@tekinsof/core/crm/contact-queries";
import { getDb } from "@tekinsof/core/db/client";
import type { Metadata } from "next";
import { revalidatePath } from "next/cache";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { CancelLink, EditableCard, fieldErrors } from "@/components/edit-controls";
import { stageLabels } from "@/components/leads/labels";
import { Badge, Button, Field, Input, Select } from "@/components/ui";
import { authorize, requirePermissionPage } from "@/lib/actor";

export const metadata: Metadata = { title: "Contacto" };

type Params = Promise<{ id: string }>;
type SearchParams = Promise<Record<string, string | undefined>>;

const str = (formData: FormData, name: string) => String(formData.get(name) ?? "");

function back(id: string, params: Record<string, string>): never {
  redirect(`/contactos/${id}?${new URLSearchParams(params).toString()}`);
}

async function save(formData: FormData) {
  "use server";
  const id = str(formData, "id");
  const actor = await authorize("accounts.write");
  if (!actor.ok) back(id, { error: actor.error.message });
  const result = await updateContact(getDb(), actor.data, id, {
    fullName: str(formData, "fullName"),
    companyId: str(formData, "companyId"),
    jobTitle: str(formData, "jobTitle"),
    email: str(formData, "email"),
    phone: str(formData, "phone"),
  });
  if (!result.ok) back(id, { ...fieldErrors(result.error), editar: "datos" });
  revalidatePath("/contactos");
  back(id, { ok: "Contacto actualizado" });
}

function Item({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-fg-muted">{term}</dt>
      <dd className="font-medium break-words">{children || "—"}</dd>
    </div>
  );
}

export default async function ContactPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  const actor = await requirePermissionPage("accounts.read");
  const { id } = await params;
  const query = await searchParams;
  const contact = await getContact(getDb(), id);
  if (!contact) notFound();
  const canWrite = can(actor, "accounts.write");
  const editing = canWrite && query.editar === "datos";
  const companies = editing ? await listCompanyOptions(getDb()) : [];

  return (
    <div className="space-y-6">
      <div>
        <Link href="/contactos" className="text-sm text-link underline-offset-2 hover:underline">
          Contactos
        </Link>
        <h1 className="font-display text-2xl font-bold tracking-tight">{contact.fullName}</h1>
      </div>
      <div aria-live="polite">
        {query.ok ? (
          <p role="status" className="text-sm text-success">
            {query.ok}
          </p>
        ) : null}
        {query.error ? (
          <p role="alert" className="text-sm text-destructive">
            {query.error}
          </p>
        ) : null}
      </div>

      <EditableCard
        title="Datos"
        editing={editing}
        editHref={canWrite ? `/contactos/${contact.id}?editar=datos` : undefined}
      >
        {editing ? (
          <form action={save} className="grid gap-4 sm:grid-cols-2">
            <input type="hidden" name="id" value={contact.id} />
            <Field id="fullName" label="Nombre" error={query.e_fullName}>
              <Input name="fullName" required defaultValue={contact.fullName} />
            </Field>
            <Field id="jobTitle" label="Cargo" error={query.e_jobTitle}>
              <Input name="jobTitle" defaultValue={contact.jobTitle ?? ""} />
            </Field>
            <Field id="email" label="Correo" error={query.e_email}>
              <Input name="email" type="email" defaultValue={contact.email ?? ""} />
            </Field>
            <Field id="phone" label="Teléfono" error={query.e_phone}>
              <Input name="phone" type="tel" defaultValue={contact.phone ?? ""} />
            </Field>
            <Field id="companyId" label="Empresa" error={query.e_companyId}>
              <Select name="companyId" defaultValue={contact.companyId ?? ""}>
                <option value="">Sin empresa</option>
                {companies.map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="flex flex-wrap items-end gap-3 sm:col-span-2">
              <Button type="submit">Guardar cambios</Button>
              <CancelLink href={`/contactos/${contact.id}`} />
            </div>
          </form>
        ) : (
          <dl className="grid gap-4 sm:grid-cols-2">
            <Item term="Cargo">{contact.jobTitle}</Item>
            <Item term="Empresa">
              {contact.companyId ? (
                <Link href={`/empresas/${contact.companyId}`} className="text-link">
                  {contact.companyName}
                </Link>
              ) : null}
            </Item>
            <Item term="Correo">{contact.email}</Item>
            <Item term="Teléfono">{contact.phone}</Item>
          </dl>
        )}
      </EditableCard>

      <section className="rounded-[var(--radius-card)] border border-border bg-background p-6">
        <h2 className="mb-4 font-display text-xl font-semibold">Oportunidades</h2>
        {contact.opportunities.length === 0 ? (
          <p className="text-sm text-fg-muted">Este contacto aún no tiene oportunidades.</p>
        ) : (
          <ul className="space-y-2">
            {contact.opportunities.map((opportunity) => (
              <li key={opportunity.id} className="flex flex-wrap items-center gap-3">
                <Link href={`/oportunidades/${opportunity.id}`} className="font-medium text-link">
                  {opportunity.title}
                </Link>
                <Badge>{stageLabels[opportunity.stage] ?? opportunity.stage}</Badge>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
