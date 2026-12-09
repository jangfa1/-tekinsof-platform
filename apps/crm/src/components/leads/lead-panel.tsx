import type { getLeadPanel } from "@tekinsof/core/leads/queries";
import { formatAmount } from "@tekinsof/core/sales/quote-math";
import Link from "next/link";
import type { ReactNode } from "react";
import { GradeBadge } from "@/components/scoring/score-card";
import { Badge } from "@/components/ui";
import {
  activityLabels,
  quoteStatusLabels,
  shortDateTime,
  sourceLabels,
  stageLabels,
  statusLabels,
  statusTones,
} from "./labels";

type Panel = NonNullable<Awaited<ReturnType<typeof getLeadPanel>>>;

const money = (cents: number, currency: string) =>
  `${currency === "USD" ? "US$" : "S/"} ${formatAmount(cents)}`;

const actionClass =
  "inline-flex min-h-9 items-center justify-center rounded-[var(--radius-control)] border border-border px-3 py-2 text-sm font-medium hover:bg-surface";

function Row({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-3 gap-2 text-sm">
      <dt className="text-fg-muted">{term}</dt>
      <dd className="col-span-2 min-w-0 break-words">{children || "—"}</dd>
    </div>
  );
}

// The lead's file next to the list (?ver=<id>): on phones it covers the screen, on wide screens
// it is a sticky column. Server-rendered; closing is a plain link back to the list.
export function LeadPanel({ lead, closeHref }: { lead: Panel; closeHref: string }) {
  const digits = lead.phone?.replace(/\D/g, "") ?? "";
  const campaign = lead.campaignName ?? lead.utmCampaign;
  return (
    <aside
      aria-labelledby="panel-title"
      className="fixed inset-0 z-20 overflow-y-auto bg-background p-4 lg:sticky lg:inset-auto lg:top-4 lg:z-auto lg:max-h-screen lg:rounded-[var(--radius-card)] lg:border lg:border-border lg:p-6"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm text-fg-muted">Lead</p>
          <h2 id="panel-title" className="font-display text-xl font-semibold break-words">
            {lead.fullName}
          </h2>
          {lead.companyName ? <p className="text-sm text-fg-muted">{lead.companyName}</p> : null}
        </div>
        <Link href={closeHref} className={actionClass} aria-label="Cerrar ficha">
          Cerrar
        </Link>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <Badge tone={statusTones[lead.status as keyof typeof statusTones] ?? "neutral"}>
          {statusLabels[lead.status] ?? lead.status}
        </Badge>
        <GradeBadge grade={lead.grade} />
        {lead.slaAlertedAt && !lead.firstContactedAt ? (
          <Badge tone="danger">SLA vencido</Badge>
        ) : null}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {digits ? (
          <a href={`tel:+${digits}`} className={actionClass}>
            Llamar
          </a>
        ) : null}
        {digits ? (
          <a
            href={`https://wa.me/${digits}`}
            target="_blank"
            rel="noopener noreferrer"
            className={actionClass}
          >
            WhatsApp
          </a>
        ) : null}
        {lead.email ? (
          <a href={`mailto:${lead.email}`} className={actionClass}>
            Correo
          </a>
        ) : null}
      </div>

      <dl className="mt-6 space-y-2">
        <Row term="Teléfono">{lead.phone}</Row>
        <Row term="Correo">{lead.email}</Row>
        <Row term="Servicio">{lead.serviceInterest}</Row>
        <Row term="Origen">
          {sourceLabels[lead.source] ?? lead.source}
          {campaign ? ` · ${campaign}` : ""}
        </Row>
        <Row term="Dueño">{lead.ownerName ?? "Sin asignar"}</Row>
        <Row term="Recibido">{shortDateTime.format(lead.createdAt)}</Row>
        <Row term="1er contacto">
          {lead.firstContactedAt ? shortDateTime.format(lead.firstContactedAt) : "Pendiente"}
        </Row>
      </dl>
      {lead.message ? (
        <p className="mt-4 rounded-[var(--radius-control)] bg-surface p-3 text-sm whitespace-pre-line">
          {lead.message}
        </p>
      ) : null}

      <section className="mt-6" aria-labelledby="panel-opportunity">
        <h3 id="panel-opportunity" className="text-sm font-semibold">
          Oportunidad y cotizaciones
        </h3>
        {lead.opportunity ? (
          <div className="mt-2 space-y-2 text-sm">
            <Link
              href={`/oportunidades/${lead.opportunity.id}`}
              className="font-medium text-link underline-offset-2 hover:underline"
            >
              {lead.opportunity.title}
            </Link>
            <p className="text-fg-muted">
              {stageLabels[lead.opportunity.stage] ?? lead.opportunity.stage} ·{" "}
              <span className="tabular-nums">
                {money(lead.opportunity.amountCents, lead.opportunity.currency)}
              </span>
            </p>
            {lead.quotes.length > 0 ? (
              <ul className="space-y-1">
                {lead.quotes.map((quote) => (
                  <li key={quote.id} className="flex flex-wrap justify-between gap-2">
                    <Link
                      href={`/cotizaciones/${quote.id}`}
                      className="text-link underline-offset-2 hover:underline"
                    >
                      {quote.number}
                    </Link>
                    <span className="text-fg-muted">
                      {quoteStatusLabels[quote.status] ?? quote.status} ·{" "}
                      <span className="tabular-nums">
                        {money(quote.totalCents, quote.currency)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-fg-muted">Sin cotizaciones todavía.</p>
            )}
          </div>
        ) : (
          <p className="mt-2 text-sm text-fg-muted">
            {lead.status === "calificado"
              ? "Calificado: ya puede convertirse en oportunidad."
              : "Aún no es una oportunidad."}
          </p>
        )}
      </section>

      <section className="mt-6" aria-labelledby="panel-activities">
        <h3 id="panel-activities" className="text-sm font-semibold">
          Últimas interacciones
        </h3>
        {lead.activities.length === 0 ? (
          <p className="mt-2 text-sm text-fg-muted">Nadie lo ha contactado todavía.</p>
        ) : (
          <ol className="mt-2 space-y-3">
            {lead.activities.map((activity) => (
              <li key={activity.id} className="border-l-2 border-border pl-3 text-sm">
                <p className="font-medium">
                  {activityLabels[activity.type] ?? activity.type} · {activity.subject}
                </p>
                <p className="text-fg-muted">{shortDateTime.format(activity.createdAt)}</p>
              </li>
            ))}
          </ol>
        )}
      </section>

      <Link
        href={`/leads/${lead.id}`}
        className="mt-6 inline-flex min-h-9 w-full items-center justify-center rounded-[var(--radius-control)] bg-primary px-4 py-2 text-sm font-medium text-primary-fg"
      >
        Ver ficha completa
      </Link>
    </aside>
  );
}
