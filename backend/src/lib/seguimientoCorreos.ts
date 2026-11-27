import { prisma } from "./prisma.js";
import { aplicarEvento, esDelEnvioVigente, type EventoCorreo } from "./eventosCorreo.js";

// Guarda los avisos de Brevo (ver eventosCorreo.ts) y actualiza el estado de entrega de cada correo.

// Los avisos de un mismo correo pueden llegar casi juntos (entregado y abierto en el mismo segundo):
// se procesan de a uno por correo para que el segundo no pise lo que escribió el primero. Un solo
// proceso de backend, así que basta un candado en memoria.
const candados = new Map<number, Promise<unknown>>();
async function conCandado<T>(id: number, fn: () => Promise<T>): Promise<T> {
  const previo = candados.get(id) ?? Promise.resolve();
  const actual = previo.catch(() => {}).then(fn);
  candados.set(id, actual);
  try {
    return await actual;
  } finally {
    if (candados.get(id) === actual) candados.delete(id);
  }
}

async function ubicarCorreo(ev: EventoCorreo): Promise<number | null> {
  if (ev.correoId != null) {
    const fila = await prisma.correoSaliente.findUnique({ where: { id: ev.correoId }, select: { id: true } });
    if (fila) return fila.id;
  }
  if (ev.messageId) {
    const fila = await prisma.correoSaliente.findFirst({ where: { messageId: ev.messageId }, select: { id: true } });
    if (fila) return fila.id;
  }
  return null;
}

export async function registrarEventosCorreo(
  eventos: EventoCorreo[]
): Promise<{ registrados: number; aplicados: number; desconocidos: number; repetidos: number }> {
  let registrados = 0;
  let aplicados = 0;
  let desconocidos = 0;
  let repetidos = 0;
  for (const ev of eventos) {
    const correoId = await ubicarCorreo(ev);
    if (correoId == null) {
      desconocidos++;
      continue;
    }
    await conCandado(correoId, async () => {
      const fila = await prisma.correoSaliente.findUnique({
        where: { id: correoId },
        select: { destinatario: true, messageId: true, entrega: true, entregaDetalle: true, entregaEn: true, abiertoEn: true },
      });
      if (!fila) return;
      const vigente = esDelEnvioVigente(fila.messageId, ev);
      // Brevo reintenta un aviso si no recibió respuesta a tiempo: el índice único descarta los repetidos.
      const creado = await prisma.correoEvento.createMany({
        data: [{ correoId, evento: ev.evento, destinatario: ev.destinatario, fecha: ev.fecha, detalle: ev.detalle, vigente }],
        skipDuplicates: true,
      });
      if (creado.count === 0) {
        repetidos++;
        return;
      }
      registrados++;
      // El estado del correo solo lo cambia lo que le pasó al destinatario (no a la copia oculta) en el
      // envío vigente.
      if (!vigente || ev.destinatario !== fila.destinatario.trim().toLowerCase()) return;
      const cambios = aplicarEvento(fila, ev);
      if (!cambios) return;
      await prisma.correoSaliente.update({ where: { id: correoId }, data: cambios });
      aplicados++;
    });
  }
  return { registrados, aplicados, desconocidos, repetidos };
}
