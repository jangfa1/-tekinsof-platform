import { can } from "@tekinsof/core/auth/permissions";
import { listServices } from "@tekinsof/core/catalog/services";
import { getDb } from "@tekinsof/core/db/client";
import { activityTypes } from "@tekinsof/core/leads/activities";
import { getLead } from "@tekinsof/core/leads/queries";
import { listLeadScores } from "@tekinsof/core/scoring/lead-scoring";
import type { ScoreReason } from "@tekinsof/core/scoring/rules";
import { listUsers } from "@tekinsof/core/users/users";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { EditableCard } from "@/components/edit-controls";
import { sourceLabels } from "@/components/leads/labels";
import { LeadEditForm } from "@/components/leads/lead-edit-form";
import { ReassignForm } from "@/components/leads/reassign-form";
import { GradeBadge, ScoreCard } from "@/components/scoring/score-card";
import { Badge, Button, Card, EmptyState, Field, Input, Select, Textarea } from "@/components/ui";
import { requirePermissionPage } from "@/lib/actor";
import {
  changeStatus,
  finishActivity,
  logActivity,
  qualifyLead,
  reassignLead,
  updateLead,
} from "./actions";

export const metadata: Metadata = { title: "Lead" };

const statusLabels: Record<string, string> = {
  nuevo: "Nuevo",
  contactado: "Contactado",
  calificado: "Calificado",
  descartado: "Descartado",
  convertido: "Convertido",
};
// Next states offered in the form (blueprint §5); `convertido` comes from convertLead in step 13.
const nextStatuses: Record<string, string[]> = {
  nuevo: ["contactado", "descartado"],
  contactado: ["calificado", "descartado"],
  calificado: ["descartado"],
  descartado: ["nuevo"],
  convertido: [],
};
const activityLabels: Record<string, string> = {
  llamada: "Llamada",
  reunion: "Reunión",
  correo: "Correo",
  whatsapp: "WhatsApp",
  tarea: "Tarea",
  nota: "Nota",
};
const dateTime = new Intl.DateTimeFormat("es-PE", {
  timeZone: "America/Lima",
  dateStyle: "medium",
  timeStyle: "short",
});

type Params = Promise<{ id: string }>;
type SearchParams = Promise<Record<string, string | undefined>>;

function Item({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-fg-muted">{term}</dt>
      <dd className="min-w-0 font-medium break-words">{children || "—"}</dd>
    </div>
  );
}

export default async function LeadPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  const actor = await requirePermissionPage("leads.read");
  const { id } = await params;
  const query = await searchParams;
  const lead = await getLead(getDb(), id);
  if (!lead) notFound();
  const canAssign = can(actor, "leads.assign");
  const [[latestScore], users, services] = await Promise.all([
    listLeadScores(getDb(), lead.id),
    canAssign ? listUsers(getDb()) : Promise.resolve([]),
    listServices(getDb(), { activeOnly: true }),
  ]);
  const serviceName = (slug: string | null) =>
    services.find((service) => service.slug === slug)?.name ?? slug;
  const canEdit = can(actor, "leads.update_own", { ownerId: lead.ownerId });
  const editing = canEdit && query.editar === "datos";
  const options = (nextStatuses[lead.status] ?? []).filter(
    (status) => status !== "nuevo" || can(actor, "leads.update_any"),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-display text-2xl font-bold tracking-tight">{lead.fullName}</h1>
        <Badge tone={lead.status === "descartado" ? "danger" : "accent"}>
          {statusLabels[lead.status] ?? lead.status}
        </Badge>
        {lead.slaAlertedAt && !lead.firstContactedAt ? (
          <Badge tone="danger">SLA vencido</Badge>
        ) : null}
        <GradeBadge grade={lead.grade} />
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

      <div className="grid gap-6 lg:grid-cols-2">
        <EditableCard
          title="Datos"
          editing={editing}
          editHref={canEdit ? `/leads/${lead.id}?editar=datos` : undefined}
        >
          {editing ? (
            <LeadEditForm lead={lead} services={services} action={updateLead} errors={query} />
          ) : (
            <>
              <dl className="grid gap-4 sm:grid-cols-2">
                <Item term="Teléfono">{lead.phone}</Item>
                <Item term="Correo">{lead.email}</Item>
                <Item term="Empresa">{lead.companyName}</Item>
                <Item term="Servicio de interés">{serviceName(lead.serviceInterest)}</Item>
                <Item term="Origen">{sourceLabels[lead.source] ?? lead.source}</Item>
                <Item term="Dueño">{lead.ownerName ?? "Sin asignar"}</Item>
                <Item term="Recibido">{dateTime.format(lead.createdAt)}</Item>
                <Item term="Primer contacto">
                  {lead.firstContactedAt ? dateTime.format(lead.firstContactedAt) : null}
                </Item>
              </dl>
              {lead.message ? <p className="mt-4 whitespace-pre-line">{lead.message}</p> : null}
              {lead.discardReason ? (
                <p className="mt-4 text-fg-muted">Motivo de descarte: {lead.discardReason}</p>
              ) : null}
            </>
          )}
        </EditableCard>
        <Card title="Atribución">
          <dl className="grid gap-4 sm:grid-cols-2">
            <Item term="Campaña">{lead.campaignName ?? lead.utmCampaign}</Item>
            <Item term="Landing">{lead.landingSlug}</Item>
            <Item term="utm_source">{lead.utmSource}</Item>
            <Item term="utm_medium">{lead.utmMedium}</Item>
            <Item term="utm_term">{lead.utmTerm}</Item>
            <Item term="utm_content">{lead.utmContent}</Item>
            <Item term="Referrer">{lead.referrer}</Item>
            <Item term="Consentimiento">{lead.consentVersion}</Item>
          </dl>
        </Card>
      </div>

      {canAssign && lead.status !== "descartado" ? (
        <Card title="Reasignar lead">
          <p className="mb-4 text-sm text-fg-muted">
            Sus oportunidades abiertas y cotizaciones aún no enviadas pasan al nuevo dueño, que
            recibe un aviso por correo.
          </p>
          <ReassignForm
            action={reassignLead}
            users={users}
            currentOwnerId={lead.ownerId}
            leadId={lead.id}
            error={query.e_toUserId}
          />
        </Card>
      ) : null}

      <ScoreCard
        lead={lead}
        reasons={(latestScore?.reasons as ScoreReason[] | undefined) ?? []}
        scoredAt={lead.scoredAt ? dateTime.format(lead.scoredAt) : null}
        canEdit={canEdit}
        action={qualifyLead}
        errors={query}
      />

      {canEdit && options.length > 0 ? (
        <Card title="Cambiar estado">
          <form action={changeStatus} className="grid gap-4 md:grid-cols-2">
            <input type="hidden" name="leadId" value={lead.id} />
            <Field id="to" label="Nuevo estado" error={query.e_to}>
              <Select name="to">
                {options.map((status) => (
                  <option key={status} value={status}>
                    {statusLabels[status]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              id="reason"
              label="Motivo"
              help="Obligatorio para descartar"
              error={query.e_reason}
            >
              <Input name="reason" />
            </Field>
            <div>
              <Button type="submit">Guardar estado</Button>
            </div>
          </form>
        </Card>
      ) : null}

      {canEdit ? (
        <Card title="Registrar actividad">
          <form action={logActivity} className="grid gap-4 md:grid-cols-2">
            <input type="hidden" name="leadId" value={lead.id} />
            <Field id="type" label="Tipo" error={query.e_type}>
              <Select name="type" defaultValue="llamada">
                {activityTypes.map((type) => (
                  <option key={type} value={type}>
                    {activityLabels[type]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field id="subject" label="Asunto" error={query.e_subject}>
              <Input name="subject" required />
            </Field>
            <Field id="dueAt" label="Vence (opcional)" error={query.e_dueAt}>
              <Input name="dueAt" type="datetime-local" />
            </Field>
            <Field id="notes" label="Notas">
              <Textarea name="notes" />
            </Field>
            <div>
              <Button type="submit">Registrar actividad</Button>
            </div>
          </form>
        </Card>
      ) : null}

      <Card title="Actividades">
        {lead.activities.length === 0 ? (
          <EmptyState title="Sin actividades" text="Registra la primera llamada o mensaje." />
        ) : (
          <ol className="space-y-4">
            {lead.activities.map((activity) => (
              <li key={activity.id} className="border-l-2 border-border pl-4">
                <p className="font-medium">
                  {activityLabels[activity.type] ?? activity.type} · {activity.subject}
                </p>
                <p className="text-sm text-fg-muted">
                  {dateTime.format(activity.createdAt)}
                  {activity.dueAt ? ` · vence ${dateTime.format(activity.dueAt)}` : ""}
                  {activity.doneAt ? " · completada" : ""}
                </p>
                {activity.notes ? (
                  <p className="mt-1 whitespace-pre-line">{activity.notes}</p>
                ) : null}
                {canEdit && !activity.doneAt && activity.dueAt ? (
                  <form action={finishActivity} className="mt-2">
                    <input type="hidden" name="leadId" value={lead.id} />
                    <input type="hidden" name="activityId" value={activity.id} />
                    <Button type="submit" variant="ghost">
                      Completar
                    </Button>
                  </form>
                ) : null}
              </li>
            ))}
          </ol>
        )}
      </Card>
    </div>
  );
}
