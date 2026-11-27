import { randomBytes } from "node:crypto";
import nodemailer from "nodemailer";
import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma.js";
import { logger } from "./logger.js";
import { obtenerEmpresa } from "./empresaCache.js";
import { opcionesTransporteSmtp } from "./smtpOpciones.js";
import { planDespuesDeFallo, correoParaAvisosInternos } from "./correoReintentos.js";
import { identificadorEnvio } from "./eventosCorreo.js";

// Bandeja de salida de correos. Antes cada correo se mandaba «y se olvidaba»: si el SMTP fallaba (como
// pasó en noviembre de 2026, con el proveedor de internet bloqueando los puertos de correo) solo quedaba
// una línea en el log y el ciudadano nunca recibía su constancia. Ahora:
//   1. el correo se GUARDA (CorreoSaliente) con todo su contenido y adjuntos,
//   2. se intenta enviar de inmediato,
//   3. si falla, se reintenta solo con esperas crecientes (ver correoReintentos.ts) y, si se agotan los
//      intentos, queda «fallido» a la vista en el detalle de la PQR, con el motivo y un botón «Reenviar».
// Y después de salir (v1.5.0): Brevo avisa si llegó, rebotó o lo abrieron (eventosCorreo.ts), y los
// correos al ciudadano llevan copia oculta al buzón de PQRS si así está configurado (Empresa).

export type TipoCorreo = "pqr_radicada" | "pqr_respondida" | "pqr_mensaje" | "pqr_mensaje_ciudadano";

interface Adjunto {
  filename: string;
  content: Buffer;
}
interface MensajeSmtp {
  from: string;
  to: string;
  bcc?: string;
  messageId?: string;
  headers?: Record<string, string>;
  subject: string;
  text: string;
  html: string;
  attachments?: Adjunto[];
}

// Lo que se puede mostrar en el panel (sin el contenido ni los adjuntos).
export const SELECCION_CORREO = {
  id: true,
  tipo: true,
  destinatario: true,
  asunto: true,
  estado: true,
  intentos: true,
  ultimoError: true,
  proximoIntento: true,
  enviadoEn: true,
  createdAt: true,
  copiaOculta: true,
  entrega: true,
  entregaDetalle: true,
  entregaEn: true,
  abiertoEn: true,
} satisfies Prisma.CorreoSalienteSelect;

// Para pruebas: reemplaza el envío real por una función propia.
let entregadorDePrueba: ((m: MensajeSmtp) => Promise<void>) | null = null;
export function _usarEntregadorDePrueba(fn: ((m: MensajeSmtp) => Promise<void>) | null): void {
  entregadorDePrueba = fn;
}

async function entregar(m: MensajeSmtp): Promise<void> {
  if (entregadorDePrueba) return entregadorDePrueba(m);
  const empresa = await obtenerEmpresa();
  if (!empresa.smtpHost || !empresa.smtpUser || !empresa.smtpPass) {
    throw new Error("El correo no está configurado (Administración → Empresa → Correo)");
  }
  await nodemailer.createTransport(opcionesTransporteSmtp(empresa)).sendMail(m);
}

// Correos que se están enviando en este momento (un solo proceso de backend): evita que el envío
// inmediato y la revisión periódica manden el mismo correo dos veces.
const enProceso = new Set<number>();

export async function encolarCorreo(d: {
  tipo: TipoCorreo;
  pqrId?: number | null;
  destinatario: string;
  asunto: string;
  texto: string;
  html: string;
  adjuntos?: Adjunto[];
  copiaOculta?: string | null;
}) {
  const fila = await prisma.correoSaliente.create({
    data: {
      tipo: d.tipo,
      pqrId: d.pqrId ?? null,
      destinatario: d.destinatario,
      copiaOculta: d.copiaOculta || null,
      asunto: d.asunto,
      texto: d.texto,
      html: d.html,
      adjuntos: d.adjuntos?.length ? d.adjuntos.map((a) => ({ filename: a.filename, base64: a.content.toString("base64") })) : undefined,
    },
  });
  // Primer intento ya, sin hacer esperar a quien encola (la radicación o la respuesta no deben
  // demorarse por el correo).
  void procesarCorreo(fila.id).catch((err) => logger.error({ err, correoId: fila.id }, "Error inesperado al enviar un correo"));
  return fila;
}

export async function procesarCorreo(id: number): Promise<"enviado" | "pendiente" | "fallido" | "omitido"> {
  if (enProceso.has(id)) return "omitido";
  enProceso.add(id);
  try {
    const c = await prisma.correoSaliente.findUnique({ where: { id } });
    if (!c || c.estado === "enviado") return "omitido";
    const empresa = await obtenerEmpresa();
    const adjuntos = Array.isArray(c.adjuntos)
      ? (c.adjuntos as { filename: string; base64: string }[]).map((a) => ({ filename: a.filename, content: Buffer.from(a.base64, "base64") }))
      : undefined;
    // Cada envío lleva su propio Message-ID y cabecera para reconocer después los avisos de Brevo.
    const dominio = (correoParaAvisosInternos(empresa) ?? "").split("@")[1]?.trim().toLowerCase() || "fluvi.local";
    const envio = identificadorEnvio(id, dominio, randomBytes(6).toString("hex"));
    const copia = c.copiaOculta && c.copiaOculta.trim().toLowerCase() !== c.destinatario.trim().toLowerCase() ? c.copiaOculta : undefined;
    // ANTES de enviar: el envío nuevo queda como el vigente (si Brevo avisa enseguida, el aviso ya
    // encuentra su Message-ID), lo que se sabía de la entrega del envío anterior se limpia, y sus avisos
    // pasan a «envío anterior» en el seguimiento.
    await prisma.$transaction([
      prisma.correoSaliente.update({
        where: { id },
        data: { messageId: envio.messageId, entrega: null, entregaDetalle: null, entregaEn: null, abiertoEn: null },
      }),
      prisma.correoEvento.updateMany({ where: { correoId: id, vigente: true }, data: { vigente: false } }),
    ]);
    try {
      await entregar({
        from: empresa.smtpFrom || empresa.smtpUser,
        to: c.destinatario,
        bcc: copia,
        messageId: `<${envio.messageId}>`,
        headers: { "X-Mailin-custom": envio.cabecera },
        subject: c.asunto,
        text: c.texto,
        html: c.html,
        attachments: adjuntos,
      });
      await prisma.correoSaliente.update({
        where: { id },
        data: { estado: "enviado", enviadoEn: new Date(), intentos: c.intentos + 1, ultimoError: null },
      });
      return "enviado";
    } catch (err) {
      const intentos = c.intentos + 1;
      const plan = planDespuesDeFallo(intentos, new Date());
      const motivo = (err instanceof Error ? err.message : String(err)).slice(0, 500);
      await prisma.correoSaliente.update({
        where: { id },
        data: { intentos, ultimoError: motivo, estado: plan.estado, proximoIntento: plan.proximoIntento },
      });
      logger.warn({ correoId: id, intentos, estado: plan.estado, motivo }, "No se pudo enviar un correo; queda en la bandeja de salida");
      return plan.estado;
    }
  } finally {
    enProceso.delete(id);
  }
}

// Envía los correos pendientes cuyo turno ya llegó (de a pocos, del más atrasado al más reciente).
export async function procesarPendientes(limite = 20): Promise<number> {
  const pendientes = await prisma.correoSaliente.findMany({
    where: { estado: "pendiente", proximoIntento: { lte: new Date() } },
    orderBy: { proximoIntento: "asc" },
    take: limite,
    select: { id: true },
  });
  for (const p of pendientes) await procesarCorreo(p.id);
  return pendientes.length;
}

// Reenvío manual desde el panel: vuelve a «pendiente» con los intentos en cero y lo intenta ya.
// Sirve también para mandar de nuevo uno que ya salió (si el ciudadano dice que no le llegó).
export async function reenviarCorreo(id: number) {
  await prisma.correoSaliente.update({ where: { id }, data: { estado: "pendiente", intentos: 0, proximoIntento: new Date() } });
  const resultado = await procesarCorreo(id);
  const correo = await prisma.correoSaliente.findUnique({ where: { id }, select: SELECCION_CORREO });
  return { resultado, correo };
}

export function iniciarColaCorreos(log: { error: (obj: unknown, msg: string) => void }): void {
  const revisar = () => {
    procesarPendientes().catch((err) => log.error({ err }, "Error revisando la bandeja de salida de correos"));
  };
  // Al arrancar (por si quedaron pendientes de antes del reinicio) y luego cada minuto.
  setTimeout(revisar, 20_000);
  setInterval(revisar, 60_000);
  // Limpieza diaria: los correos ya enviados se guardan un año.
  const limpiar = () => {
    prisma.correoSaliente
      .deleteMany({ where: { estado: "enviado", enviadoEn: { lt: new Date(Date.now() - 365 * 24 * 60 * 60 * 1000) } } })
      .catch(() => {});
  };
  limpiar();
  setInterval(limpiar, 24 * 60 * 60 * 1000);
}
