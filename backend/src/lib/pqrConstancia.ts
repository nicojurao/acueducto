import PDFDocument from "pdfkit";
import type { Response } from "express";
import bwipjs from "bwip-js/node";
import { encabezadoPdf, saltoDePaginaSiHaceFaltaPdf, COLOR_PDF } from "./pdfBranding.js";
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

// Ficha formal (label/valor en grilla de 2 columnas, con líneas divisorias y bastante aire) —
// deliberadamente más espaciosa que tarjetaDatosPdf (el helper compacto de pdfBranding.ts usado
// en reportes internos): esto es un documento que se le entrega a una persona, tiene que leerse
// como un formulario oficial, no como una tabla apretada de datos operativos.
function fichaFormalPdf(doc: PDFKit.PDFDocument, titulo: string, pares: [string, string][]) {
  const x = doc.page.margins.left;
  const ancho = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const anchoCol = ancho / 2;
  const altoTitulo = 24;
  const altoFila = 34;
  const padX = 16;
  const filas = Math.ceil(pares.length / 2);
  const alto = altoTitulo + filas * altoFila;

  saltoDePaginaSiHaceFaltaPdf(doc, alto + 20);
  const y0 = doc.y;

  doc.lineWidth(1).rect(x, y0, ancho, alto).strokeColor(COLOR_PDF.borde).stroke();
  doc.rect(x, y0, ancho, altoTitulo).fill(COLOR_PDF.cianClaro);
  doc
    .fillColor(COLOR_PDF.cian)
    .font("Helvetica-Bold")
    .fontSize(9)
    .text(titulo.toUpperCase(), x + padX, y0 + 7, { characterSpacing: 0.6 });

  for (let f = 0; f < filas; f++) {
    const filaY = y0 + altoTitulo + f * altoFila;
    if (f > 0) {
      doc
        .moveTo(x, filaY)
        .lineTo(x + ancho, filaY)
        .lineWidth(0.5)
        .strokeColor(COLOR_PDF.bordeSuave)
        .stroke();
    }
    const hayColDerecha = pares[f * 2 + 1] !== undefined;
    if (hayColDerecha) {
      doc
        .moveTo(x + anchoCol, filaY)
        .lineTo(x + anchoCol, filaY + altoFila)
        .lineWidth(0.5)
        .strokeColor(COLOR_PDF.bordeSuave)
        .stroke();
    }
    for (let c = 0; c < 2; c++) {
      const par = pares[f * 2 + c];
      if (!par) continue;
      const [etiqueta, valor] = par;
      const px = x + padX + c * anchoCol;
      const anchoCelda = anchoCol - padX * 1.5;
      doc
        .fillColor(COLOR_PDF.muted)
        .font("Helvetica")
        .fontSize(7.5)
        .text(etiqueta.toUpperCase(), px, filaY + 7, { characterSpacing: 0.4, width: anchoCelda });
      doc
        .fillColor(COLOR_PDF.texto)
        .font("Helvetica-Bold")
        .fontSize(11)
        .text(valor, px, filaY + 17, { width: anchoCelda });
    }
  }

  doc.fillColor(COLOR_PDF.texto).font("Helvetica");
  doc.y = y0 + alto + 20;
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

// Mismo tratamiento visual que fichaFormalPdf (marco + banda de título) pero para un bloque de
// texto libre en vez de una grilla de datos — la descripción también se ve como parte del
// documento formal, no como un párrafo suelto flotando en la página.
// Una descripción larga se reparte en varias hojas: cada trozo lleva su propio marco y, desde el
// segundo, el título dice «(continúa)». Antes el marco se dibujaba de un solo alto (se salía de la
// hoja) y el bloque entero saltaba a una hoja nueva aunque en la primera quedara espacio.
function fichaTextoPdf(doc: PDFKit.PDFDocument, titulo: string, texto: string) {
  const x = doc.page.margins.left;
  const ancho = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const altoTitulo = 24;
  const padX = 16;
  const padY = 14;
  const anchoTexto = ancho - padX * 2;
  const marco = altoTitulo + padY * 2;
  const limite = () => doc.page.height - doc.page.margins.bottom;
  const medir = (t: string) => doc.font("Helvetica").fontSize(10.5).heightOfString(t, { width: anchoTexto });

  // Si en lo que queda de la hoja no caben al menos 3 renglones, se empieza en la siguiente.
  const minimo = marco + Math.min(medir(texto), doc.font("Helvetica").fontSize(10.5).currentLineHeight(true) * 3);
  if (doc.y + minimo + 20 > limite()) doc.addPage();

  let resto = texto.trim() || "—";
  let continua = false;
  while (resto) {
    const disponible = limite() - doc.y - marco;
    const parte = medir(resto) <= disponible ? resto : prefijoQueCabe(resto, (t) => medir(t) <= disponible);
    const alto = marco + medir(parte);
    const y0 = doc.y;

    doc.lineWidth(1).rect(x, y0, ancho, alto).strokeColor(COLOR_PDF.borde).stroke();
    doc.rect(x, y0, ancho, altoTitulo).fill(COLOR_PDF.cianClaro);
    doc
      .fillColor(COLOR_PDF.cian)
      .font("Helvetica-Bold")
      .fontSize(9)
      .text((continua ? `${titulo} (continúa)` : titulo).toUpperCase(), x + padX, y0 + 7, { characterSpacing: 0.6 });
    doc
      .fillColor(COLOR_PDF.texto)
      .font("Helvetica")
      .fontSize(10.5)
      .text(parte, x + padX, y0 + altoTitulo + padY, { width: anchoTexto });

    doc.y = y0 + alto + 20;
    resto = resto.slice(parte.length).trimStart();
    if (resto) {
      doc.addPage();
      continua = true;
    }
  }
}

// Grilla de 2 columnas con las fotos que el ciudadano adjuntó al radicar — mismo marco + banda de
// título que las demás fichas, para que se vea como una sección más del documento y no como
// imágenes sueltas pegadas al final. Si una foto ya no existe en MinIO o no es una imagen válida,
// se omite en silencio (mismo criterio que el registro fotográfico de aforos.ts) en vez de tumbar
// la generación de toda la constancia.
function fichaFotosPdf(doc: PDFKit.PDFDocument, titulo: string, buffers: Buffer[]) {
  if (buffers.length === 0) return;
  const x = doc.page.margins.left;
  const ancho = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const altoTitulo = 24;
  const padX = 16;
  const padY = 14;
  const gap = 12;
  const cols = 2;
  const colAncho = (ancho - padX * 2 - gap * (cols - 1)) / cols;
  const altoImg = 130;
  const filas = Math.ceil(buffers.length / cols);
  const alto = altoTitulo + padY * 2 + filas * altoImg + (filas - 1) * gap;

  saltoDePaginaSiHaceFaltaPdf(doc, alto + 20);
  const y0 = doc.y;

  doc.lineWidth(1).rect(x, y0, ancho, alto).strokeColor(COLOR_PDF.borde).stroke();
  doc.rect(x, y0, ancho, altoTitulo).fill(COLOR_PDF.cianClaro);
  doc
    .fillColor(COLOR_PDF.cian)
    .font("Helvetica-Bold")
    .fontSize(9)
    .text(titulo.toUpperCase(), x + padX, y0 + 7, { characterSpacing: 0.6 });

  buffers.forEach((buffer, i) => {
    const col = i % cols;
    const fila = Math.floor(i / cols);
    const px = x + padX + col * (colAncho + gap);
    const py = y0 + altoTitulo + padY + fila * (altoImg + gap);
    try {
      doc.image(buffer, px, py, { fit: [colAncho, altoImg], align: "center", valign: "center" });
    } catch {
      // Ignora si el buffer no resultó ser una imagen válida.
    }
  });

  doc.fillColor(COLOR_PDF.texto).font("Helvetica");
  doc.y = y0 + alto + 20;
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

  // bufferPages: para numerar las hojas al final («Página 2 de 3»), cuando ya se sabe cuántas son.
  const doc = new PDFDocument({ margin: 40, size: "A4", bufferPages: true, info: { Title: pqr.numeroRadicado ?? "Constancia PQRS" } });
  const trozos: Buffer[] = [];
  doc.on("data", (trozo) => trozos.push(trozo));
  const listo = new Promise<Buffer>((resolve) => doc.on("end", () => resolve(Buffer.concat(trozos))));

  encabezadoPdf(doc, "Constancia de radicación", `Peticiones, Quejas, Reclamos y Sugerencias · ${empresa.nombreCorto}`);
  // Cualquier hoja nueva (descripción larga, fotos que no caben) arranca con el radicado arriba.
  doc.on("pageAdded", () => encabezadoContinuacion(doc, radicado));

  const x = doc.page.margins.left;
  const ancho = doc.page.width - doc.page.margins.left - doc.page.margins.right;

  // Línea de apertura con tono de certificación — es lo que le da a esto el carácter de
  // constancia oficial, no solo un ticket con datos sueltos.
  doc
    .fillColor(COLOR_PDF.muted)
    .font("Helvetica")
    .fontSize(9.5)
    .text(
      `El ${empresa.nombre} (${empresa.nombreCorto}) certifica la radicación de la siguiente Petición, ` +
        "Queja, Reclamo o Sugerencia, presentada a través de su sistema de PQRS:",
      x,
      doc.y,
      { width: ancho }
    );
  doc.moveDown(1);
  doc.fillColor(COLOR_PDF.texto);

  radicadoConQr(doc, radicado, qrBuffer, empresa.dominioPqrs);

  fichaFormalPdf(doc, "Datos de quien radica", [
    ["Nombre completo", pqr.nombre],
    ["Documento de identidad", pqr.documento ?? "No suministrado"],
    ["Correo electrónico", pqr.email],
    ["Celular", pqr.telefono],
    ["Fecha de radicación", fechaLegibleColombia(pqr.createdAt)],
    ["Hora de radicación", horaLegibleColombia(pqr.createdAt)],
    ["Estado actual del caso", ESTADO_LABELS[pqr.estado] ?? pqr.estado],
  ]);

  if (pqr.suscriptor) {
    fichaFormalPdf(doc, "Predio o servicio relacionado", [
      ["NUID", pqr.suscriptor.codigo],
      ["Barrio", pqr.suscriptor.barrioCat?.nombre ?? "—"],
      ["Dirección", pqr.suscriptor.direccion ?? "Sin dirección registrada"],
    ]);
  }

  fichaTextoPdf(doc, "Descripción de la petición, queja, reclamo o sugerencia", pqr.descripcion);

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

// Caja grande con el radicado (con borde propio, para que se lea como un sello oficial) y, a su
// derecha, el QR de seguimiento. Van juntos en la primera hoja, antes de todo lo que puede crecer
// (descripción, fotos): antes el QR iba anclado al pie de la última hoja y, con una descripción
// larga, terminaba solo en una hoja casi vacía.
function radicadoConQr(doc: PDFKit.PDFDocument, radicado: string, qrBuffer: Buffer, dominioPqrs: string) {
  const x = doc.page.margins.left;
  const ancho = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const ladoQr = 80;
  const padQr = 8; // margen blanco alrededor del QR: sin él, los lectores fallan más
  const anchoQr = ladoQr + padQr * 2;
  const alto = anchoQr;
  const separacion = 12;
  const anchoCaja = ancho - anchoQr - separacion;
  const xQr = x + anchoCaja + separacion;
  const y0 = doc.y;

  doc.lineWidth(1.5).rect(x, y0, anchoCaja, alto).fillAndStroke(COLOR_PDF.cian, "#00304f");
  doc
    .fillColor("#dbeafe")
    .font("Helvetica")
    .fontSize(9)
    .text("NÚMERO DE RADICADO — CONSÉRVALO PARA HACER SEGUIMIENTO", x, y0 + 24, {
      width: anchoCaja,
      align: "center",
      characterSpacing: 0.4,
    });
  doc.fillColor("#fff").font("Helvetica-Bold").fontSize(27).text(radicado, x, y0 + 41, { width: anchoCaja, align: "center" });

  doc.lineWidth(1).rect(xQr, y0, anchoQr, alto).fillAndStroke("#fff", COLOR_PDF.borde);
  doc.image(qrBuffer, xQr + padQr, y0 + padQr, { fit: [ladoQr, ladoQr], align: "center", valign: "center" });

  const yNota = y0 + alto + 6;
  doc
    .fillColor(COLOR_PDF.muted)
    .font("Helvetica")
    .fontSize(8.5)
    .text(
      `Consulta el estado de tu caso escaneando el código, o en ${dominioPqrs}/consultar con este radicado o tu número de documento.`,
      x,
      yNota,
      { width: anchoCaja }
    );
  const finNota = doc.y;
  doc
    .fillColor(COLOR_PDF.cian)
    .font("Helvetica-Bold")
    .fontSize(8)
    .text("Escanéame", xQr, yNota, { width: anchoQr, align: "center" });

  doc.fillColor(COLOR_PDF.texto).font("Helvetica");
  doc.x = x;
  doc.y = Math.max(finNota, doc.y) + 18;
}

// Encabezado discreto de las hojas 2 en adelante: si una hoja se separa de las demás, se sigue
// sabiendo de qué radicado es.
function encabezadoContinuacion(doc: PDFKit.PDFDocument, radicado: string) {
  const x = doc.page.margins.left;
  const ancho = doc.page.width - doc.page.margins.left - doc.page.margins.right;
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
    const x = doc.page.margins.left;
    const ancho = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    // Escribir dentro del margen inferior hace que PDFKit abra una hoja nueva: se anula mientras tanto.
    const margenInferior = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc
      .fillColor(COLOR_PDF.muted)
      .font("Helvetica")
      .fontSize(8)
      .text(`Página ${i + 1} de ${count}`, x, doc.page.height - 28, { width: ancho, align: "right", lineBreak: false });
    doc.page.margins.bottom = margenInferior;
  }
}
