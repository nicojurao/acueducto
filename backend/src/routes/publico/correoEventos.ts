import { Router } from "express";
import rateLimit from "express-rate-limit";
import { timingSafeEqual } from "node:crypto";
import { obtenerEmpresa } from "../../lib/empresaCache.js";
import { leerEventosBrevo } from "../../lib/eventosCorreo.js";
import { registrarEventosCorreo } from "../../lib/seguimientoCorreos.js";
import { logger } from "../../lib/logger.js";

// Avisos de Brevo sobre los correos enviados (entregado, rebotó, abierto…): Brevo los manda a
// https://<dominio>/api/publico/correo-eventos/<clave>. Sin sesión (es Brevo quien llama), así que la
// única protección es la clave del final, que se genera en Administración → Empresa → Seguimiento de
// entrega y se puede cambiar cuando se quiera. Lo peor que permite alguien con la clave es inventar
// estados de entrega. index.ts monta esta ruta ANTES del registro de peticiones para que la clave no
// quede escrita en los logs.
export const correoEventosPublicoRouter = Router();

// Generoso: Brevo puede mandar ráfagas (cada correo genera 2-4 avisos, y la copia oculta otros tantos).
const limite = rateLimit({ windowMs: 60_000, limit: 600, standardHeaders: true, legacyHeaders: false });

function mismaClave(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

correoEventosPublicoRouter.post("/:clave", limite, async (req, res) => {
  const empresa = await obtenerEmpresa();
  if (!empresa.tokenEventosCorreo || !mismaClave(req.params.clave, empresa.tokenEventosCorreo)) {
    return res.status(404).json({ error: "No encontrado" });
  }
  const eventos = leerEventosBrevo(req.body);
  const r = await registrarEventosCorreo(eventos);
  if (r.desconocidos > 0) {
    // Sin el correo del destinatario: solo lo necesario para diagnosticar por qué no se reconoció.
    logger.info(
      { desconocidos: r.desconocidos, ejemplos: eventos.slice(0, 3).map((e) => ({ evento: e.evento, messageId: e.messageId, correoId: e.correoId })) },
      "Avisos de Brevo de correos que no están en la bandeja de salida"
    );
  }
  res.json({ recibidos: eventos.length, ...r });
});
