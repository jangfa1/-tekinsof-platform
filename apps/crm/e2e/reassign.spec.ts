import AxeBuilder from "@axe-core/playwright";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { loginAs } from "./helpers/login";

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const stamp = Date.now();
const target = `Destino ${stamp}`;

test.describe.configure({ mode: "serial" });

// A seller with a recognizable name, so Gerencia can pick them in the select.
async function createSeller(browser: Browser, name: string): Promise<void> {
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  const res = await context.request.post("/api/auth/sign-up/email", {
    data: {
      name,
      email: `destino-${stamp}@e2e.tekinsof.test`,
      password: "e2e-password-123456",
      role: "ventas",
    },
  });
  expect(res.status()).toBe(200);
  await context.close();
}

// Leads registered by a seller start owned by that seller.
async function sellerLeads(browser: Browser, names: string[]): Promise<string[]> {
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  const page = await context.newPage();
  await loginAs(page, "ventas");
  const urls: string[] = [];
  for (const [i, name] of names.entries()) {
    await page.goto("/leads/nuevo");
    await page.getByLabel("Nombre").fill(name);
    await page.getByLabel("Teléfono").fill(`9876${String(stamp % 10000).padStart(4, "0")}${i}`);
    await page.getByRole("button", { name: "Registrar lead" }).click();
    await expect(page).toHaveURL(new RegExp(`/leads/${UUID}$`));
    urls.push(new URL(page.url()).pathname);
  }
  await context.close();
  return urls;
}

const owner = (page: Page) =>
  page.locator("dt", { hasText: "Dueño" }).locator("xpath=following-sibling::dd[1]");

let urls: string[] = [];

test.beforeAll(async ({ browser }) => {
  await createSeller(browser, target);
  urls = await sellerLeads(browser, [`Reasignar Uno ${stamp}`, `Reasignar Dos ${stamp}`]);
});

test("ventas no ve la opción de reasignar", async ({ page }) => {
  await loginAs(page, "ventas");
  await page.goto("/leads");
  await expect(page.getByRole("button", { name: "Reasignar seleccionados" })).toHaveCount(0);
});

test("gerencia reasigna un lead desde su detalle", async ({ page }) => {
  await loginAs(page, "gerencia");
  await page.goto(urls[0] ?? "/leads");
  await page.getByLabel("Reasignar a").selectOption({ label: target });
  await page.getByRole("button", { name: "Reasignar", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Lead reasignado");
  await expect(owner(page)).toHaveText(target);
});

test("gerencia reasigna varios leads desde la lista", async ({ page }) => {
  await loginAs(page, "gerencia");
  await page.goto("/leads");
  await page.getByLabel(`Elegir Reasignar Dos ${stamp}`).check();
  await page.getByLabel("Reasignar seleccionados a").selectOption({ label: target });
  await page.getByRole("button", { name: "Reasignar seleccionados" }).click();
  await expect(page.getByRole("status")).toHaveText("1 lead reasignado");
  const row = page.getByRole("row", { name: new RegExp(`Reasignar Dos ${stamp}`) });
  await expect(row).toContainText(target);
});

test("sin elegir leads muestra el error", async ({ page }) => {
  await loginAs(page, "gerencia");
  await page.goto("/leads");
  await page.getByLabel("Reasignar seleccionados a").selectOption({ label: target });
  await page.getByRole("button", { name: "Reasignar seleccionados" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Selecciona al menos un lead" }),
  ).toBeVisible();
});

test("gerencia pasa la cartera completa de un vendedor", async ({ page }) => {
  await loginAs(page, "gerencia");
  await page.goto("/configuracion/usuarios");
  await page
    .getByLabel("De", { exact: true })
    .selectOption({ label: `${target} — 2 leads · 0 oport.` });
  await page.getByLabel("Para").selectOption({ label: "E2E gerencia" });
  await page.getByRole("button", { name: "Reasignar cartera" }).click();
  await expect(page.getByRole("status")).toHaveText(
    "Cartera reasignada: 2 leads y 0 oportunidades",
  );
  await page.goto(urls[1] ?? "/leads");
  await expect(owner(page)).toHaveText("E2E gerencia");
});

test("/leads de gerencia sin violaciones de accesibilidad serias", async ({ page }) => {
  await loginAs(page, "gerencia");
  await page.goto("/leads");
  const results = await new AxeBuilder({ page }).analyze();
  const serious = results.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );
  expect(serious).toEqual([]);
});
