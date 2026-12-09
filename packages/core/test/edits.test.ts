import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Actor } from "../src/auth/permissions.ts";
import { getContact } from "../src/crm/contact-queries.ts";
import { createTestDb, type Db } from "../src/db/client.ts";
import {
  auditEvents,
  companies,
  contacts,
  leads,
  opportunities,
  quotes,
  users,
} from "../src/db/schema.ts";
import { updateLeadDetails } from "../src/leads/edit.ts";
import { updateOpportunity } from "../src/sales/opportunity-edit.ts";

const gerencia: Actor = { id: "g", email: "g@tekinsof.com", role: "gerencia" };
const ventasA: Actor = { id: "va", email: "va@tekinsof.com", role: "ventas" };
const ventasB: Actor = { id: "vb", email: "vb@tekinsof.com", role: "ventas" };

let db: Db;
let close: () => Promise<void>;
let leadId: string;
let companyA: string;
let companyB: string;
let contactA: string;
let contactB: string;
let seq = 0;

async function opportunity(stage = "propuesta"): Promise<string> {
  const [row] = await db
    .insert(opportunities)
    .values({
      title: "ERP",
      ownerId: "va",
      stage,
      amountCents: 100_000,
      companyId: companyA,
      contactId: contactA,
      ...(stage === "ganada" ? { wonAt: new Date() } : {}),
    })
    .returning({ id: opportunities.id });
  if (!row) throw new Error("setup");
  return row.id;
}

async function quote(opportunityId: string, status: string): Promise<string> {
  seq += 1;
  const [row] = await db
    .insert(quotes)
    .values({
      number: `CT-2026-8${String(seq).padStart(4, "0")}`,
      opportunityId,
      ownerId: "va",
      status,
      exchangeRate: "3.7500",
      companyId: companyA,
      contactId: contactA,
    })
    .returning({ id: quotes.id });
  if (!row) throw new Error("setup");
  return row.id;
}

const base = (id: string) => ({
  opportunityId: id,
  title: "ERP corregido",
  amountCents: 250_000,
  currency: "USD" as const,
  companyId: companyA,
  contactId: contactA,
});

beforeAll(async () => {
  ({ db, close } = await createTestDb());
  await db.insert(users).values([
    { id: "g", name: "Gerencia", email: "g@tekinsof.com", role: "gerencia" },
    { id: "va", name: "Vendedora A", email: "va@tekinsof.com", role: "ventas" },
    { id: "vb", name: "Vendedor B", email: "vb@tekinsof.com", role: "ventas" },
  ]);
  const [lead] = await db
    .insert(leads)
    .values({ source: "whatsapp", fullName: "Jaun Prez", phone: "+51987000111", ownerId: "va" })
    .returning({ id: leads.id });
  leadId = lead?.id ?? "";
  const rows = await db
    .insert(companies)
    .values([{ name: "Acme SAC" }, { name: "Beta EIRL" }])
    .returning({ id: companies.id });
  companyA = rows[0]?.id ?? "";
  companyB = rows[1]?.id ?? "";
  const people = await db
    .insert(contacts)
    .values([
      { fullName: "Ana de Acme", companyId: companyA },
      { fullName: "Beto de Beta", companyId: companyB },
    ])
    .returning({ id: contacts.id });
  contactA = people[0]?.id ?? "";
  contactB = people[1]?.id ?? "";
});
afterAll(async () => {
  await close();
});

describe("updateLeadDetails", () => {
  it("el dueño corrige los datos y queda auditado lo que cambió", async () => {
    const result = await updateLeadDetails(db, ventasA, {
      leadId,
      fullName: "Juan Pérez",
      phone: "987 000 111",
      email: "Juan@Empresa.pe",
      companyName: "Empresa SAC",
    });
    expect(result).toEqual({
      ok: true,
      data: { leadId, changed: ["fullName", "email", "companyName"] },
    });
    const [row] = await db.select().from(leads).where(eq(leads.id, leadId));
    expect(row).toMatchObject({
      fullName: "Juan Pérez",
      email: "juan@empresa.pe",
      phone: "+51987000111",
    });
    const [audit] = await db
      .select({ metadata: auditEvents.metadata })
      .from(auditEvents)
      .where(and(eq(auditEvents.action, "lead.updated"), eq(auditEvents.targetId, leadId)));
    expect(audit?.metadata).toMatchObject({
      changes: { fullName: { from: "Jaun Prez", to: "Juan Pérez" } },
    });
  });

  it("otro vendedor no puede editarlo; Gerencia sí", async () => {
    const input = { leadId, fullName: "Otro nombre", phone: "987000111" };
    const denied = await updateLeadDetails(db, ventasB, input);
    expect(denied.ok).toBe(false);
    if (!denied.ok) expect(denied.error.code).toBe("FORBIDDEN");
    expect((await updateLeadDetails(db, gerencia, input)).ok).toBe(true);
  });

  it("exige un correo o un teléfono válidos", async () => {
    const none = await updateLeadDetails(db, ventasA, { leadId, fullName: "Sin datos" });
    expect(none.ok).toBe(false);
    if (!none.ok) expect(none.error.fields?.email).toBe("Indica un correo o un teléfono");
    const bad = await updateLeadDetails(db, ventasA, { leadId, fullName: "X Y", phone: "123456" });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error.fields?.phone).toBe("Teléfono inválido");
  });

  it("sin cambios no escribe auditoría", async () => {
    const before = await db.select().from(auditEvents);
    const [row] = await db.select().from(leads).where(eq(leads.id, leadId));
    const result = await updateLeadDetails(db, ventasA, {
      leadId,
      fullName: row?.fullName ?? "",
      phone: row?.phone ?? "",
      email: row?.email ?? "",
      companyName: row?.companyName ?? "",
    });
    expect(result.ok && result.data.changed).toEqual([]);
    expect(await db.select().from(auditEvents)).toHaveLength(before.length);
  });
});

describe("updateOpportunity", () => {
  it("el dueño corrige título, monto y moneda", async () => {
    const id = await opportunity();
    const result = await updateOpportunity(db, ventasA, base(id));
    expect(result.ok && result.data.changed).toEqual(["title", "amountCents", "currency"]);
    const [row] = await db.select().from(opportunities).where(eq(opportunities.id, id));
    expect(row).toMatchObject({ title: "ERP corregido", amountCents: 250_000, currency: "USD" });
  });

  it("cambiar la empresa actualiza las cotizaciones no enviadas", async () => {
    const id = await opportunity();
    const draft = await quote(id, "borrador");
    const sent = await quote(id, "enviada");
    const result = await updateOpportunity(db, ventasA, {
      ...base(id),
      companyId: companyB,
      contactId: contactB,
    });
    expect(result.ok).toBe(true);
    const company = async (quoteId: string) =>
      (await db.select().from(quotes).where(eq(quotes.id, quoteId)))[0]?.companyId;
    expect(await company(draft)).toBe(companyB);
    expect(await company(sent)).toBe(companyA);
  });

  it("rechaza un contacto de otra empresa", async () => {
    const id = await opportunity();
    const result = await updateOpportunity(db, ventasA, { ...base(id), contactId: contactB });
    expect(result.ok).toBe(false);
    if (!result.ok)
      expect(result.error.fields?.contactId).toBe("El contacto pertenece a otra empresa");
  });

  it("una oportunidad ganada solo la edita Gerencia", async () => {
    const id = await opportunity("ganada");
    const denied = await updateOpportunity(db, ventasA, base(id));
    expect(denied.ok).toBe(false);
    if (!denied.ok)
      expect(denied.error.message).toBe("Solo Gerencia puede editar una oportunidad cerrada");
    expect((await updateOpportunity(db, gerencia, base(id))).ok).toBe(true);
  });

  it("otro vendedor no edita una oportunidad ajena", async () => {
    const id = await opportunity();
    const result = await updateOpportunity(db, ventasB, base(id));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("FORBIDDEN");
  });
});

describe("getContact", () => {
  it("trae la empresa y sus oportunidades", async () => {
    const contact = await getContact(db, contactA);
    expect(contact?.companyName).toBe("Acme SAC");
    expect(contact?.opportunities.length).toBeGreaterThan(0);
    expect(await getContact(db, "no-uuid")).toBeNull();
  });
});
