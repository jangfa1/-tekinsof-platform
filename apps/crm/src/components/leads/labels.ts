// Display names shared by the /leads list, its side panel and its filters.
export const sourceLabels: Record<string, string> = {
  web_form: "Formulario web",
  landing: "Landing",
  whatsapp: "WhatsApp",
  referral: "Referido",
  manual: "Manual",
  event: "Evento",
  meta_lead_ads: "Formulario de Meta",
  tiktok_lead_ads: "Formulario de TikTok",
  google_lead_form: "Formulario de Google",
  other: "Otro",
};

export const statusLabels: Record<string, string> = {
  nuevo: "Nuevo",
  contactado: "Contactado",
  calificado: "Calificado",
  descartado: "Descartado",
  convertido: "Convertido",
};

export const statusTones = {
  nuevo: "accent",
  contactado: "neutral",
  calificado: "success",
  descartado: "danger",
  convertido: "success",
} as const;

export const stageLabels: Record<string, string> = {
  calificacion: "Calificación",
  propuesta: "Propuesta",
  negociacion: "Negociación",
  ganada: "Ganada",
  perdida: "Perdida",
};

export const quoteStatusLabels: Record<string, string> = {
  borrador: "Borrador",
  pendiente_aprobacion: "Pendiente de aprobación",
  aprobada: "Aprobada",
  enviada: "Enviada",
  aceptada: "Aceptada",
  rechazada: "Rechazada",
  vencida: "Vencida",
  reemplazada: "Reemplazada",
};

export const activityLabels: Record<string, string> = {
  llamada: "Llamada",
  reunion: "Reunión",
  correo: "Correo",
  whatsapp: "WhatsApp",
  tarea: "Tarea",
  nota: "Nota",
};

export const sortLabels = {
  recientes: "Más recientes",
  interaccion: "Última interacción",
  calificacion: "Mejor calificación",
  nombre: "Nombre (A–Z)",
  antiguos: "Más antiguos",
} as const;

export const shortDateTime = new Intl.DateTimeFormat("es-PE", {
  timeZone: "America/Lima",
  dateStyle: "short",
  timeStyle: "short",
});

// Query string for /leads with some parameters replaced (undefined or "" removes them).
export function leadsHref(
  params: Record<string, string | undefined>,
  overrides: Record<string, string | undefined> = {},
): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...params, ...overrides })) {
    if (value) query.set(key, value);
  }
  const text = query.toString();
  return text ? `/leads?${text}` : "/leads";
}
