import { describe, expect, it } from "vitest";
import { renderLeadAckEmail } from "../src/automation/lead-ack-email.ts";

describe("renderLeadAckEmail", () => {
  it("saluda por el nombre, firma Xiomara Guia y muestra el resumen", () => {
    const html = renderLeadAckEmail({
      fullName: "María Pérez Soto",
      serviceName: "Power BI",
      companyName: "Constructora Andes",
      message: "Necesitamos tableros de costos por obra.",
    });
    expect(html).toContain("¡Gracias, María!");
    expect(html).toContain("Xiomara Guia");
    expect(html).toContain("Gerente comercial");
    expect(html).toContain("mailto:xguia@tekinsof.com");
    expect(html).toContain("Power BI");
    expect(html).toContain("Constructora Andes");
    expect(html).toContain("outlook.office365.com/book/");
  });

  it("escapa el HTML que escribe el prospecto", () => {
    const html = renderLeadAckEmail({
      fullName: "<script>x</script>",
      message: '<img src=x onerror="alert(1)">',
    });
    expect(html).not.toContain("<script>x");
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;img");
  });

  it("omite el resumen si no hay datos y recorta mensajes largos", () => {
    expect(renderLeadAckEmail({ fullName: "Luis" })).not.toContain("Resumen de tu consulta");
    const html = renderLeadAckEmail({
      fullName: "Luis",
      message: "a".repeat(1000),
    });
    expect(html).toContain("…");
    expect(html).not.toContain("a".repeat(300));
  });
});
