// Example data for looking at /marketing, /campanas and lead grades on a LOCAL database: about
// 180 leads over the last 75 days across Facebook, Instagram, Google, TikTok and organic, with
// grades, first contacts, opportunities (some won, some lost), daily spend and one unmapped Meta
// campaign. Deterministic (fixed seed). Refuses anything but PGlite, so it never touches Supabase.
//
//   pnpm --filter @tekinsof/core db:seed:dashboard           # add the data (once)
//   pnpm --filter @tekinsof/core db:seed:dashboard --reset   # remove it and add it again
//
// Stop `pnpm dev` first: PGlite locks its directory to one process.
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { eq, inArray, like } from "drizzle-orm";
import { createDb, type Db } from "../src/db/client.ts";
import { campaignSpendDaily, campaigns, leads, opportunities, users } from "../src/db/schema.ts";
import { recordTouchpoint } from "../src/marketing/attribution.ts";
import { scoreAndStore } from "../src/scoring/lead-scoring.ts";
import { budgetRanges, companySizes, companyTypes } from "../src/scoring/options.ts";
import { limaDate } from "../src/time/business-hours.ts";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const envFile = join(repoRoot, ".env");
if (existsSync(envFile)) process.loadEnvFile(envFile);
const url = process.env.DATABASE_URL ?? "";
if (!url.startsWith("pglite://")) {
  console.error(
    "seed-dashboard: solo corre contra una base local PGlite (DATABASE_URL=pglite://…)",
  );
  process.exit(1);
}

const PREFIX = "demo-dash-";
const DAY_MS = 24 * 60 * 60 * 1000;
const DAYS = 75;
const UNMAPPED = "120200000000000901";

// Deterministic pseudo-random numbers (mulberry32), so every run builds the same data.
let state = 20261031;
function random(): number {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)] as T;
const between = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));
const chance = (p: number) => random() < p;

const firstNames = [
  "Ana",
  "Luis",
  "Rosa",
  "Carlos",
  "Lucía",
  "Jorge",
  "María",
  "Pedro",
  "Elena",
  "Diego",
  "Carla",
  "Miguel",
];
const lastNames = [
  "Torres",
  "Quispe",
  "Ramos",
  "Mendoza",
  "Flores",
  "Rojas",
  "Paredes",
  "Vargas",
  "Castillo",
  "Huamán",
];
const companies = [
  "Andina Logística",
  "Grupo Pacífico",
  "Textiles Lima",
  "AgroNorte",
  "Constructora Sur",
  "Clínica San Pablo",
  "Minera Ccollpa",
  "Retail Perú",
  "Distribuidora Rímac",
  "Colegio Santa Ana",
];
const services = [
  "integracion-erp",
  "integracion-crm",
  "desarrollo-de-software",
  "power-bi-y-analitica",
  "automatizacion-de-procesos",
  "microsoft-365",
  "ciberseguridad",
  "marketing-digital",
  "mesa-de-ayuda",
];

type Platform = "facebook" | "instagram" | "google" | "tiktok" | null;
const channels: {
  platform: Platform;
  weight: number;
  source: string;
  campaign: string | null;
  landing: string | null;
}[] = [
  {
    platform: "facebook",
    weight: 30,
    source: "meta_lead_ads",
    campaign: "meta-erp",
    landing: null,
  },
  {
    platform: "instagram",
    weight: 25,
    source: "meta_lead_ads",
    campaign: "instagram-bi",
    landing: null,
  },
  {
    platform: "google",
    weight: 25,
    source: "landing",
    campaign: "google-crm",
    landing: "integracion-crm-google",
  },
  {
    platform: "tiktok",
    weight: 12,
    source: "tiktok_lead_ads",
    campaign: "tiktok-automatizacion",
    landing: null,
  },
  { platform: null, weight: 8, source: "web_form", campaign: null, landing: null },
];
const channelOf = () => {
  let roll = random() * 100;
  for (const channel of channels) {
    roll -= channel.weight;
    if (roll < 0) return channel;
  }
  return channels[0] as (typeof channels)[number];
};

const campaignRows = [
  {
    key: "meta-erp",
    name: "Meta — Integración ERP",
    channel: "meta_ads",
    meta: "120200000000000101",
  },
  {
    key: "instagram-bi",
    name: "Instagram — Tableros Power BI",
    channel: "meta_ads",
    meta: "120200000000000102",
  },
  { key: "google-crm", name: "Google Search — Integración CRM", channel: "google_ads", meta: null },
  {
    key: "tiktok-automatizacion",
    name: "TikTok — Automatización",
    channel: "tiktok_ads",
    meta: null,
  },
];

async function reset(db: Db) {
  const demoCampaigns = await db
    .select({ id: campaigns.id })
    .from(campaigns)
    .where(like(campaigns.slug, `${PREFIX}%`));
  const ids = demoCampaigns.map((c) => c.id);
  const demoLeads = await db
    .select({ id: leads.id })
    .from(leads)
    .where(like(leads.fullName, "% (demo)"));
  if (demoLeads.length) {
    await db.delete(opportunities).where(
      inArray(
        opportunities.leadId,
        demoLeads.map((l) => l.id),
      ),
    );
    await db.delete(leads).where(
      inArray(
        leads.id,
        demoLeads.map((l) => l.id),
      ),
    );
  }
  await db.delete(campaignSpendDaily).where(eq(campaignSpendDaily.externalCampaignId, UNMAPPED));
  if (ids.length) {
    await db.delete(campaignSpendDaily).where(inArray(campaignSpendDaily.campaignId, ids));
    await db.delete(campaigns).where(inArray(campaigns.id, ids));
  }
  await db.delete(users).where(like(users.id, `${PREFIX}%`));
}

async function seed(db: Db) {
  const now = new Date();
  const sellers = [
    {
      id: `${PREFIX}ventas-1`,
      name: "Valeria Demo",
      email: "valeria.demo@e2e.tekinsof.test",
      role: "ventas",
    },
    {
      id: `${PREFIX}ventas-2`,
      name: "Renzo Demo",
      email: "renzo.demo@e2e.tekinsof.test",
      role: "ventas",
    },
  ];
  await db.insert(users).values(sellers.map((s) => ({ ...s, receivesLeads: false })));

  const campaignIds: Record<string, string> = {};
  for (const c of campaignRows) {
    const [row] = await db
      .insert(campaigns)
      .values({
        name: c.name,
        slug: `${PREFIX}${c.key}`,
        channel: c.channel,
        externalRefs: c.meta ? { meta: [c.meta] } : {},
      })
      .returning({ id: campaigns.id });
    campaignIds[c.key] = row?.id ?? "";
  }

  let created = 0;
  let opportunityCount = 0;
  for (let ago = DAYS; ago >= 0; ago--) {
    for (let n = between(1, 4); n > 0; n--) {
      // Office hours in Lima (09:00–19:00 = 14:00–00:00 UTC).
      const createdAt = new Date(now.getTime() - ago * DAY_MS);
      createdAt.setUTCHours(between(14, 23), between(0, 59), 0, 0);
      if (createdAt > now) continue;
      const channel = channelOf();
      const first = pick(firstNames);
      const last = pick(lastNames);
      const company = pick(companies);
      const corporate = chance(0.6);
      const contacted = chance(0.75);
      const owner = pick(sellers);
      const values = {
        fullName: `${first} ${last} (demo)`,
        email:
          `${first}.${last}.${created}@${corporate ? `${company.toLowerCase().replace(/[^a-z]/g, "")}.pe` : "gmail.com"}`.toLowerCase(),
        phone: `+519${String(10000000 + created).padStart(8, "0")}`,
        companyName: chance(0.8) ? company : null,
        serviceInterest: chance(0.85) ? pick(services) : null,
        message: chance(0.5)
          ? "Queremos una propuesta para ordenar nuestros procesos y medir resultados este trimestre."
          : null,
        companySize: chance(0.7) ? pick(companySizes) : null,
        budgetRange: chance(0.6) ? pick(budgetRanges) : null,
        companyType: chance(0.6) ? pick(companyTypes) : null,
        source: channel.source,
        adPlatform: channel.platform,
        campaignId: channel.campaign ? (campaignIds[channel.campaign] ?? null) : null,
        landingSlug: channel.landing,
        gclid: channel.platform === "google" ? `demo-gclid-${created}` : null,
        ownerId: owner.id,
        assignedAt: createdAt,
        firstContactedAt: contacted
          ? new Date(createdAt.getTime() + between(1, 30) * 60 * 60 * 1000)
          : null,
        status: contacted ? pick(["contactado", "calificado"]) : "nuevo",
        consentAt: createdAt,
        consentVersion: "demo",
        createdAt,
      };
      const [lead] = await db.insert(leads).values(values).returning({ id: leads.id });
      if (!lead) continue;
      created++;
      await recordTouchpoint(db, lead.id, values, createdAt, true);
      await scoreAndStore(db, lead.id, createdAt);

      if (contacted && chance(0.32)) {
        const stage = pick([
          "calificacion",
          "propuesta",
          "negociacion",
          "ganada",
          "ganada",
          "perdida",
        ]);
        const closedAt = new Date(
          Math.min(now.getTime(), createdAt.getTime() + between(7, 40) * DAY_MS),
        );
        await db.insert(opportunities).values({
          title: `${values.serviceInterest ?? "Proyecto"} — ${company}`,
          stage,
          amountCents: between(50, 600) * 10000,
          leadId: lead.id,
          ownerId: owner.id,
          createdAt: new Date(createdAt.getTime() + 2 * DAY_MS),
          wonAt: stage === "ganada" ? closedAt : null,
          lostAt: stage === "perdida" ? closedAt : null,
          lostReason: stage === "perdida" ? "Eligió otro proveedor" : null,
        });
        await db.update(leads).set({ status: "convertido" }).where(eq(leads.id, lead.id));
        opportunityCount++;
      }
    }
  }

  // Daily spend: Meta synced (per platform), Google and TikTok typed in by hand, plus 10 days of
  // a Meta campaign nobody mapped (the alert on /campanas).
  const spend: (typeof campaignSpendDaily.$inferInsert)[] = [];
  for (let ago = DAYS; ago >= 1; ago--) {
    const date = limaDate(new Date(now.getTime() - ago * DAY_MS));
    const meta = (key: string, platform: string, min: number, max: number) => {
      const row = campaignRows.find((c) => c.key === key);
      spend.push({
        campaignId: campaignIds[key],
        provider: "meta",
        adPlatform: platform,
        externalCampaignId: row?.meta,
        externalCampaignName: row?.name,
        date,
        spendCents: between(min, max) * 100,
        impressions: between(2000, 9000),
        clicks: between(40, 220),
      });
    };
    meta("meta-erp", "facebook", 60, 120);
    meta("meta-erp", "instagram", 10, 25);
    meta("instagram-bi", "instagram", 40, 90);
    spend.push({
      campaignId: campaignIds["google-crm"],
      provider: "manual",
      adPlatform: "google",
      date,
      spendCents: between(80, 150) * 100,
    });
    spend.push({
      campaignId: campaignIds["tiktok-automatizacion"],
      provider: "manual",
      adPlatform: "tiktok",
      date,
      spendCents: between(30, 60) * 100,
    });
    if (ago <= 10) {
      spend.push({
        campaignId: null,
        provider: "meta",
        adPlatform: "facebook",
        externalCampaignId: UNMAPPED,
        externalCampaignName: "Meta — Remarketing (demo)",
        date,
        spendCents: between(20, 40) * 100,
      });
    }
  }
  await db.insert(campaignSpendDaily).values(spend);
  return { created, opportunityCount, spendRows: spend.length };
}

const { db, close } = createDb(url);
try {
  const existing = await db
    .select({ id: campaigns.id })
    .from(campaigns)
    .where(like(campaigns.slug, `${PREFIX}%`));
  if (existing.length && !process.argv.includes("--reset")) {
    console.log("seed-dashboard: los datos de ejemplo ya existen (usa --reset para rehacerlos)");
  } else {
    await reset(db);
    const result = await seed(db);
    console.log(
      `seed-dashboard: ${result.created} leads, ${result.opportunityCount} oportunidades, ${result.spendRows} días de gasto`,
    );
  }
} finally {
  await close();
}
