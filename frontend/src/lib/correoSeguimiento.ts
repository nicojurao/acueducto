import type { CorreoPqr, EventoCorreoPqr } from "../api/client";

// Textos del seguimiento de entrega de correos (avisos de Brevo, backend lib/eventosCorreo.ts).
// Separado del componente para poder probarlo.

const EVENTOS: Record<string, string> = {
  request: "El servidor de correo lo recibió para enviarlo",
  delivered: "Entregado en el buzón",
  opened: "Abierto",
  unique_opened: "Abierto",
  click: "Hizo clic en un enlace del correo",
  proxy_open: "Apertura automática de Apple Mail (no confirma que lo leyó)",
  unique_proxy_open: "Apertura automática de Apple Mail (no confirma que lo leyó)",
  deferred: "Entrega aplazada: el servidor del destinatario pidió reintentar más tarde",
  soft_bounce: "Rebote temporal (buzón lleno o servidor del destinatario caído)",
  hard_bounce: "Rebotó: la dirección no existe",
  invalid_email: "Dirección de correo inválida",
  blocked: "Bloqueado por el servicio de envío (la dirección rebotó antes o pidió no recibir correos)",
  error: "Error del servicio de envío",
  spam: "El destinatario lo marcó como correo no deseado",
  unsubscribed: "El destinatario pidió no recibir más correos",
};

export function etiquetaEvento(evento: string): string {
  return EVENTOS[evento] ?? `Aviso «${evento}»`;
}

export type TonoEntrega = "exito" | "aviso" | "error" | "neutro";

// Estado a mostrar de un correo YA ENVIADO (aceptado por el servidor de correo).
export function resumenEntrega(c: Pick<CorreoPqr, "entrega" | "abiertoEn">): { tono: TonoEntrega; texto: string; consejo: string | null } {
  switch (c.entrega) {
    case "entregado":
      return { tono: "exito", texto: c.abiertoEn ? "Entregado y abierto" : "Entregado", consejo: null };
    case "aplazado":
    case "rebote_temporal":
      return {
        tono: "aviso",
        texto: c.entrega === "aplazado" ? "Entrega aplazada" : "Rebote temporal",
        consejo: "El servicio de envío lo sigue intentando. Si no se entrega en unas horas, conviene llamar al ciudadano.",
      };
    case "rebotado":
    case "invalido":
    case "bloqueado":
    case "error":
      return {
        tono: "error",
        texto: c.entrega === "bloqueado" ? "No llegó: bloqueado" : c.entrega === "error" ? "No llegó: error de envío" : "No llegó: la dirección no existe",
        consejo: "Llama al ciudadano para confirmar su correo, corrígelo en la PQR si hace falta y usa «Reenviar».",
      };
    default:
      return { tono: "neutro", texto: "Aceptado por el servidor de correo (sin confirmación de entrega todavía)", consejo: null };
  }
}

// Historial a mostrar: lo que le pasó al ciudadano, sin los avisos de la copia oculta al buzón interno,
// del más antiguo al más reciente. Si el correo se reenvió a una dirección corregida, los avisos de la
// dirección vieja siguen ahí (marcados como envío anterior).
export function historialVisible(c: Pick<CorreoPqr, "copiaOculta" | "eventos">): EventoCorreoPqr[] {
  const copia = c.copiaOculta?.trim().toLowerCase();
  return (c.eventos ?? []).filter((e) => !copia || e.destinatario.trim().toLowerCase() !== copia);
}

// Dirección completa que se pega en Brevo. Con un dominio público configurado se usa ese (Brevo llama
// desde internet); si no, el de la página donde se está.
export function urlAvisos(s: { ruta: string | null; dominio: string | null }, origen: string): string | null {
  if (!s.ruta) return null;
  return s.dominio ? `https://${s.dominio}${s.ruta}` : `${origen}${s.ruta}`;
}
