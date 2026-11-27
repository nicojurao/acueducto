import PDFDocument from "pdfkit";
import type { Response } from "express";
import bwipjs from "bwip-js/node";
import { encabezadoPdf, saltoDePaginaSiHaceFaltaPdf, textoParaPdf, COLOR_PDF } from "./pdfBranding.js";
import { fechaLegibleColombia, horaLegibleColombia } from "./fechaColombia.js";
import { obtenerEmpresa } from "./empresaCache.js";
import { leerBuffer } from "./storage.js";

interface PqrParaConstancia {
  numeroRadicado: string | null;
  nombre: string;
  documento: string | null;
  email: string;
  telefono: string;
  descripcion: string;
  estado: string;
  fotos: string[];
  createdAt: Date;
  suscriptor: { codigo: string; direccion: string | null; barrioCat: { nombre: string } | null } | null;
}

const ESTADO_LABELS: Record<string, string> = {
  radicada: "Radicada",
  en_proceso: "En proceso",
  resuelta: "Resuelta",
  cerrada: "Cerrada",
};

// Medidas compartidas por todos los recuadros (fichas) de la constancia. Compactas a propósito:
// el número de radicado va en la franja de arriba y el QR al lado de los datos, para que la
// descripción (lo que de verdad varía) empiece en la primera hoja.
const ALTO_TITULO = 20;
const PAD_X = 12;
const SEPARACION = 14;
const ALTO_FILA_MIN = 28;

function anchoUtil(doc: PDFKit.PDFDocument) {
  return doc.page.width - doc.page.margins.left - doc.page.margins.right;
}

function bandaTitulo(doc: PDFKit.PDFDocument, x: number, y: number, ancho: number, titulo: string) {
  doc.rect(x, y, ancho, ALTO_TITULO).fill(COLOR_PDF.cianClaro);
  doc
    .fillColor(COLOR_PDF.cian)
    .font("Helvetica-Bold")
    .fontSize(8.5)
    .text(titulo.toUpperCase(), x + PAD_X, y + 6, { characterSpacing: 0.6, width: ancho - PAD_X * 2, lineBreak: false });
}

// Alto de cada fila de una ficha: lo que ocupe su valor más largo (un correo o una dirección larga
// pasa a dos renglones en vez de encimarse con la fila de abajo).
function altosDeFilas(doc: PDFKit.PDFDocument, pares: [string, string][], columnas: number, anchoCelda: number): number[] {
  const altos: number[] = [];
  doc.font("Helvetica-Bold").fontSize(10);
  for (let f = 0; f < Math.ceil(pares.length / columnas); f++) {
    let alto = ALTO_FILA_MIN;
    for (const [, valor] of pares.slice(f * columnas, (f + 1) * columnas)) {
      alto = Math.max(alto, 16 + doc.heightOfString(valor, { width: anchoCelda }) + 6);
    }
    altos.push(alto);
  }
  return altos;
}

function altoFicha(doc: PDFKit.PDFDocument, ancho: number, pares: [string, string][], columnas: number): number {
  const anchoCelda = ancho / columnas - PAD_X * 2;
  return ALTO_TITULO + altosDeFilas(doc, pares, columnas, anchoCelda).reduce((a, b) => a + b, 0);
}

// Ficha formal: etiqueta/valor en grilla, con marco, banda de título y líneas divisorias, para que
// se lea como un formulario oficial y no como una tabla apretada. Devuelve el alto dibujado.
function dibujarFicha(
  doc: PDFKit.PDFDocument,
  x: number,
  y0: number,
  ancho: number,
  titulo: string,
  pares: [string, string][],
  columnas: number
): number {
  const anchoCol = ancho / columnas;
  const anchoCelda = anchoCol - PAD_X * 2;
  const filas = altosDeFilas(doc, pares, columnas, anchoCelda);
  const alto = ALTO_TITULO + filas.reduce((a, b) => a + b, 0);

  doc.lineWidth(1).rect(x, y0, ancho, alto).strokeColor(COLOR_PDF.borde).stroke();
  bandaTitulo(doc, x, y0, ancho, titulo);

  let filaY = y0 + ALTO_TITULO;
  filas.forEach((altoFila, f) => {
    if (f > 0) {
      doc.moveTo(x, filaY).lineTo(x + ancho, filaY).lineWidth(0.5).strokeColor(COLOR_PDF.bordeSuave).stroke();
    }
    for (let c = 0; c < columnas; c++) {
      const par = pares[f * columnas + c];
      if (!par) continue;
      const cx = x + c * anchoCol;
      if (c > 0) {
        doc.moveTo(cx, filaY).lineTo(cx, filaY + altoFila).lineWidth(0.5).strokeColor(COLOR_PDF.bordeSuave).stroke();
      }
      doc
        .fillColor(COLOR_PDF.muted)
        .font("Helvetica")
        .fontSize(7)
        .text(par[0].toUpperCase(), cx + PAD_X, filaY + 6, { characterSpacing: 0.4, width: anchoCelda, lineBreak: false });
      doc
        .fillColor(COLOR_PDF.texto)
        .font("Helvetica-Bold")
        .fontSize(10)
        .text(par[1], cx + PAD_X, filaY + 16, { width: anchoCelda });
    }
    filaY += altoFila;
  });

  doc.fillColor(COLOR_PDF.texto).font("Helvetica");
  return alto;
}

// Ficha a todo el ancho, en el punto donde va el documento (pasa a otra hoja si no cabe).
function fichaFormalPdf(doc: PDFKit.PDFDocument, titulo: string, pares: [string, string][], columnas: number) {
  const ancho = anchoUtil(doc);
  saltoDePaginaSiHaceFaltaPdf(doc, altoFicha(doc, ancho, pares, columnas) + SEPARACION);
  const y0 = doc.y;
  const alto = dibujarFicha(doc, doc.page.margins.left, y0, ancho, titulo, pares, columnas);
  doc.x = doc.page.margins.left;
  doc.y = y0 + alto + SEPARACION;
}

// Datos de quien radica y, a su derecha, el QR de seguimiento: los dos en la primera hoja, justo
// debajo del radicado (que va en la franja de arriba). Antes el QR iba anclado al pie de la última
// hoja y, con una descripción larga, terminaba solo en una hoja casi vacía.
function datosConQr(doc: PDFKit.PDFDocument, pares: [string, string][], qrBuffer: Buffer, dominioPqrs: string) {
  const x = doc.page.margins.left;
  const ancho = anchoUtil(doc);
  const anchoQr = 104;
  const ladoQr = 78;
  const separacion = 12;
  const anchoDatos = ancho - anchoQr - separacion;
  const xQr = x + anchoDatos + separacion;
  const y0 = doc.y;

  const alto = dibujarFicha(doc, x, y0, anchoDatos, "Datos de quien radica", pares, 2);

  // Tarjeta blanca del mismo alto que los datos; el QR (con su margen blanco, sin el cual los
  // lectores fallan más) y «Escanéame» centrados en ella.
  doc.lineWidth(1).rect(xQr, y0, anchoQr, alto).fillAndStroke("#fff", COLOR_PDF.borde);
  const yQr = y0 + (alto - (ladoQr + 14)) / 2;
  doc.image(qrBuffer, xQr + (anchoQr - ladoQr) / 2, yQr, { fit: [ladoQr, ladoQr], align: "center", valign: "center" });
  doc
    .fillColor(COLOR_PDF.cian)
    .font("Helvetica-Bold")
    .fontSize(8)
    .text("Escanéame", xQr, yQr + ladoQr + 4, { width: anchoQr, align: "center", lineBreak: false });

  doc
    .fillColor(COLOR_PDF.muted)
    .font("Helvetica")
    .fontSize(8)
    .text(
      `Consulta el estado de tu caso escaneando el código o en ${dominioPqrs}/consultar, con tu número de radicado o de documento.`,
      x,
      y0 + alto + 5,
      { width: ancho }
    );
  doc.fillColor(COLOR_PDF.texto).font("Helvetica");
  doc.x = x;
  doc.y += SEPARACION;
}

// Mayor cantidad de unidades (palabras o letras) del comienzo cuyo texto cabe; 0 si ni una cabe.
function mayorPrefijoQueCabe(unidades: string[], cabe: (texto: string) => boolean): number {
  let lo = 1;
  let hi = unidades.length;
  let mejor = 0;
  while (lo <= hi) {
    const mitad = (lo + hi) >> 1;
    if (cabe(unidades.slice(0, mitad).join("").trimEnd())) {
      mejor = mitad;
      lo = mitad + 1;
    } else {
      hi = mitad - 1;
    }
  }
  return mejor;
}

// Comienzo del texto que cabe en el alto disponible, cortado entre palabras (o entre letras si una
// sola "palabra" no cabe, p. ej. un enlace larguísimo). Siempre es un prefijo exacto del texto.
function prefijoQueCabe(texto: string, cabe: (texto: string) => boolean): string {
  const palabras = texto.match(/\S+\s*/g) ?? [texto];
  const n = mayorPrefijoQueCabe(palabras, cabe);
  if (n > 0) return palabras.slice(0, n).join("").trimEnd();
  const letras = Array.from(texto);
  return letras.slice(0, Math.max(1, mayorPrefijoQueCabe(letras, cabe))).join("");
}

// Mismo marco y banda de título que las fichas, para un bloque de texto libre. Una descripción
// larga se reparte en varias hojas: cada trozo lleva su propio marco y, desde el segundo, el título
// dice «(continúa)». Antes el marco se dibujaba de un solo alto (se salía de la hoja) y el bloque
// entero saltaba a una hoja nueva aunque en la primera quedara espacio.
function fichaTextoPdf(doc: PDFKit.PDFDocument, titulo: string, texto: string) {
  const x = doc.page.margins.left;
  const ancho = anchoUtil(doc);
  const padY = 10;
  const anchoTexto = ancho - PAD_X * 2;
  const marco = ALTO_TITULO + padY * 2;
  const limite = () => doc.page.height - doc.page.margins.bottom;
  const medir = (t: string) => doc.font("Helvetica").fontSize(10).heightOfString(t, { width: anchoTexto });

  // Si en lo que queda de la hoja no caben al menos 3 renglones, se empieza en la siguiente.
  const minimo = marco + Math.min(medir(texto), doc.font("Helvetica").fontSize(10).currentLineHeight(true) * 3);
  if (doc.y + minimo + SEPARACION > limite()) doc.addPage();

  let resto = texto.trim() || "—";
  let continua = false;
  while (resto) {
    const disponible = limite() - doc.y - marco;
    const parte = medir(resto) <= disponible ? resto : prefijoQueCabe(resto, (t) => medir(t) <= disponible);
    const alto = marco + medir(parte);
    const y0 = doc.y;

    doc.lineWidth(1).rect(x, y0, ancho, alto).strokeColor(COLOR_PDF.borde).stroke();
    bandaTitulo(doc, x, y0, ancho, continua ? `${titulo} (continúa)` : titulo);
    doc
      .fillColor(COLOR_PDF.texto)
      .font("Helvetica")
      .fontSize(10)
      .text(parte, x + PAD_X, y0 + ALTO_TITULO + padY, { width: anchoTexto });

    doc.y = y0 + alto + SEPARACION;
    resto = resto.slice(parte.length).trimStart();
    if (resto) {
      doc.addPage();
      continua = true;
    }
  }
}

// Grilla de 2 columnas con las fotos que el ciudadano adjuntó al radicar. Si una foto ya no existe
// en MinIO o no es una imagen válida, se omite en silencio (mismo criterio que el registro
// fotográfico de aforos.ts) en vez de tumbar la generación de toda la constancia.
function fichaFotosPdf(doc: PDFKit.PDFDocument, titulo: string, buffers: Buffer[]) {
  if (buffers.length === 0) return;
  const x = doc.page.margins.left;
  const ancho = anchoUtil(doc);
  const padY = 10;
  const gap = 12;
  const cols = 2;
  const colAncho = (ancho - PAD_X * 2 - gap * (cols - 1)) / cols;
  const altoImg = 130;
  const filas = Math.ceil(buffers.length / cols);
  const alto = ALTO_TITULO + padY * 2 + filas * altoImg + (filas - 1) * gap;

  saltoDePaginaSiHaceFaltaPdf(doc, alto + SEPARACION);
  const y0 = doc.y;

  doc.lineWidth(1).rect(x, y0, ancho, alto).strokeColor(COLOR_PDF.borde).stroke();
  bandaTitulo(doc, x, y0, ancho, titulo);

  buffers.forEach((buffer, i) => {
    const px = x + PAD_X + (i % cols) * (colAncho + gap);
    const py = y0 + ALTO_TITULO + padY + Math.floor(i / cols) * (altoImg + gap);
    try {
      doc.image(buffer, px, py, { fit: [colAncho, altoImg], align: "center", valign: "center" });
    } catch {
      // Ignora si el buffer no resultó ser una imagen válida.
    }
  });

  doc.fillColor(COLOR_PDF.texto).font("Helvetica");
  doc.y = y0 + alto + SEPARACION;
}

// Encabezado discreto de las hojas 2 en adelante: si una hoja se separa de las demás, se sigue
// sabiendo de qué radicado es.
function encabezadoContinuacion(doc: PDFKit.PDFDocument, radicado: string) {
  const x = doc.page.margins.left;
  const ancho = anchoUtil(doc);
  const y = doc.page.margins.top;
  doc
    .fillColor(COLOR_PDF.muted)
    .font("Helvetica")
    .fontSize(8.5)
    .text(`Constancia de radicación · Radicado ${radicado}`, x, y, { width: ancho, lineBreak: false });
  doc
    .moveTo(x, y + 16)
    .lineTo(x + ancho, y + 16)
    .lineWidth(0.5)
    .strokeColor(COLOR_PDF.bordeSuave)
    .stroke();
  doc.fillColor(COLOR_PDF.texto).font("Helvetica");
  doc.x = x;
  doc.y = y + 30;
}

// «Página X de Y» al pie, solo si hay más de una hoja.
function numerarHojas(doc: PDFKit.PDFDocument) {
  const { start, count } = doc.bufferedPageRange();
  if (count < 2) return;
  for (let i = 0; i < count; i++) {
    doc.switchToPage(start + i);
    // Escribir dentro del margen inferior hace que PDFKit abra una hoja nueva: se anula mientras tanto.
    const margenInferior = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc
      .fillColor(COLOR_PDF.muted)
      .font("Helvetica")
      .fontSize(8)
      .text(`Página ${i + 1} de ${count}`, doc.page.margins.left, doc.page.height - 28, {
        width: anchoUtil(doc),
        align: "right",
        lineBreak: false,
      });
    doc.page.margins.bottom = margenInferior;
  }
}

// Construye la constancia y la devuelve como Buffer — fuente única de verdad, usada tanto para
// servirla por HTTP (generarConstanciaPqrPdf) como para adjuntarla al correo de radicación (ver
// enviarCorreoPqrCreada en lib/correo.ts), así ambas siempre generan exactamente el mismo PDF.
export async function generarConstanciaPqrBuffer(pqr: PqrParaConstancia): Promise<Buffer> {
  const empresa = await obtenerEmpresa();
  const radicado = pqr.numeroRadicado ?? "—";
  const link = `https://${empresa.dominioPqrs}/consultar?q=${encodeURIComponent(pqr.numeroRadicado ?? "")}`;
  const qrBuffer = await bwipjs.toBuffer({ bcid: "qrcode", text: link, scale: 3 });
  const resultadosFotos = await Promise.allSettled(pqr.fotos.map((ruta) => leerBuffer(ruta)));
  const fotoBuffers = resultadosFotos
    .filter((r): r is PromiseFulfilledResult<Buffer> => r.status === "fulfilled")
    .map((r) => r.value);
  // Todo lo que escribió una persona pasa por textoParaPdf (saltos de línea de Windows, emojis…).
  const t = (valor: string) => textoParaPdf(valor);

  // bufferPages: para numerar las hojas al final («Página 2 de 3»), cuando ya se sabe cuántas son.
  const doc = new PDFDocument({ margin: 40, size: "A4", bufferPages: true, info: { Title: pqr.numeroRadicado ?? "Constancia PQRS" } });
  const trozos: Buffer[] = [];
  doc.on("data", (trozo) => trozos.push(trozo));
  const listo = new Promise<Buffer>((resolve) => doc.on("end", () => resolve(Buffer.concat(trozos))));

  encabezadoPdf(doc, "Constancia de radicación", `Peticiones, Quejas, Reclamos y Sugerencias · ${empresa.nombreCorto}`, {
    etiqueta: "Número de radicado",
    valor: radicado,
  });
  // Cualquier hoja nueva (descripción larga, fotos que no caben) arranca con el radicado arriba.
  doc.on("pageAdded", () => encabezadoContinuacion(doc, radicado));

  // Línea de apertura con tono de certificación: es lo que le da el carácter de constancia oficial.
  doc
    .fillColor(COLOR_PDF.muted)
    .font("Helvetica")
    .fontSize(9)
    .text(
      `El ${empresa.nombre} (${empresa.nombreCorto}) certifica la radicación de la siguiente Petición, ` +
        "Queja, Reclamo o Sugerencia, presentada a través de su sistema de PQRS. Conserva el número de radicado para hacer seguimiento.",
      doc.page.margins.left,
      doc.y - 4,
      { width: anchoUtil(doc) }
    );
  doc.y += 10;

  datosConQr(
    doc,
    [
      ["Nombre completo", t(pqr.nombre)],
      ["Documento de identidad", pqr.documento ? t(pqr.documento) : "No suministrado"],
      ["Correo electrónico", t(pqr.email)],
      ["Celular", t(pqr.telefono)],
      ["Fecha y hora de radicación", `${fechaLegibleColombia(pqr.createdAt)}, ${horaLegibleColombia(pqr.createdAt)}`],
      ["Estado actual del caso", ESTADO_LABELS[pqr.estado] ?? pqr.estado],
    ],
    qrBuffer,
    empresa.dominioPqrs
  );

  if (pqr.suscriptor) {
    fichaFormalPdf(
      doc,
      "Predio o servicio relacionado",
      [
        ["NUID", t(pqr.suscriptor.codigo)],
        ["Barrio", pqr.suscriptor.barrioCat ? t(pqr.suscriptor.barrioCat.nombre) : "—"],
        ["Dirección", pqr.suscriptor.direccion ? t(pqr.suscriptor.direccion) : "Sin dirección registrada"],
      ],
      3
    );
  }

  fichaTextoPdf(doc, "Descripción de la petición, queja, reclamo o sugerencia", t(pqr.descripcion));

  fichaFotosPdf(doc, "Fotos adjuntas", fotoBuffers);

  numerarHojas(doc);
  doc.end();
  return listo;
}

// Sirve la constancia por HTTP (descarga pública/interna) — ver generarConstanciaPqrBuffer para
// la generación en sí.
export async function generarConstanciaPqrPdf(res: Response, pqr: PqrParaConstancia): Promise<void> {
  const buffer = await generarConstanciaPqrBuffer(pqr);
  const nombreArchivo = `${pqr.numeroRadicado ?? "constancia-pqr"}.pdf`;
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `inline; filename="${nombreArchivo}"`);
  // Sin esto, Cloudflare (y el navegador) pueden cachear la respuesta solo por terminar la URL en
  // ".pdf" — como el radicado del día se reutiliza numéricamente cada vez que la tabla queda en
  // cero (limpiezas de prueba, o simplemente el consecutivo del día siguiente empezando otra vez
  // en 1), esa caché servía la constancia de UNA PQR vieja para el radicado nuevo con la misma
  // URL. Mismo criterio que /adjuntos/:archivo (también datos personales, nunca cacheables).
  res.setHeader("Cache-Control", "private, no-store, no-cache, must-revalidate");
  res.send(buffer);
}
