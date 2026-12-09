import { can } from "@tekinsof/core/auth/permissions";
import { getDb } from "@tekinsof/core/db/client";
import {
  type LeadFilters as Filters,
  getLeadPanel,
  leadSorts,
  listCampaignOptions,
  listLeads,
} from "@tekinsof/core/leads/queries";
import { leadStatuses } from "@tekinsof/core/leads/schemas";
import { grades } from "@tekinsof/core/scoring/options";
import { listUsers } from "@tekinsof/core/users/users";
import type { Metadata } from "next";
import Link from "next/link";
import { FiltersDisclosure } from "@/components/leads/filters-disclosure";
import {
  leadsHref,
  shortDateTime,
  sourceLabels,
  statusLabels,
  statusTones,
} from "@/components/leads/labels";
import { filterKeys, LeadFilters, type LeadQuery } from "@/components/leads/lead-filters";
import { LeadPanel } from "@/components/leads/lead-panel";
import { assignees, ReassignForm } from "@/components/leads/reassign-form";
import { GradeBadge } from "@/components/scoring/score-card";
import { Badge, EmptyState, Input, Pagination, Table } from "@/components/ui";
import { requirePermissionPage } from "@/lib/actor";
import { reassignSelected } from "./actions";

export const metadata: Metadata = { title: "Leads" };

type SearchParams = Promise<LeadQuery & { ok?: string; error?: string; e_toUserId?: string }>;

type LeadRow = Awaited<ReturnType<typeof listLeads>>["rows"][number];

const oneOf = <T extends string>(list: readonly T[], value: string | undefined) =>
  list.includes(value as T) ? (value as T) : undefined;

// Checked rows join the bulk form through form="reasignar".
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

const sourceColumn = {
  key: "source",
  label: "Origen",
  render: (row: LeadRow) => {
    const campaign = row.campaignName ?? row.utmCampaign;
    return (
      <span>
        {sourceLabels[row.source] ?? row.source}
        {campaign ? <span className="block text-fg-muted">{campaign}</span> : null}
      </span>
    );
  },
};

export default async function LeadsPage({ searchParams }: { searchParams: SearchParams }) {
  const actor = await requirePermissionPage("leads.read");
  const params = await searchParams;
  const db = getDb();
  const canAssign = can(actor, "leads.assign");
  const [users, campaigns] = await Promise.all([listUsers(db), listCampaignOptions(db)]);
  const owners = assignees(users);

  // Only known filter values reach the query; everything else is ignored.
  const query: Record<string, string | undefined> = {};
  for (const key of filterKeys) query[key] = params[key]?.trim() || undefined;
  const ownerId =
    query.dueno === "mios"
      ? actor.id
      : owners.some((user) => user.id === query.dueno)
        ? query.dueno
        : undefined;
  const filters: Filters = {
    q: query.q,
    status: oneOf(leadStatuses, query.estado),
    ownerId,
    source: query.origen && query.origen in sourceLabels ? query.origen : undefined,
    grade: oneOf(grades, query.grado),
    campaignId: campaigns.some((c) => c.id === query.campana) ? query.campana : undefined,
    from: query.desde,
    to: query.hasta,
    unmanaged: query.sin_gestion === "1",
    includeDiscarded: query.descartados === "1",
    sort: oneOf(leadSorts, query.orden),
    page: Number(params.page) || 1,
  };
  const [list, panel] = await Promise.all([
    listLeads(db, filters),
    params.ver ? getLeadPanel(db, params.ver) : Promise.resolve(null),
  ]);
  const listParams = { ...query, page: params.page };
  const activeCount = filterKeys.filter(
    (key) => key !== "q" && key !== "orden" && query[key],
  ).length;
  const panelOpen = Boolean(panel);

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

      <search className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <label htmlFor="q" className="block text-sm font-medium">
            Buscar
          </label>
          <Input
            id="q"
            name="q"
            type="search"
            form="filtros"
            defaultValue={query.q}
            placeholder="Nombre, correo, teléfono o empresa"
            className="w-full"
          />
        </div>
        <button
          type="submit"
          form="filtros"
          className="min-h-9 rounded-[var(--radius-control)] border border-border px-4 py-2 text-sm font-medium hover:bg-surface"
        >
          Buscar
        </button>
      </search>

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

      <div className={panelOpen ? "grid gap-6 lg:grid-cols-3" : "grid gap-6 lg:grid-cols-4"}>
        <div className={panelOpen ? "lg:col-span-3" : "lg:col-span-1"}>
          <FiltersDisclosure openOnDesktop={!panelOpen} activeCount={activeCount}>
            <LeadFilters query={query} owners={owners} campaigns={campaigns} />
          </FiltersDisclosure>
        </div>

        <div className={`min-w-0 space-y-4 ${panelOpen ? "lg:col-span-2" : "lg:col-span-3"}`}>
          <p className="text-sm text-fg-muted tabular-nums">
            {list.total === 0
              ? "Sin resultados"
              : `Mostrando ${list.first}–${list.last} de ${list.total} leads`}
          </p>

          {canAssign && list.rows.length > 0 ? (
            <ReassignForm
              action={reassignSelected}
              users={users}
              error={params.e_toUserId}
              label="Reasignar seleccionados a"
              submitLabel="Reasignar seleccionados"
              hidden={{ back: leadsHref(listParams).replace("/leads", "").replace("?", "") }}
            />
          ) : null}

          {list.rows.length === 0 ? (
            <EmptyState
              title={activeCount || query.q ? "Ningún lead coincide" : "Aún no hay leads"}
              text={
                activeCount || query.q
                  ? "Prueba con otra búsqueda o limpia los filtros."
                  : "Los leads del sitio, las landings y WhatsApp aparecen aquí."
              }
            />
          ) : (
            <Table<LeadRow>
              caption="Leads"
              rows={list.rows}
              rowKey={(row) => row.id}
              columns={[
                ...(canAssign ? [selectColumn] : []),
                {
                  key: "name",
                  label: "Nombre",
                  render: (row) => (
                    <span className="block min-w-0">
                      <Link
                        href={leadsHref(listParams, { ver: row.id })}
                        aria-current={panel?.id === row.id ? "true" : undefined}
                        className="font-medium text-link underline-offset-2 hover:underline aria-[current=true]:underline"
                      >
                        {row.fullName}
                      </Link>
                      {row.companyName ? (
                        <span className="block text-fg-muted">{row.companyName}</span>
                      ) : null}
                    </span>
                  ),
                },
                {
                  key: "grade",
                  label: "Interés",
                  render: (row) => <GradeBadge grade={row.grade} />,
                },
                {
                  key: "status",
                  label: "Estado",
                  render: (row) => (
                    <span className="flex flex-wrap gap-1">
                      <Badge
                        tone={statusTones[row.status as keyof typeof statusTones] ?? "neutral"}
                      >
                        {statusLabels[row.status] ?? row.status}
                      </Badge>
                      {row.slaAlertedAt && !row.firstContactedAt ? (
                        <Badge tone="danger">SLA vencido</Badge>
                      ) : null}
                    </span>
                  ),
                },
                ...(panelOpen ? [] : [sourceColumn]),
                { key: "owner", label: "Dueño", render: (row) => row.ownerName ?? "Sin asignar" },
                {
                  key: "last",
                  label: "Últ. interacción",
                  render: (row) => (
                    <span className="whitespace-nowrap tabular-nums">
                      {shortDateTime.format(row.lastInteractionAt)}
                    </span>
                  ),
                },
              ]}
            />
          )}
          <Pagination page={list.page} pageCount={list.pageCount} params={query} />
        </div>

        {panel ? (
          <div className="lg:col-span-1">
            <LeadPanel lead={panel} closeHref={leadsHref(listParams)} />
          </div>
        ) : null}
      </div>
    </div>
  );
}
