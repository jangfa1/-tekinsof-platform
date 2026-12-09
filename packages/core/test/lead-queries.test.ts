import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type Db } from "../src/db/client.ts";
import { activities, leads, opportunities, quotes, users } from "../src/db/schema.ts";
import { getLeadPanel, listLeads } from "../src/leads/queries.ts";

let db: Db;
let close: () => Promise<void>;
const ids: Record<string, string> = {};

async function lead(key: string, values: Partial<typeof leads.$inferInsert>) {
  const [row] = await db
    .insert(leads)
    .values({ source: "manual", fullName: key, phone: "+51999000111", ...values })
    .returning({ id: leads.id });
  if (!row) throw new Error("setup");
  ids[key] = row.id;
}

const names = async (filters: Parameters<typeof listLeads>[1]) =>
  (await listLeads(db, filters)).rows.map((row) => row.fullName);

beforeAll(async () => {
  ({ db, close } = await createTestDb());
  await db
    .insert(users)
    .values({ id: "va", name: "Vendedora", email: "va@tekinsof.com", role: "ventas" });
  // Lima days: 2026-11-03 starts at 05:00 UTC.
  await lead("Ana Torres", {
    email: "ana@acme.pe",
    companyName: "Acme SAC",
    createdAt: new Date("2026-11-03T05:30:00Z"),
    score: 80,
    ownerId: "va",
  });
  await lead("Bruno Díaz", {
    phone: "+51987654321",
    createdAt: new Date("2026-11-04T04:59:00Z"),
    score: 20,
  });
  await lead("Carla Ruiz", {
    status: "descartado",
    discardReason: "Sin presupuesto",
    createdAt: new Date("2026-11-04T15:00:00Z"),
  });
  await lead("Diego 100%_real", {
    status: "contactado",
    firstContactedAt: new Date("2026-11-05T15:00:00Z"),
    createdAt: new Date("2026-11-01T15:00:00Z"),
  });
  await db.insert(activities).values({
    leadId: ids["Diego 100%_real"],
    ownerId: "va",
    type: "llamada",
    subject: "Primera llamada",
    createdAt: new Date("2026-11-05T15:00:00Z"),
  });
});
afterAll(async () => {
  await close();
});

describe("listLeads", () => {
  it("oculta los descartados salvo que se pidan", async () => {
    expect(await names({})).not.toContain("Carla Ruiz");
    expect(await names({ includeDiscarded: true })).toContain("Carla Ruiz");
    expect(await names({ status: "descartado" })).toEqual(["Carla Ruiz"]);
  });

  it("busca por nombre, correo, empresa y teléfono", async () => {
    expect(await names({ q: "torres" })).toEqual(["Ana Torres"]);
    expect(await names({ q: "ACME" })).toEqual(["Ana Torres"]);
    expect(await names({ q: "ana@acme" })).toEqual(["Ana Torres"]);
    expect(await names({ q: "987 654" })).toEqual(["Bruno Díaz"]);
  });

  it("escapa los comodines de la búsqueda", async () => {
    expect(await names({ q: "100%_" })).toEqual(["Diego 100%_real"]);
    expect(await names({ q: "%" })).toEqual(["Diego 100%_real"]);
  });

  it("filtra por días de Lima, ambos inclusive", async () => {
    // Bruno llegó a las 23:59 del 03/11 en Lima.
    expect((await names({ from: "2026-11-03", to: "2026-11-03" })).sort()).toEqual([
      "Ana Torres",
      "Bruno Díaz",
    ]);
    expect(await names({ from: "2026-11-04", to: "no-es-fecha" })).toEqual([]);
  });

  it("sin gestionar = nuevo y sin primer contacto", async () => {
    expect((await names({ unmanaged: true })).sort()).toEqual(["Ana Torres", "Bruno Díaz"]);
  });

  it("ordena por última interacción, nombre y calificación", async () => {
    expect((await names({ sort: "interaccion" }))[0]).toBe("Diego 100%_real");
    expect(await names({ sort: "nombre" })).toEqual([
      "Ana Torres",
      "Bruno Díaz",
      "Diego 100%_real",
    ]);
    expect((await names({ sort: "calificacion" })).slice(0, 2)).toEqual([
      "Ana Torres",
      "Bruno Díaz",
    ]);
  });

  it("la última interacción es la actividad más reciente o la llegada", async () => {
    const { rows } = await listLeads(db, { sort: "nombre" });
    const byName = Object.fromEntries(rows.map((row) => [row.fullName, row.lastInteractionAt]));
    expect(byName["Diego 100%_real"]).toEqual(new Date("2026-11-05T15:00:00Z"));
    expect(byName["Ana Torres"]).toEqual(new Date("2026-11-03T05:30:00Z"));
  });

  it("informa el rango mostrado", async () => {
    const result = await listLeads(db, {});
    expect(result).toMatchObject({ total: 3, first: 1, last: 3, page: 1, pageCount: 1 });
    expect(await listLeads(db, { q: "nadie" })).toMatchObject({ total: 0, first: 0, last: 0 });
  });
});

describe("getLeadPanel", () => {
  it("trae la oportunidad y sus cotizaciones", async () => {
    const leadId = ids["Ana Torres"] ?? "";
    const [opp] = await db
      .insert(opportunities)
      .values({ title: "ERP Acme", ownerId: "va", leadId, amountCents: 1_500_000 })
      .returning({ id: opportunities.id });
    if (!opp) throw new Error("setup");
    await db.insert(quotes).values({
      number: "CT-2026-00001",
      opportunityId: opp.id,
      ownerId: "va",
      exchangeRate: "3.7500",
      totalCents: 1_770_000,
    });
    const panel = await getLeadPanel(db, leadId);
    expect(panel?.opportunity).toMatchObject({ title: "ERP Acme", stage: "calificacion" });
    expect(panel?.quotes).toEqual([
      expect.objectContaining({ number: "CT-2026-00001", totalCents: 1_770_000 }),
    ]);
  });

  it("un id inválido o inexistente devuelve null", async () => {
    expect(await getLeadPanel(db, "x")).toBeNull();
    expect(await getLeadPanel(db, "00000000-0000-4000-8000-000000000000")).toBeNull();
  });
});
