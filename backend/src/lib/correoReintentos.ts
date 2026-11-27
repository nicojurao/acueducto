// Calendario de reintentos de la bandeja de salida de correos (lib/colaCorreos.ts). Puro, para probarlo.
//
// Tras cada intento fallido se espera cada vez más: 1 min, 5 min, 15 min, 1 h, 3 h, 6 h y 12 h. Son 8
// intentos en total, unas 22 horas, que cubren caídas cortas del SMTP o de internet sin que nadie tenga
// que hacer nada. Si el octavo también falla, el correo queda «fallido» y hay que reenviarlo a mano
// desde el detalle de la PQR (allí se ve el motivo).
export const ESPERAS_MINUTOS = [1, 5, 15, 60, 180, 360, 720];
export const MAX_INTENTOS = ESPERAS_MINUTOS.length + 1;

export function planDespuesDeFallo(
  intentosHechos: number,
  ahora: Date
): { estado: "pendiente" | "fallido"; proximoIntento: Date } {
  if (intentosHechos >= MAX_INTENTOS) return { estado: "fallido", proximoIntento: ahora };
  const indice = Math.min(Math.max(intentosHechos, 1) - 1, ESPERAS_MINUTOS.length - 1);
  return { estado: "pendiente", proximoIntento: new Date(ahora.getTime() + ESPERAS_MINUTOS[indice] * 60_000) };
}

// La dirección a la que llegan los avisos INTERNOS (p. ej. «el ciudadano respondió en la PQR…»). Antes
// era el usuario SMTP, que con un servicio de envío como Brevo es un login técnico
// (xxxx@smtp-brevo.com) y no un buzón: los avisos se habrían perdido. Ahora: el correo del remitente
// («PQRS ACBUM <pqrs@acbum.com.co>» → pqrs@acbum.com.co); si no hay, el correo de contacto de la
// empresa; y solo como último recurso el usuario SMTP.
export function correoParaAvisosInternos(e: { smtpFrom?: string | null; email?: string | null; smtpUser?: string | null }): string | null {
  const desdeRemitente = (e.smtpFrom ?? "").match(/<\s*([^<>\s]+@[^<>\s]+)\s*>/)?.[1] ?? ((e.smtpFrom ?? "").trim().match(/^[^\s<>]+@[^\s<>]+$/) ? (e.smtpFrom ?? "").trim() : null);
  return desdeRemitente || (e.email?.trim() || null) || (e.smtpUser?.trim() || null);
}
