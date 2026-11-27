import { prisma } from "./prisma.js";
import { obtenerEmpresa } from "./empresaCache.js";
import { encolarCorreo, type TipoCorreo } from "./colaCorreos.js";
import { correoParaAvisosInternos } from "./correoReintentos.js";

function escaparHtml(texto: string): string {
  return texto.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

// Todos los correos pasan por la bandeja de salida (lib/colaCorreos.ts): se guardan, se intentan
// enviar de inmediato y, si fallan, se reintentan solos; el detalle de la PQR muestra su estado.
// Los que van al ciudadano llevan copia oculta al buzón de PQRS (el del remitente) si está activado en
// Empresa → Correo; el aviso interno no, porque ya va a ese buzón.
async function enviar(
  tipo: TipoCorreo,
  pqrId: number | null,
  destinatario: string,
  asunto: string,
  textoPlano: string,
  html: string,
  adjuntos?: { filename: string; content: Buffer }[]
) {
  const empresa = await obtenerEmpresa();
  const copiaOculta = tipo !== "pqr_mensaje_ciudadano" && empresa.copiaCorreosPqrs ? correoParaAvisosInternos(empresa) : null;
  await encolarCorreo({ tipo, pqrId, destinatario, asunto, texto: textoPlano, html, adjuntos, copiaOculta });
}

// Encabezados editables (panel de Parametrización, ver comercial/pqrs.ts), uno por cada momento
// en que el ciudadano recibe un correo — radicación, respuesta/aclaración del funcionario, y
// cierre (la respuesta final que cuenta para el reporte SUI) — así el staff les puede dar un tono
// institucional consistente sin que cada funcionario lo escriba a mano, y sin desplegar código
// para ajustarlo.
type TipoEncabezado = "encabezadoRadicacion" | "encabezadoRespuesta" | "encabezadoCierre";
async function obtenerEncabezado(tipo: TipoEncabezado): Promise<string> {
  const config = await prisma.pqrConfiguracion.findUnique({ where: { id: 1 } });
  return config?.[tipo]?.trim() ?? "";
}

interface PqrParaCorreo {
  id: number;
  numeroRadicado: string | null;
  email: string;
  nombre: string;
}

// "constanciaPdf" es opcional (el generarla puede fallar sin motivo para tumbar el correo) — si
// viene, se adjunta la misma constancia que se puede descargar desde /consultar, para que la
// persona ya tenga el radicado en PDF desde el primer correo sin tener que volver al sitio.
export async function enviarCorreoPqrCreada(pqr: PqrParaCorreo, constanciaPdf?: Buffer): Promise<void> {
  const empresa = await obtenerEmpresa();
  const radicado = pqr.numeroRadicado ?? "";
  const link = `https://${empresa.dominioPqrs}/consultar?q=${encodeURIComponent(radicado)}`;
  const nombre = escaparHtml(pqr.nombre);
  const encabezado = await obtenerEncabezado("encabezadoRadicacion");
  await enviar(
    "pqr_radicada",
    pqr.id,
    pqr.email,
    `Tu PQR ${radicado} fue radicada`,
    `Hola ${pqr.nombre},\n\n` +
      `Tu petición, queja, reclamo o sugerencia quedó radicada con el número ${radicado}.\n\n` +
      (encabezado ? `${encabezado}\n\n` : "") +
      (constanciaPdf ? `Adjunto encontrarás la constancia de radicación en PDF.\n\n` : "") +
      `Puedes ver el estado de tu caso en cualquier momento desde este enlace:\n${link}\n\n` +
      `${empresa.nombre}`,
    `<p>Hola ${nombre},</p>` +
      `<p>Tu petición, queja, reclamo o sugerencia quedó radicada con el número <strong>${radicado}</strong>.</p>` +
      (encabezado ? `<p>${escaparHtml(encabezado).replace(/\n/g, "<br>")}</p>` : "") +
      (constanciaPdf ? `<p>Adjunto encontrarás la constancia de radicación en PDF.</p>` : "") +
      `<p>Puedes ver el estado de tu caso en cualquier momento desde este enlace:</p>` +
      `<p><a href="${link}">${link}</a></p>` +
      `<p>${escaparHtml(empresa.nombre)}</p>`,
    constanciaPdf ? [{ filename: `${radicado || "constancia"}.pdf`, content: constanciaPdf }] : undefined
  );
}

export async function enviarCorreoPqrRespondida(pqr: PqrParaCorreo & { respuesta: string | null }): Promise<void> {
  const empresa = await obtenerEmpresa();
  const radicado = pqr.numeroRadicado ?? "";
  const link = `https://${empresa.dominioPqrs}/consultar?q=${encodeURIComponent(radicado)}`;
  const nombre = escaparHtml(pqr.nombre);
  const respuesta = pqr.respuesta ?? "";
  const encabezado = await obtenerEncabezado("encabezadoCierre");
  await enviar(
    "pqr_respondida",
    pqr.id,
    pqr.email,
    `Tu PQR ${radicado} fue respondida`,
    `Hola ${pqr.nombre},\n\n` +
      `Tu caso ${radicado} ya tiene una respuesta.\n\n` +
      (encabezado ? `${encabezado}\n\n` : "") +
      `${respuesta}\n\n` +
      `También puedes verla en cualquier momento desde este enlace:\n${link}\n\n` +
      `${empresa.nombre}`,
    `<p>Hola ${nombre},</p>` +
      `<p>Tu caso <strong>${radicado}</strong> ya tiene una respuesta.</p>` +
      (encabezado ? `<p>${escaparHtml(encabezado).replace(/\n/g, "<br>")}</p>` : "") +
      `<blockquote>${escaparHtml(respuesta).replace(/\n/g, "<br>")}</blockquote>` +
      `<p>También puedes verla en cualquier momento desde este enlace:</p>` +
      `<p><a href="${link}">${link}</a></p>` +
      `<p>${escaparHtml(empresa.nombre)}</p>`
  );
}

// Cuando el funcionario deja un mensaje que NO es la respuesta final (ej. pide una aclaración) —
// distinto del correo de "ya fue respondida", porque el caso sigue abierto y lo que se espera es
// que el ciudadano vuelva a escribir, no que dé por cerrado su caso.
export async function enviarCorreoPqrMensaje(pqr: PqrParaCorreo & { mensaje: string }): Promise<void> {
  const empresa = await obtenerEmpresa();
  const radicado = pqr.numeroRadicado ?? "";
  const link = `https://${empresa.dominioPqrs}/consultar?q=${encodeURIComponent(radicado)}`;
  const nombre = escaparHtml(pqr.nombre);
  const encabezado = await obtenerEncabezado("encabezadoRespuesta");
  await enviar(
    "pqr_mensaje",
    pqr.id,
    pqr.email,
    `Tienes una actualización en tu PQR ${radicado}`,
    `Hola ${pqr.nombre},\n\n` +
      `El acueducto te dejó un mensaje sobre tu caso ${radicado}.\n\n` +
      (encabezado ? `${encabezado}\n\n` : "") +
      `${pqr.mensaje}\n\n` +
      `Puedes verlo y responder desde este enlace:\n${link}\n\n` +
      `${empresa.nombre}`,
    `<p>Hola ${nombre},</p>` +
      `<p>El acueducto te dejó un mensaje sobre tu caso <strong>${radicado}</strong>.</p>` +
      (encabezado ? `<p>${escaparHtml(encabezado).replace(/\n/g, "<br>")}</p>` : "") +
      `<blockquote>${escaparHtml(pqr.mensaje).replace(/\n/g, "<br>")}</blockquote>` +
      `<p>Puedes verlo y responder desde este enlace:</p>` +
      `<p><a href="${link}">${link}</a></p>` +
      `<p>${escaparHtml(empresa.nombre)}</p>`
  );
}

// Aviso interno (a la misma cuenta que envía los correos) cuando el ciudadano responde algo — no
// hay lista de distribución de "personal" configurada, así que este es el único canal disponible
// hoy para que el equipo se entere sin tener que estar revisando el panel a cada rato.
export async function enviarCorreoPqrMensajeCiudadano(pqr: PqrParaCorreo & { mensaje: string }): Promise<void> {
  const empresa = await obtenerEmpresa();
  // Al buzón del remitente (pqrs@…), no al usuario SMTP: con un servicio de envío (Brevo) el usuario
  // es un login técnico y no recibe correo. Ver correoParaAvisosInternos.
  const destino = correoParaAvisosInternos(empresa);
  if (!destino) return;
  const radicado = pqr.numeroRadicado ?? "";
  await enviar(
    "pqr_mensaje_ciudadano",
    pqr.id,
    destino,
    `${pqr.nombre} respondió en la PQR ${radicado}`,
    `${pqr.nombre} (${pqr.email}) dejó un mensaje nuevo en la PQR ${radicado}:\n\n${pqr.mensaje}\n\n` +
      `Revísalo desde el panel de PQRS en Fluvi.`,
    `<p><strong>${escaparHtml(pqr.nombre)}</strong> (${escaparHtml(pqr.email)}) dejó un mensaje nuevo en la PQR <strong>${radicado}</strong>:</p>` +
      `<blockquote>${escaparHtml(pqr.mensaje).replace(/\n/g, "<br>")}</blockquote>` +
      `<p>Revísalo desde el panel de PQRS en Fluvi.</p>`
  );
}
