import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Actor } from "../src/auth/permissions.ts";
import { handleLeadReassigned } from "../src/automation/lead-reassigned.ts";
import { createTestDb, type Db } from "../src/db/client.ts";
import { auditEvents, leads, opportunities, outbox, quotes, users } from "../src/db/schema.ts";
import { createMailer } from "../src/integrations/graph.ts";
import { countPortfolio, reassignLeads, reassignPortfolio } from "../src/leads/reassign.ts";

const gerencia: Actor = { id: "g", email: "g@tekinsof.com", role: "gerencia" };
const ventasA: Actor = { id: "va", email: "va@tekinsof.com", role: "ventas" };
const now = new Date("2026-11-05T15:00:00.000Z");

let db: Db;
let close: () => Promise<void>;
let quoteSeq = 0;

async function lead(name: string, ownerId: string | null): Promise<string> {
  const [row] = await db
    .insert(leads)
    .values({ source: "manual", fullName: name, phone: "+51999000111", ownerId })
    .returning({ id: leads.id });
  if (!row) throw new Error("setup");
  return row.id;
}

async function opportunity(
  title: string,
  ownerId: string,
  leadId: string | null,
  stage = "propuesta",
): Promise<string> {
  const [row] = await db
    .insert(opportunities)
    .values({
      title,
      ownerId,
      leadId,
      stage,
      ...(stage === "ganada" ? { wonAt: now } : {}),
    })
    .returning({ id: opportunities.id });
  if (!row) throw new Error("setup");
  return row.id;
}

async function quote(opportunityId: string, ownerId: string, status: string): Promise<string> {
  quoteSeq += 1;
  const [row] = await db
    .insert(quotes)
    .values({
      number: `CT-2026-9${String(quoteSeq).padStart(4, "0")}`,
      opportunityId,
      ownerId,
      status,
      exchangeRate: "3.7500",
    })
    .returning({ id: quotes.id });
  if (!row) throw new Error("setup");
  return row.id;
}

const ownerOf = async (table: typeof leads | typeof opportunities | typeof quotes, id: string) => {
  const [row] = await db.select({ ownerId: table.ownerId }).from(table).where(eq(table.id, id));
  return row?.ownerId;
};

beforeAll(async () => {
  ({ db, close } = await createTestDb());
  await db.insert(users).values([
    { id: "g", name: "Gerencia", email: "g@tekinsof.com", role: "gerencia" },
    { id: "va", name: "Vendedora A", email: "va@tekinsof.com", role: "ventas" },
    { id: "vb", name: "Vendedor B", email: "vb@tekinsof.com", role: "ventas" },
    { id: "mk", name: "Marketing", email: "mk@tekinsof.com", role: "marketing" },
    { id: "old", name: "Ex vendedor", email: "old@tekinsof.com", role: "ventas", isActive: false },
  ]);
});
afterAll(async () => {
  await close();
});

describe("reassignLeads", () => {
  it("solo Gerencia puede reasignar", async () => {
    const id = await lead("Sin permiso", "va");
    const result = await reassignLeads(db, ventasA, { leadIds: [id], toUserId: "vb" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("FORBIDDEN");
  });

  it("rechaza destinos inactivos o sin rol comercial", async () => {
    const id = await lead("Destino", "va");
    for (const toUserId of ["old", "mk", "nadie"]) {
      const result = await reassignLeads(db, gerencia, { leadIds: [id], toUserId });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.fields?.toUserId).toBeDefined();
    }
  });

  it("mueve el lead, sus oportunidades abiertas y sus cotizaciones no enviadas", async () => {
    const id = await lead("Cliente ERP", "va");
    const open = await opportunity("ERP abierto", "va", id);
    const wonLead = await lead("Cliente ganado", "va");
    const won = await opportunity("ERP ganado", "va", wonLead, "ganada");
    const draft = await quote(open, "va", "borrador");
    const approved = await quote(open, "va", "aprobada");
    const sent = await quote(open, "va", "enviada");

    const result = await reassignLeads(
      db,
      gerencia,
      { leadIds: [id, wonLead], toUserId: "vb" },
      now,
    );
    expect(result).toEqual({ ok: true, data: { leads: 2, opportunities: 1, quotes: 2 } });

    expect(await ownerOf(leads, id)).toBe("vb");
    expect(await ownerOf(opportunities, open)).toBe("vb");
    expect(await ownerOf(opportunities, won)).toBe("va");
    expect(await ownerOf(quotes, draft)).toBe("vb");
    expect(await ownerOf(quotes, approved)).toBe("vb");
    expect(await ownerOf(quotes, sent)).toBe("va");

    const audits = await db
      .select({ action: auditEvents.action, metadata: auditEvents.metadata })
      .from(auditEvents)
      .where(inArray(auditEvents.targetId, [id, open]));
    expect(audits).toEqual(
      expect.arrayContaining([
        { action: "lead.reassigned", metadata: { from: "va", to: "vb" } },
        { action: "opportunity.reassigned", metadata: { from: "va", to: "vb", quotes: 2 } },
      ]),
    );
    const [event] = await db
      .select({ payload: outbox.payload })
      .from(outbox)
      .where(eq(outbox.eventName, "lead/reassigned"));
    expect(event?.payload).toMatchObject({ opportunityIds: [open], toUserId: "vb" });
  });

  it("reasigna varios a la vez y asigna los que no tenían dueño", async () => {
    const ids = [await lead("Uno", "va"), await lead("Dos", null), await lead("Tres", "vb")];
    const result = await reassignLeads(db, gerencia, { leadIds: ids, toUserId: "vb" }, now);
    expect(result).toEqual({ ok: true, data: { leads: 2, opportunities: 0, quotes: 0 } });
    const owners = await db
      .select({ ownerId: leads.ownerId })
      .from(leads)
      .where(inArray(leads.id, ids));
    expect(owners.every((row) => row.ownerId === "vb")).toBe(true);
  });

  it("si todos ya son de esa persona responde CONFLICT", async () => {
    const id = await lead("Ya es tuyo", "vb");
    const result = await reassignLeads(db, gerencia, { leadIds: [id], toUserId: "vb" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("CONFLICT");
  });

  it("exige al menos un lead", async () => {
    const result = await reassignLeads(db, gerencia, { leadIds: [], toUserId: "vb" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.fields?.leadIds).toBe("Selecciona al menos un lead");
  });
});

describe("reassignPortfolio", () => {
  it("pasa toda la cartera de un vendedor que se retira", async () => {
    await db
      .insert(users)
      .values({ id: "sale", name: "Se retira", email: "sale@tekinsof.com", role: "ventas" });
    const l1 = await lead("Cartera 1", "sale");
    const l2 = await lead("Cartera 2", "sale");
    const loose = await opportunity("Sin lead", "sale", null);
    const closed = await opportunity("Cerrada", "sale", null, "ganada");
    await quote(loose, "sale", "pendiente_aprobacion");

    expect(await countPortfolio(db, "sale")).toEqual({ leads: 2, opportunities: 1 });
    const result = await reassignPortfolio(
      db,
      gerencia,
      { fromUserId: "sale", toUserId: "va" },
      now,
    );
    expect(result).toEqual({ ok: true, data: { leads: 2, opportunities: 1, quotes: 1 } });
    expect(await ownerOf(leads, l1)).toBe("va");
    expect(await ownerOf(leads, l2)).toBe("va");
    expect(await ownerOf(opportunities, loose)).toBe("va");
    expect(await ownerOf(opportunities, closed)).toBe("sale");
    expect(await countPortfolio(db, "sale")).toEqual({ leads: 0, opportunities: 0 });
  });

  it("no permite reasignar a la misma persona", async () => {
    const result = await reassignPortfolio(db, gerencia, { fromUserId: "va", toUserId: "va" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.fields?.toUserId).toBe("Elige a otra persona");
  });
});

describe("handleLeadReassigned", () => {
  const mailer = createMailer({ driver: "log" });
  const deps = { mailer, systemSender: "notificaciones@tekinsof.com", crmBaseUrl: "http://crm" };

  it("avisa al nuevo dueño con enlaces a lo que recibió", async () => {
    const id = await lead("Aviso <b>", "vb");
    const result = await handleLeadReassigned(db, deps, { leadIds: [id], toUserId: "vb" });
    expect(result).toEqual({ ok: true, data: { notified: true } });
    const mail = mailer.outbox.at(-1);
    expect(mail?.to).toEqual(["vb@tekinsof.com"]);
    expect(mail?.subject).toBe("Se te reasignaron 1 lead");
    expect(mail?.html).toContain(`http://crm/leads/${id}`);
    expect(mail?.html).toContain("Aviso &lt;b&gt;");
  });

  it("no avisa lo que ya pasó a otra persona", async () => {
    const id = await lead("Se fue de nuevo", "va");
    const before = mailer.outbox.length;
    const result = await handleLeadReassigned(db, deps, { leadIds: [id], toUserId: "vb" });
    expect(result).toEqual({ ok: true, data: { notified: false } });
    expect(mailer.outbox.length).toBe(before);
  });
});
