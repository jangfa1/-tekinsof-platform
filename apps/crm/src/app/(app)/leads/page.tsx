import { can } from "@tekinsof/core/auth/permissions";
import { getDb } from "@tekinsof/core/db/client";
import { type LeadFilters, listLeads } from "@tekinsof/core/leads/leads";
import { leadStatuses } from "@tekinsof/core/leads/schemas";
import { grades } from "@tekinsof/core/scoring/options";
import { listUsers } from "@tekinsof/core/users/users";
import type { Metadata } from "next";
import Link from "next/link";
import { assignees, ReassignForm } from "@/components/leads/reassign-form";
import { GradeBadge, gradeLabels } from "@/components/scoring/score-card";
import { Badge, Button, EmptyState, Pagination, Select, Table } from "@/components/ui";
import { requirePermissionPage } from "@/lib/actor";
import { reassignSelected } from "./actions";

export const metadata: Metadata = { title: "Leads" };

const sourceLabels: Record<string, string> = {
  web_form: "Formulario web",
  landing: "Landing",
  whatsapp: "WhatsApp",
  referral: "Referido",
  manual: "Manual",
  event: "Evento",
  other: "Otro",
};

const statusLabels: Record<string, string> = {
  nuevo: "Nuevo",
  contactado: "Contactado",
  calificado: "Calificado",
  descartado: "Descartado",
  convertido: "Convertido",
};

const statusTones = {
  nuevo: "accent",
  contactado: "neutral",
  calificado: "success",
  descartado: "danger",
  convertido: "success",
} as const;

const dateTime = new Intl.DateTimeFormat("es-PE", {
  timeZone: "America/Lima",
  dateStyle: "short",
  timeStyle: "short",
});

type SearchParams = Promise<{
  estado?: string;
  dueno?: string;
  origen?: string;
  grado?: string;
  page?: string;
  ok?: string;
  error?: string;
  e_toUserId?: string;
}>;

type LeadRow = Awaited<ReturnType<typeof listLeads>>["rows"][number];

// Checked rows join the bulk form above the table through form="reasignar".
const selectColumn = {
  key: "select",
  label: "Elegir",
  render: (row: LeadRow) => (
    <label className="inline-flex min-h-9 min-w-9 items-center justify-center">
      <input type="checkbox" name="leadIds" value={row.id} form="reasignar" className="size-4" />
      <span className="sr-only">Elegir {row.fullName}</span>
    </label>
  ),
};

export default async function LeadsPage({ searchParams }: { searchParams: SearchParams }) {
  const actor = await requirePermissionPage("leads.read");
  const params = await searchParams;
  const page = Number(params.page) || 1;
  const canAssign = can(actor, "leads.assign");
  const users = canAssign ? await listUsers(getDb()) : [];
  const owners = assignees(users);
  const ownerFilter =
    params.dueno === "mios"
      ? actor.id
      : owners.some((user) => user.id === params.dueno)
        ? params.dueno
        : undefined;
  const filters: LeadFilters = {
    status: leadStatuses.includes(params.estado as never) ? params.estado : undefined,
    ownerId: ownerFilter,
    source: params.origen && params.origen in sourceLabels ? params.origen : undefined,
    grade: grades.includes(params.grado as never) ? params.grado : undefined,
    page,
  };
  const { rows, pageCount } = await listLeads(getDb(), filters);
  const backQuery = new URLSearchParams(
    Object.entries({
      estado: params.estado,
      dueno: params.dueno,
      origen: params.origen,
      grado: params.grado,
      page: params.page,
    }).filter((entry): entry is [string, string] => Boolean(entry[1])),
  ).toString();
  const filtered = Boolean(filters.status || filters.ownerId || filters.source || filters.grade);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-2xl font-bold tracking-tight">Leads</h1>
        <Link
          href="/leads/nuevo"
          className="inline-flex min-h-9 items-center rounded-[var(--radius-control)] bg-primary px-4 py-2 text-sm font-medium text-primary-fg"
        >
          Registrar lead
        </Link>
      </div>

      <form className="flex flex-wrap items-end gap-3" aria-label="Filtros">
        <div>
          <label htmlFor="estado" className="block text-sm font-medium">
            Estado
          </label>
          <Select id="estado" name="estado" defaultValue={params.estado ?? ""}>
            <option value="">Todos</option>
            {leadStatuses.map((status) => (
              <option key={status} value={status}>
                {statusLabels[status]}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <label htmlFor="dueno" className="block text-sm font-medium">
            Dueño
          </label>
          <Select id="dueno" name="dueno" defaultValue={params.dueno ?? "todos"}>
            <option value="todos">Todos</option>
            <option value="mios">Mis leads</option>
            {owners.map((user) => (
              <option key={user.id} value={user.id}>
                {user.name}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <label htmlFor="origen" className="block text-sm font-medium">
            Origen
          </label>
          <Select id="origen" name="origen" defaultValue={params.origen ?? ""}>
            <option value="">Todos</option>
            {Object.entries(sourceLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <label htmlFor="grado" className="block text-sm font-medium">
            Calificación
          </label>
          <Select id="grado" name="grado" defaultValue={params.grado ?? ""}>
            <option value="">Todas</option>
            {grades.map((grade) => (
              <option key={grade} value={grade}>
                {gradeLabels[grade]}
              </option>
            ))}
          </Select>
        </div>
        <Button type="submit" variant="ghost">
          Filtrar
        </Button>
      </form>

      <div aria-live="polite">
        {params.ok ? (
          <p role="status" className="text-sm text-success">
            {params.ok}
          </p>
        ) : null}
        {params.error ? (
          <p role="alert" className="text-sm text-destructive">
            {params.error}
          </p>
        ) : null}
      </div>

      {canAssign && rows.length > 0 ? (
        <ReassignForm
          action={reassignSelected}
          users={users}
          error={params.e_toUserId}
          label="Reasignar seleccionados a"
          submitLabel="Reasignar seleccionados"
          hidden={{ back: backQuery }}
        />
      ) : null}

      {rows.length === 0 ? (
        <EmptyState
          title={filtered ? "Ningún lead coincide con los filtros" : "Aún no hay leads"}
          text="Los leads del sitio, las landings y WhatsApp aparecen aquí."
        />
      ) : (
        <Table<LeadRow>
          caption="Leads"
          rows={rows}
          rowKey={(row) => row.id}
          columns={[
            ...(canAssign ? [selectColumn] : []),
            {
              key: "name",
              label: "Nombre",
              render: (row) => (
                <Link
                  href={`/leads/${row.id}`}
                  className="font-medium text-link underline-offset-2 hover:underline"
                >
                  {row.fullName}
                </Link>
              ),
            },
            { key: "company", label: "Empresa", render: (row) => row.companyName ?? "—" },
            {
              key: "grade",
              label: "Calificación",
              render: (row) => <GradeBadge grade={row.grade} />,
            },
            {
              key: "source",
              label: "Origen",
              render: (row) => {
                const campaign = row.campaignName ?? row.utmCampaign;
                return (
                  <span>
                    {sourceLabels[row.source] ?? row.source}
                    {campaign ? <span className="block text-fg-muted">{campaign}</span> : null}
                  </span>
                );
              },
            },
            {
              key: "status",
              label: "Estado",
              render: (row) => (
                <span className="flex flex-wrap gap-1">
                  <Badge tone={statusTones[row.status as keyof typeof statusTones] ?? "neutral"}>
                    {statusLabels[row.status] ?? row.status}
                  </Badge>
                  {row.slaAlertedAt && !row.firstContactedAt ? (
                    <Badge tone="danger">SLA vencido</Badge>
                  ) : null}
                </span>
              ),
            },
            { key: "owner", label: "Dueño", render: (row) => row.ownerName ?? "Sin asignar" },
            {
              key: "createdAt",
              label: "Fecha",
              render: (row) => (
                <span className="tabular-nums">{dateTime.format(row.createdAt)}</span>
              ),
            },
          ]}
        />
      )}
      <Pagination
        page={page}
        pageCount={pageCount}
        params={{
          estado: params.estado,
          dueno: params.dueno,
          origen: params.origen,
          grado: params.grado,
        }}
      />
    </div>
  );
}
