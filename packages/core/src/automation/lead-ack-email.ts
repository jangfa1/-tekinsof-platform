import { company } from "../company.ts";
import { escapeHtml } from "../integrations/graph.ts";

// Auto-reply sent to a prospect who filled the web form or a landing. E-mail clients (Outlook in
// particular) ignore most CSS: layout is nested tables, every style is inline, no web fonts or
// images are required, and the brand motif is drawn with coloured cells.

// Signed by the company's commercial contact (company.ts), never by the CRM owner of the lead.
export type LeadAckInput = {
  fullName: string;
  serviceName?: string | null;
  companyName?: string | null;
  message?: string | null;
};

const c = {
  ink: "#1E2126",
  coral: "#FF7F5C",
  lilac: "#E7DBE7",
  surface: "#F7F7F8",
  border: "#E2E3E7",
  muted: "#5B606B",
  white: "#FFFFFF",
};
const font = "'Plus Jakarta Sans','Segoe UI',Helvetica,Arial,sans-serif";
const body = "Inter,'Segoe UI',Helvetica,Arial,sans-serif";

export const leadAckSubject = "Recibimos tu consulta — Tekinsof";

function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] ?? fullName;
}

function excerpt(text: string, max = 280): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

function summaryRow(label: string, value: string): string {
  return `<tr>
<td style="padding:6px 0;font:600 13px/20px ${body};color:${c.muted};width:96px;vertical-align:top;">${label}</td>
<td style="padding:6px 0;font:400 14px/20px ${body};color:${c.ink};vertical-align:top;">${escapeHtml(value)}</td>
</tr>`;
}

function step(n: number, title: string, text: string): string {
  return `<tr>
<td style="padding:0 16px 16px 0;vertical-align:top;width:32px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td width="32" height="32" align="center" valign="middle" bgcolor="${c.coral}" style="width:32px;height:32px;border-radius:16px;font:700 14px/32px ${font};color:${c.ink};">${n}</td>
</tr></table>
</td>
<td style="padding:0 0 16px 0;vertical-align:top;">
<div style="font:600 15px/22px ${font};color:${c.ink};">${title}</div>
<div style="font:400 14px/21px ${body};color:${c.muted};">${text}</div>
</td>
</tr>`;
}

function button(href: string, label: string, primary: boolean): string {
  const bg = primary ? c.coral : c.white;
  const border = primary ? c.coral : c.ink;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="display:inline-table;margin:0 8px 8px 0;"><tr>
<td bgcolor="${bg}" style="border:2px solid ${border};border-radius:10px;">
<a href="${escapeHtml(href)}" target="_blank" style="display:inline-block;padding:12px 22px;font:700 15px/20px ${font};color:${c.ink};text-decoration:none;border-radius:10px;">${label}</a>
</td></tr></table>`;
}

// The three tilted bars of the brand, approximated with three cells (e-mail has no transforms).
const brandBars = `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td width="6" height="22" bgcolor="${c.ink}" style="width:6px;height:22px;border-radius:2px;font-size:0;line-height:0;">&nbsp;</td>
<td width="3" style="font-size:0;">&nbsp;</td>
<td width="6" height="22" bgcolor="${c.coral}" style="width:6px;height:22px;border-radius:2px;font-size:0;line-height:0;">&nbsp;</td>
<td width="3" style="font-size:0;">&nbsp;</td>
<td width="6" height="22" bgcolor="${c.lilac}" style="width:6px;height:22px;border-radius:2px;font-size:0;line-height:0;">&nbsp;</td>
</tr></table>`;

export function renderLeadAckEmail(input: LeadAckInput): string {
  const name = escapeHtml(firstName(input.fullName));
  const rows = [
    input.serviceName ? summaryRow("Servicio", input.serviceName) : "",
    input.companyName ? summaryRow("Empresa", input.companyName) : "",
    input.message ? summaryRow("Mensaje", excerpt(input.message)) : "",
  ].join("");
  const summary = rows
    ? `<tr><td style="padding:0 32px 8px 32px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${c.surface}" style="background:${c.surface};border:1px solid ${c.border};border-radius:14px;">
<tr><td style="padding:16px 20px;">
<div style="font:700 12px/16px ${font};letter-spacing:.08em;text-transform:uppercase;color:${c.muted};padding-bottom:6px;">Resumen de tu consulta</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rows}</table>
</td></tr></table>
</td></tr>`
    : "";
  const whatsapp = `https://wa.me/${company.whatsapp}?text=${encodeURIComponent(
    `Hola, soy ${firstName(input.fullName)}. Acabo de dejar una consulta en la web de Tekinsof.`,
  )}`;
  const contact = company.commercialContact;
  const owner = escapeHtml(contact.name);
  const ownerEmail = escapeHtml(contact.email);

  return `<!DOCTYPE html>
<html lang="es-PE" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only">
<title>${leadAckSubject}</title>
</head>
<body style="margin:0;padding:0;background:${c.surface};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${c.surface};">Gracias por escribirnos. Te contactaremos en menos de 4 horas laborables.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${c.surface}" style="background:${c.surface};">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="${c.white}" style="width:100%;max-width:600px;background:${c.white};border:1px solid ${c.border};border-radius:14px;">

<tr><td style="padding:24px 32px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td style="vertical-align:middle;padding-right:10px;">${brandBars}</td>
<td style="vertical-align:middle;font:700 20px/24px ${font};color:${c.ink};">Tekinsof <span style="font-weight:500;color:${c.muted};">Consulting</span></td>
</tr></table>
</td></tr>

<tr><td bgcolor="${c.ink}" style="background:${c.ink};padding:36px 32px;">
<div style="font:700 26px/34px ${font};color:${c.white};">¡Gracias, ${name}!</div>
<div style="font:600 18px/26px ${font};color:${c.coral};padding-top:4px;">Recibimos tu consulta</div>
<div style="font:400 15px/24px ${body};color:#D5D7DC;padding-top:12px;">Ya está en manos de nuestro equipo. Te escribiremos o llamaremos en <strong style="color:${c.white};">menos de 4 horas laborables</strong>.</div>
</td></tr>
<tr><td height="6" bgcolor="${c.coral}" style="height:6px;font-size:0;line-height:0;">&nbsp;</td></tr>

<tr><td style="padding:28px 32px 8px 32px;font:400 15px/24px ${body};color:${c.ink};">
Hola ${name}, soy <strong>${owner}</strong> y seré tu contacto en Tekinsof. Revisaré tu caso para llegar a la conversación con una propuesta concreta.
</td></tr>
${summary}
<tr><td style="padding:24px 32px 8px 32px;">
<div style="font:700 17px/24px ${font};color:${c.ink};padding-bottom:16px;">¿Qué sigue?</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
${step(1, "Revisamos tu necesidad", "Analizamos lo que nos contaste y preparamos preguntas puntuales.")}
${step(2, "Te contactamos", "Por correo, teléfono o WhatsApp, en menos de 4 horas laborables.")}
${step(3, "Reunión sin costo", "Conversamos 30 minutos y te proponemos una solución a tu medida.")}
</table>
</td></tr>

<tr><td style="padding:8px 32px 8px 32px;">
<div style="font:400 15px/24px ${body};color:${c.ink};padding-bottom:14px;">¿Prefieres adelantar la conversación?</div>
${button(company.bookingsUrl, "Agenda una reunión", true)}${button(whatsapp, "Escríbenos por WhatsApp", false)}
</td></tr>

<tr><td style="padding:24px 32px 28px 32px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid ${c.border};"><tr>
<td style="padding-top:20px;font:400 14px/21px ${body};color:${c.muted};">
Saludos,<br>
<strong style="font:700 15px/22px ${font};color:${c.ink};">${owner}</strong><br>
${escapeHtml(contact.title)} · ${company.legalName}<br>
<a href="mailto:${ownerEmail}" style="color:#C2452A;text-decoration:underline;">${ownerEmail}</a>
</td></tr></table>
</td></tr>

</table>
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;">
<tr><td align="center" style="padding:20px 24px;font:400 12px/18px ${body};color:${c.muted};">
<strong style="color:${c.ink};">${company.legalName}</strong><br>
${escapeHtml(company.address)}<br>
${escapeHtml(company.hours)} · ${escapeHtml(company.phone)}<br>
<a href="${company.website}" style="color:${c.muted};text-decoration:underline;">${company.website.replace("https://", "")}</a><br><br>
Recibes este correo porque completaste un formulario en nuestra web. Si no fuiste tú, ignóralo.
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}
