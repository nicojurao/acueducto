// Seguimiento de entrega de correos: qué pasó con cada correo DESPUÉS de que el servidor de correo
// (Brevo) lo aceptó. «Enviado» en la bandeja de salida (colaCorreos.ts) solo significa que Brevo lo
// recibió para entregarlo; si el ciudadano escribió un correo inventado o con un error, el rebote llega
// minutos después y antes nadie se enteraba. Brevo avisa cada novedad a una dirección de Fluvi
// (routes/publico/correoEventos.ts) y este módulo, puro para poder probarlo, la interpreta.
//
// Cómo se sabe a qué correo corresponde un aviso: cada envío sale con un Message-ID propio
// «<fluvi.<id>.<envio>@dominio>» y con la cabecera «X-Mailin-custom: fluvi:<id>:<envio>», que Brevo
// devuelve en sus avisos. <envio> cambia en cada envío del mismo correo (p. ej. al reenviarlo), así los
// avisos de un envío anterior se guardan en el historial pero no cambian el estado actual.

export type Entrega = "aplazado" | "rebote_temporal" | "entregado" | "rebotado" | "invalido" | "bloqueado" | "error";

// Estados de entrega que significan «al ciudadano no le llegó (o todavía no)»: la PQR se marca en la lista.
export const ENTREGAS_FALLIDAS: Entrega[] = ["rebote_temporal", "rebotado", "invalido", "bloqueado", "error"];

// Precedencia: un rebote definitivo no lo tapa un «entregado» tardío, y «entregado» tapa un aplazamiento.
const RANGO: Record<Entrega, number> = {
  aplazado: 1,
  rebote_temporal: 1,
  entregado: 2,
  rebotado: 3,
  invalido: 3,
  bloqueado: 3,
  error: 3,
};

const ENTREGA_POR_EVENTO: Record<string, Entrega> = {
  deferred: "aplazado",
  soft_bounce: "rebote_temporal",
  delivered: "entregado",
  hard_bounce: "rebotado",
  invalid_email: "invalido",
  blocked: "bloqueado",
  error: "error",
};

// Aperturas reales (la persona abrió el correo o hizo clic en un enlace).
const APERTURAS = new Set(["opened", "unique_opened", "click"]);
// Apple Mail descarga las imágenes de todos los correos por su cuenta: «abierto» sin que nadie lo lea.
// Sí prueba que el correo llegó, pero no cuenta como apertura.
const APERTURAS_AUTOMATICAS = new Set(["proxy_open", "unique_proxy_open"]);

// Brevo nombra los eventos distinto en su panel, su API y sus avisos; se aceptan las variantes.
const ALIAS: Record<string, string> = {
  sent: "request",
  delivery: "delivered",
  hardbounce: "hard_bounce",
  hard_bounced: "hard_bounce",
  softbounce: "soft_bounce",
  soft_bounced: "soft_bounce",
  invalid: "invalid_email",
  complaint: "spam",
  first_opening: "unique_opened",
  open: "opened",
  clicked: "click",
  clicks: "click",
  unsubscribe: "unsubscribed",
  deferral: "deferred",
};

export function normalizarEvento(valor: unknown): string | null {
  if (typeof valor !== "string") return null;
  const k = valor.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (!k) return null;
  return ALIAS[k] ?? k;
}

export interface EventoCorreo {
  evento: string;
  destinatario: string; // en minúsculas
  fecha: Date;
  messageId: string | null; // sin los < >
  correoId: number | null;
  envio: string | null;
  detalle: string | null;
}

export function limpiarMessageId(valor: unknown): string | null {
  if (typeof valor !== "string") return null;
  const limpio = valor.trim().replace(/^<|>$/g, "").trim();
  return limpio || null;
}

// Message-ID y cabecera de un envío. «aleatorio»: solo letras minúsculas y números.
export function identificadorEnvio(correoId: number, dominio: string, aleatorio: string) {
  const envio = `fluvi.${correoId}.${aleatorio}`;
  return { messageId: `${envio}@${dominio}`, cabecera: `fluvi:${correoId}:${aleatorio}` };
}

function identidad(cabecera: unknown, messageId: string | null): { correoId: number; envio: string } | null {
  const c = typeof cabecera === "string" ? cabecera.trim().match(/^fluvi:(\d+):([a-z0-9]+)$/i) : null;
  if (c) return { correoId: Number(c[1]), envio: c[2].toLowerCase() };
  const m = messageId?.match(/^fluvi\.(\d+)\.([a-z0-9]+)@/i);
  if (m) return { correoId: Number(m[1]), envio: m[2].toLowerCase() };
  return null;
}

function leerFecha(o: Record<string, unknown>, ahora: Date): Date {
  const tsEvento = Number(o.ts_event ?? o.ts);
  if (Number.isFinite(tsEvento) && tsEvento > 1e9 && tsEvento < 1e11) return new Date(tsEvento * 1000);
  const tsMs = Number(o.ts_epoch);
  if (Number.isFinite(tsMs) && tsMs > 1e12) return new Date(tsMs);
  // «date» viene sin zona horaria: no se usa, mejor la hora de llegada del aviso.
  return ahora;
}

// Lee el cuerpo de un aviso de Brevo (un evento, una lista, o { events: [...] }). Lo que no se entiende
// se descarta sin fallar.
export function leerEventosBrevo(cuerpo: unknown, ahora = new Date()): EventoCorreo[] {
  const lista: unknown[] = Array.isArray(cuerpo)
    ? cuerpo
    : cuerpo && typeof cuerpo === "object" && Array.isArray((cuerpo as { events?: unknown }).events)
      ? (cuerpo as { events: unknown[] }).events
      : cuerpo && typeof cuerpo === "object"
        ? [cuerpo]
        : [];
  const eventos: EventoCorreo[] = [];
  for (const item of lista) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const evento = normalizarEvento(o.event);
    const destinatario = typeof o.email === "string" ? o.email.trim().toLowerCase() : "";
    if (!evento || !destinatario) continue;
    const messageId = limpiarMessageId(o["message-id"] ?? o.messageId ?? o.message_id);
    const id = identidad(o["X-Mailin-custom"] ?? o["x-mailin-custom"] ?? o["X-Mailin-Custom"], messageId);
    const detalleCrudo = [o.reason, o.link].find((v) => typeof v === "string" && v.trim()) as string | undefined;
    eventos.push({
      evento,
      destinatario,
      fecha: leerFecha(o, ahora),
      messageId,
      correoId: id?.correoId ?? null,
      envio: id?.envio ?? null,
      detalle: detalleCrudo ? detalleCrudo.trim().slice(0, 300) : null,
    });
  }
  return eventos;
}

// ¿El aviso es del envío actual del correo (y no de uno anterior)?
export function esDelEnvioVigente(messageIdFila: string | null, ev: Pick<EventoCorreo, "correoId" | "envio" | "messageId">): boolean {
  if (!messageIdFila) return false;
  if (ev.correoId != null && ev.envio) return messageIdFila.toLowerCase().startsWith(`fluvi.${ev.correoId}.${ev.envio}@`);
  return !!ev.messageId && ev.messageId === messageIdFila;
}

export interface ResumenEntrega {
  entrega: string | null;
  entregaDetalle: string | null;
  entregaEn: Date | null;
  abiertoEn: Date | null;
}

// Cómo cambia el estado de entrega de un correo con un aviso nuevo. null = no cambia nada.
export function aplicarEvento(
  actual: ResumenEntrega,
  ev: Pick<EventoCorreo, "evento" | "fecha" | "detalle">
): Partial<ResumenEntrega> | null {
  const cambios: Partial<ResumenEntrega> = {};
  const esApertura = APERTURAS.has(ev.evento);
  // Si se abrió, llegó (aunque el aviso de «entregado» no haya llegado o llegue después).
  const nueva: Entrega | undefined = ENTREGA_POR_EVENTO[ev.evento] ?? (esApertura || APERTURAS_AUTOMATICAS.has(ev.evento) ? "entregado" : undefined);

  if (nueva) {
    const rangoActual = actual.entrega ? (RANGO[actual.entrega as Entrega] ?? 0) : 0;
    const rangoNuevo = RANGO[nueva];
    if (rangoNuevo > rangoActual) {
      cambios.entrega = nueva;
      cambios.entregaEn = ev.fecha;
      cambios.entregaDetalle = nueva === "entregado" ? null : ev.detalle;
    } else if (rangoNuevo === rangoActual && rangoNuevo === 1 && (!actual.entregaEn || ev.fecha >= actual.entregaEn)) {
      // Entre dos aplazamientos manda el más reciente.
      if (actual.entrega !== nueva || actual.entregaDetalle !== ev.detalle) {
        cambios.entrega = nueva;
        cambios.entregaEn = ev.fecha;
        cambios.entregaDetalle = ev.detalle;
      }
    } else if (rangoNuevo === rangoActual && nueva === "entregado" && actual.entregaEn && ev.fecha < actual.entregaEn) {
      // El «entregado» real llegó después de una apertura: la hora de entrega es la más temprana.
      cambios.entregaEn = ev.fecha;
    }
  }

  if (esApertura && (!actual.abiertoEn || ev.fecha < actual.abiertoEn)) cambios.abiertoEn = ev.fecha;

  return Object.keys(cambios).length ? cambios : null;
}
