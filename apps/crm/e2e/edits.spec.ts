import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { loginAs } from "./helpers/login";

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const stamp = Date.now();
const suffix = String(stamp % 100000).padStart(5, "0");

test.describe.configure({ mode: "serial" });

const status = (page: Page) => page.getByRole("status");
const item = (page: Page, term: string) =>
  page.locator("dt", { hasText: term }).locator("xpath=following-sibling::dd[1]");

async function seriousViolations(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
  return results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
}

test("ventas corrige el nombre y el teléfono de su lead", async ({ page }) => {
  await loginAs(page, "ventas");
  await page.goto("/leads/nuevo");
  await page.getByLabel("Nombre", { exact: true }).fill(`Jaun Prez ${stamp}`);
  await page.getByLabel("Teléfono", { exact: true }).fill(`9873${suffix}`);
  await page.getByRole("button", { name: "Registrar lead" }).click();
  await expect(page).toHaveURL(new RegExp(`/leads/${UUID}$`));

  await page.getByRole("link", { name: "Editar datos" }).click();
  await expect(page).toHaveURL(/editar=datos/);
  await page.getByLabel("Nombre", { exact: true }).fill(`Juan Pérez ${stamp}`);
  await page.getByLabel("Teléfono", { exact: true }).fill(`9874${suffix}`);
  await page.getByLabel("Empresa", { exact: true }).fill("Empresa Corregida SAC");
  await page.getByRole("button", { name: "Guardar cambios" }).click();

  await expect(status(page)).toHaveText("Datos actualizados");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Juan Pérez ${stamp}`);
  await expect(item(page, "Teléfono")).toHaveText(`+519874${suffix}`);
  await expect(item(page, "Empresa")).toHaveText("Empresa Corregida SAC");
});

test("otro vendedor no puede editar el lead", async ({ page }) => {
  await loginAs(page, "ventas");
  await page.goto(`/leads?q=${encodeURIComponent(`Juan Pérez ${stamp}`)}`);
  await page.getByRole("link", { name: `Juan Pérez ${stamp}` }).click();
  await page.getByRole("link", { name: "Ver ficha completa" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Juan Pérez ${stamp}`);
  await expect(page.getByRole("link", { name: "Editar datos" })).toHaveCount(0);
});

test("un teléfono inválido deja el formulario abierto con el error", async ({ page }) => {
  await loginAs(page, "gerencia");
  await page.goto(`/leads?q=${encodeURIComponent(`Juan Pérez ${stamp}`)}`);
  await page.getByRole("link", { name: `Juan Pérez ${stamp}` }).click();
  await page.getByRole("link", { name: "Ver ficha completa" }).click();
  await page.getByRole("link", { name: "Editar datos" }).click();
  await page.getByLabel("Teléfono", { exact: true }).fill("123456");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page).toHaveURL(/editar=datos/);
  await expect(page.getByRole("alert").filter({ hasText: "Teléfono inválido" })).toBeVisible();

  await page.getByRole("link", { name: "Cancelar" }).click();
  await expect(item(page, "Teléfono")).toHaveText(`+519874${suffix}`);
});

test("las actividades no tienen botón de editar", async ({ page }) => {
  await loginAs(page, "gerencia");
  await page.goto(`/leads?q=${encodeURIComponent(`Juan Pérez ${stamp}`)}`);
  await page.getByRole("link", { name: `Juan Pérez ${stamp}` }).click();
  await page.getByRole("link", { name: "Ver ficha completa" }).click();
  await page.getByLabel("Asunto").fill("Primera llamada");
  await page.getByRole("button", { name: "Registrar actividad" }).click();
  await expect(status(page)).toHaveText("Actividad registrada");
  const activities = page.locator("section", {
    has: page.getByRole("heading", { name: "Actividades", exact: true }),
  });
  await expect(activities).toContainText("Primera llamada");
  await expect(activities.getByRole("link", { name: /Editar/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Editar/ })).toHaveCount(1);
});

test("ventas corrige el título y el monto de su oportunidad", async ({ page }) => {
  await loginAs(page, "ventas");
  await page.goto("/oportunidades#nueva");
  await page.getByText("Nueva oportunidad").click();
  await page.getByLabel("Título", { exact: true }).fill(`Oportunidad mal escrita ${stamp}`);
  await page.getByLabel("Monto estimado").fill("1000");
  await page.getByRole("button", { name: "Crear oportunidad" }).click();
  await expect(page).toHaveURL(new RegExp(`/oportunidades/${UUID}$`));

  await page.getByRole("link", { name: "Editar datos" }).click();
  await page.getByLabel("Título", { exact: true }).fill(`Oportunidad corregida ${stamp}`);
  await page.getByLabel("Monto", { exact: true }).fill("12500.50");
  await page.getByLabel("Moneda").selectOption("USD");
  await page.getByRole("button", { name: "Guardar cambios" }).click();

  await expect(status(page)).toHaveText("Datos actualizados");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    `Oportunidad corregida ${stamp}`,
  );
  await expect(item(page, "Monto")).toContainText("US$");
  await expect(item(page, "Monto")).toContainText("12");
});

test("gerencia corrige una empresa y un contacto", async ({ page }) => {
  await loginAs(page, "gerencia");
  await page.goto("/empresas");
  await page.getByText("Nueva empresa").click();
  await page.getByLabel("Razón social").fill(`Empresa Mal ${stamp}`);
  await page.getByRole("button", { name: "Crear empresa" }).click();
  await expect(page).toHaveURL(new RegExp(`/empresas/${UUID}$`));

  await page.getByRole("link", { name: "Editar datos" }).click();
  await page.getByLabel("Razón social").fill(`Empresa Bien ${stamp}`);
  await page.getByLabel("Rubro", { exact: true }).fill("Retail");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(status(page)).toHaveText("Empresa actualizada");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Empresa Bien ${stamp}`);
  await expect(item(page, "Rubro")).toHaveText("Retail");

  await page.getByLabel("Nombre", { exact: true }).fill(`Contacto Mal ${stamp}`);
  await page.getByRole("button", { name: "Agregar contacto" }).click();
  await page.getByRole("link", { name: `Contacto Mal ${stamp}` }).click();
  await expect(page).toHaveURL(new RegExp(`/contactos/${UUID}$`));
  expect(await seriousViolations(page)).toEqual([]);

  await page.getByRole("link", { name: "Editar datos" }).click();
  await page.getByLabel("Nombre", { exact: true }).fill(`Contacto Bien ${stamp}`);
  await page.getByLabel("Teléfono", { exact: true }).fill(`9875${suffix}`);
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(status(page)).toHaveText("Contacto actualizado");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Contacto Bien ${stamp}`);
  await expect(item(page, "Teléfono")).toHaveText(`+519875${suffix}`);
  await expect(item(page, "Empresa")).toHaveText(`Empresa Bien ${stamp}`);
});

test("el formulario de edición del lead no tiene violaciones serias", async ({ page }) => {
  await loginAs(page, "gerencia");
  await page.goto(`/leads?q=${encodeURIComponent(`Juan Pérez ${stamp}`)}`);
  await page.getByRole("link", { name: `Juan Pérez ${stamp}` }).click();
  await page.getByRole("link", { name: "Ver ficha completa" }).click();
  await page.getByRole("link", { name: "Editar datos" }).click();
  expect(await seriousViolations(page)).toEqual([]);
});
