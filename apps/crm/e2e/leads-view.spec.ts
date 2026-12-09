import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { loginAs } from "./helpers/login";

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const stamp = Date.now();
const keep = `Vista Activa ${stamp}`;
const gone = `Vista Descartada ${stamp}`;

test.describe.configure({ mode: "serial" });

async function quickAdd(page: Page, name: string, phone: string): Promise<void> {
  await page.goto("/leads/nuevo");
  await page.getByLabel("Nombre").fill(name);
  await page.getByLabel("Teléfono").fill(phone);
  await page.getByRole("button", { name: "Registrar lead" }).click();
  await expect(page).toHaveURL(new RegExp(`/leads/${UUID}$`));
}

const suffix = String(stamp % 100000).padStart(5, "0");

test("ventas registra dos leads y descarta uno", async ({ page }) => {
  await loginAs(page, "ventas");
  await quickAdd(page, keep, `9871${suffix}`);
  await quickAdd(page, gone, `9872${suffix}`);
  await page.getByLabel("Nuevo estado").selectOption("descartado");
  await page.getByLabel("Motivo").fill("Duplicado");
  await page.getByRole("button", { name: "Guardar estado" }).click();
  await expect(page.getByText("Estado actualizado")).toBeVisible();
});

test("la búsqueda encuentra por nombre y por teléfono", async ({ page }) => {
  await loginAs(page, "gerencia");
  await page.goto("/leads");
  await page.getByLabel("Buscar").fill(keep);
  await page.getByRole("button", { name: "Buscar", exact: true }).click();
  await expect(page).toHaveURL(/q=Vista/);
  await expect(page.getByText("Mostrando 1–1 de 1 leads")).toBeVisible();
  await expect(page.getByRole("link", { name: keep })).toBeVisible();

  await page.goto(`/leads?q=9871${suffix}`);
  await expect(page.getByRole("link", { name: keep })).toBeVisible();
});

test("los descartados se ocultan salvo que se incluyan", async ({ page }) => {
  await loginAs(page, "gerencia");
  await page.goto(`/leads?q=${stamp}`);
  await expect(page.getByRole("link", { name: keep })).toBeVisible();
  await expect(page.getByRole("link", { name: gone })).toHaveCount(0);

  // On a desktop viewport the filter column opens by itself after hydration.
  await expect(page.getByLabel("Incluir descartados")).toBeVisible();
  await page.getByLabel("Incluir descartados").check();
  await page.getByRole("button", { name: "Aplicar filtros" }).click();
  await expect(page).toHaveURL(/descartados=1/);
  await expect(page.getByRole("link", { name: gone })).toBeVisible();
  await expect(page.getByText("Filtros (1 activos)")).toBeVisible();
});

test("el nombre abre la ficha lateral sin salir de la lista", async ({ page }) => {
  await loginAs(page, "gerencia");
  await page.goto(`/leads?q=${encodeURIComponent(keep)}`);
  await page.getByRole("link", { name: keep }).click();
  await expect(page).toHaveURL(new RegExp(`ver=${UUID}`));
  const panel = page.getByRole("complementary", { name: keep });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("link", { name: "Llamar" })).toHaveAttribute(
    "href",
    `tel:+519871${suffix}`,
  );
  await expect(panel.getByRole("link", { name: "WhatsApp" })).toHaveAttribute(
    "href",
    `https://wa.me/519871${suffix}`,
  );
  await expect(panel).toContainText("Nadie lo ha contactado todavía.");

  const results = await new AxeBuilder({ page }).analyze();
  const serious = results.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );
  expect(serious).toEqual([]);

  await panel.getByRole("link", { name: "Cerrar ficha" }).click();
  await expect(page).not.toHaveURL(/ver=/);
  await expect(page).toHaveURL(/q=/);
  await expect(page.getByRole("complementary", { name: keep })).toHaveCount(0);
});

test("la ficha lleva a la ficha completa", async ({ page }) => {
  await loginAs(page, "gerencia");
  await page.goto(`/leads?q=${encodeURIComponent(keep)}`);
  await page.getByRole("link", { name: keep }).click();
  await page.getByRole("link", { name: "Ver ficha completa" }).click();
  await expect(page).toHaveURL(new RegExp(`/leads/${UUID}$`));
  await expect(page.getByRole("heading", { level: 1, name: keep })).toBeVisible();
});

test("una búsqueda sin resultados lo dice", async ({ page }) => {
  await loginAs(page, "ventas");
  await page.goto("/leads?q=zzzz-no-existe");
  await expect(page.getByText("Ningún lead coincide")).toBeVisible();
  await expect(page.getByText("Sin resultados")).toBeVisible();
});
