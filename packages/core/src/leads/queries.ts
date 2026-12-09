import {
  and,
  asc,
  desc,
  eq,
  getTableColumns,
  gte,
  isNull,
  lt,
  ne,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { z } from "zod";
import type { DbOrTx } from "../db/client.ts";
import { activities, campaigns, leads, opportunities, quotes, users } from "../db/schema.ts";

export const PAGE_SIZE = 25;

export const leadSorts = [
  "recientes",
  "antiguos",
  "interaccion",
  "nombre",
  "calificacion",
] as const;
export type LeadSort = (typeof leadSorts)[number];

export type LeadFilters = {
  q?: string;
  status?: string;
  ownerId?: string;
  source?: string;
  campaignId?: string;
  grade?: string;
  /** Lima calendar days, YYYY-MM-DD, both inclusive. */
  from?: string;
  to?: string;
  /** Still `nuevo` and never contacted. */
  unmanaged?: boolean;
  /** Discarded leads are hidden unless asked for (or filtered by that status). */
  includeDiscarded?: boolean;
  sort?: LeadSort;
  page?: number;
};

const isoDay = z.iso.date();
// Lima is UTC−05:00 all year (business-hours.ts); a day starts at 05:00 UTC.
const limaStart = (day: string) => new Date(`${day}T00:00:00-05:00`);
const nextDay = (day: string) => new Date(limaStart(day).getTime() + 24 * 60 * 60 * 1000);

// Last logged activity, or the moment the lead arrived when nobody has touched it yet.
const lastInteractionAt =
  sql<Date>`coalesce((select max(${activities.createdAt}) from ${activities} where ${activities.leadId} = ${leads.id}), ${leads.createdAt})`.mapWith(
    leads.createdAt,
  );

const leadColumns = {
  ...getTableColumns(leads),
  ownerName: users.name,
  campaignName: campaigns.name,
  campaignSlug: campaigns.slug,
};

function searchCondition(raw: string): SQL | undefined {
  const term = raw.trim().slice(0, 100);
  if (!term) return undefined;
  const like = `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const digits = term.replace(/\D/g, "");
  return or(
    sql`${leads.fullName} ilike ${like}`,
    sql`${leads.email} ilike ${like}`,
    sql`${leads.companyName} ilike ${like}`,
    digits.length >= 4 ? sql`${leads.phone} like ${`%${digits}%`}` : undefined,
  );
}

const orderings: Record<LeadSort, SQL[]> = {
  recientes: [desc(leads.createdAt)],
  antiguos: [asc(leads.createdAt)],
  interaccion: [sql`${lastInteractionAt} desc`, desc(leads.createdAt)],
  nombre: [asc(leads.fullName), desc(leads.createdAt)],
  calificacion: [sql`${leads.score} desc nulls last`, desc(leads.createdAt)],
};

export async function listLeads(db: DbOrTx, filters: LeadFilters) {
  const from = filters.from && isoDay.safeParse(filters.from).success ? filters.from : undefined;
  const to = filters.to && isoDay.safeParse(filters.to).success ? filters.to : undefined;
  const where = and(
    isNull(leads.deletedAt),
    filters.status ? eq(leads.status, filters.status) : undefined,
    !filters.status && !filters.includeDiscarded ? ne(leads.status, "descartado") : undefined,
    filters.ownerId ? eq(leads.ownerId, filters.ownerId) : undefined,
    filters.source ? eq(leads.source, filters.source) : undefined,
    filters.campaignId ? eq(leads.campaignId, filters.campaignId) : undefined,
    filters.grade ? eq(leads.grade, filters.grade) : undefined,
    from ? gte(leads.createdAt, limaStart(from)) : undefined,
    to ? lt(leads.createdAt, nextDay(to)) : undefined,
    filters.unmanaged ? and(eq(leads.status, "nuevo"), isNull(leads.firstContactedAt)) : undefined,
    filters.q ? searchCondition(filters.q) : undefined,
  );
  const page = Math.max(1, Math.floor(filters.page ?? 1));
  const [rows, [total]] = await Promise.all([
    db
      .select({ ...leadColumns, lastInteractionAt })
      .from(leads)
      .leftJoin(users, eq(leads.ownerId, users.id))
      .leftJoin(campaigns, eq(leads.campaignId, campaigns.id))
      .where(where)
      .orderBy(...orderings[filters.sort ?? "recientes"])
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),
    db.select({ n: sql<number>`count(*)::int` }).from(leads).where(where),
  ]);
  const n = total?.n ?? 0;
  return {
    rows,
    total: n,
    page,
    first: n === 0 ? 0 : (page - 1) * PAGE_SIZE + 1,
    last: Math.min(page * PAGE_SIZE, n),
    pageCount: Math.max(1, Math.ceil(n / PAGE_SIZE)),
  };
}

export async function getLead(db: DbOrTx, id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const [lead] = await db
    .select(leadColumns)
    .from(leads)
    .leftJoin(users, eq(leads.ownerId, users.id))
    .leftJoin(campaigns, eq(leads.campaignId, campaigns.id))
    .where(and(eq(leads.id, id), isNull(leads.deletedAt)));
  if (!lead) return null;
  const leadActivities = await db
    .select()
    .from(activities)
    .where(eq(activities.leadId, id))
    .orderBy(desc(activities.createdAt));
  return { ...lead, activities: leadActivities };
}

// What the side panel of /leads shows: the lead, its last activities, its opportunity and the
// quotes issued for it.
export async function getLeadPanel(db: DbOrTx, id: string) {
  const lead = await getLead(db, id);
  if (!lead) return null;
  const [opportunity] = await db
    .select({
      id: opportunities.id,
      title: opportunities.title,
      stage: opportunities.stage,
      amountCents: opportunities.amountCents,
      currency: opportunities.currency,
    })
    .from(opportunities)
    .where(and(eq(opportunities.leadId, id), isNull(opportunities.deletedAt)));
  const leadQuotes = opportunity
    ? await db
        .select({
          id: quotes.id,
          number: quotes.number,
          status: quotes.status,
          totalCents: quotes.totalCents,
          currency: quotes.currency,
        })
        .from(quotes)
        .where(eq(quotes.opportunityId, opportunity.id))
        .orderBy(desc(quotes.createdAt))
        .limit(5)
    : [];
  return {
    ...lead,
    activities: lead.activities.slice(0, 5),
    opportunity: opportunity ?? null,
    quotes: leadQuotes,
  };
}

export async function listCampaignOptions(db: DbOrTx) {
  return db
    .select({ id: campaigns.id, name: campaigns.name })
    .from(campaigns)
    .orderBy(asc(campaigns.name));
}
