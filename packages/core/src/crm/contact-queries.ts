import { and, asc, desc, eq, getTableColumns, isNull } from "drizzle-orm";
import { z } from "zod";
import type { DbOrTx } from "../db/client.ts";
import { companies, contacts, opportunities } from "../db/schema.ts";

// A contact with its company and the opportunities where they are the client's person.
export async function getContact(db: DbOrTx, id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const [contact] = await db
    .select({ ...getTableColumns(contacts), companyName: companies.name })
    .from(contacts)
    .leftJoin(companies, eq(contacts.companyId, companies.id))
    .where(and(eq(contacts.id, id), isNull(contacts.deletedAt)));
  if (!contact) return null;
  const contactOpportunities = await db
    .select({ id: opportunities.id, title: opportunities.title, stage: opportunities.stage })
    .from(opportunities)
    .where(and(eq(opportunities.contactId, id), isNull(opportunities.deletedAt)))
    .orderBy(desc(opportunities.createdAt));
  return { ...contact, opportunities: contactOpportunities };
}

export async function listCompanyOptions(db: DbOrTx) {
  return db
    .select({ id: companies.id, name: companies.name })
    .from(companies)
    .where(isNull(companies.deletedAt))
    .orderBy(asc(companies.name));
}
