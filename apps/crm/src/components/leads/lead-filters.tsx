import { leadStatuses } from "@tekinsof/core/leads/schemas";
import { grades } from "@tekinsof/core/scoring/options";
import Link from "next/link";
import type { ReactNode } from "react";
import { gradeLabels } from "@/components/scoring/score-card";
import { Button, Input, Select } from "@/components/ui";
import { sortLabels, sourceLabels, statusLabels } from "./labels";

export type LeadQuery = {
  q?: string;
  estado?: string;
  dueno?: string;
  origen?: string;
  grado?: string;
  campana?: string;
  desde?: string;
  hasta?: string;
  sin_gestion?: string;
  descartados?: string;
  orden?: string;
  page?: string;
  ver?: string;
};

// Every key a filter can set (the search box joins the same form through form="filtros").
export const filterKeys = [
  "q",
  "estado",
  "dueno",
  "origen",
  "grado",
  "campana",
  "desde",
  "hasta",
  "sin_gestion",
  "descartados",
  "orden",
] as const;

function Labeled({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      {children}
    </div>
  );
}

export function LeadFilters({
  query,
  owners,
  campaigns,
}: {
  query: LeadQuery;
  owners: { id: string; name: string }[];
  campaigns: { id: string; name: string }[];
}) {
  return (
    <form id="filtros" action="/leads" className="space-y-4" aria-label="Filtros de leads">
      <Labeled id="estado" label="Estado">
        <Select id="estado" name="estado" defaultValue={query.estado ?? ""} className="w-full">
          <option value="">Todos (sin descartados)</option>
          {leadStatuses.map((status) => (
            <option key={status} value={status}>
              {statusLabels[status]}
            </option>
          ))}
        </Select>
      </Labeled>
      <Labeled id="dueno" label="Dueño">
        <Select id="dueno" name="dueno" defaultValue={query.dueno ?? ""} className="w-full">
          <option value="">Todos</option>
          <option value="mios">Mis leads</option>
          {owners.map((owner) => (
            <option key={owner.id} value={owner.id}>
              {owner.name}
            </option>
          ))}
        </Select>
      </Labeled>
      <Labeled id="origen" label="Origen">
        <Select id="origen" name="origen" defaultValue={query.origen ?? ""} className="w-full">
          <option value="">Todos</option>
          {Object.entries(sourceLabels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </Labeled>
      <Labeled id="grado" label="Calificación">
        <Select id="grado" name="grado" defaultValue={query.grado ?? ""} className="w-full">
          <option value="">Todas</option>
          {grades.map((grade) => (
            <option key={grade} value={grade}>
              {gradeLabels[grade]}
            </option>
          ))}
        </Select>
      </Labeled>
      {campaigns.length > 0 ? (
        <Labeled id="campana" label="Campaña">
          <Select id="campana" name="campana" defaultValue={query.campana ?? ""} className="w-full">
            <option value="">Todas</option>
            {campaigns.map((campaign) => (
              <option key={campaign.id} value={campaign.id}>
                {campaign.name}
              </option>
            ))}
          </Select>
        </Labeled>
      ) : null}
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Recibido</legend>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
          <Labeled id="desde" label="Desde">
            <Input id="desde" name="desde" type="date" defaultValue={query.desde} />
          </Labeled>
          <Labeled id="hasta" label="Hasta">
            <Input id="hasta" name="hasta" type="date" defaultValue={query.hasta} />
          </Labeled>
        </div>
      </fieldset>
      <div className="space-y-2">
        <label className="flex min-h-9 items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="sin_gestion"
            value="1"
            defaultChecked={query.sin_gestion === "1"}
            className="size-4"
          />
          Sin gestionar (nunca contactados)
        </label>
        <label className="flex min-h-9 items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="descartados"
            value="1"
            defaultChecked={query.descartados === "1"}
            className="size-4"
          />
          Incluir descartados
        </label>
      </div>
      <Labeled id="orden" label="Ordenar por">
        <Select
          id="orden"
          name="orden"
          defaultValue={query.orden ?? "recientes"}
          className="w-full"
        >
          {Object.entries(sortLabels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </Labeled>
      <div className="flex flex-wrap items-center gap-3 pt-2">
        <Button type="submit">Aplicar filtros</Button>
        <Link
          href="/leads"
          className="text-sm font-medium text-link underline-offset-2 hover:underline"
        >
          Limpiar todo
        </Link>
      </div>
    </form>
  );
}
