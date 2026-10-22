// Adjunta los PDF originales de laboratorio a las muestras que ya están cargadas (típico: el histórico).
// Uso: npm run adjuntar-pdfs-calidad-agua -- <carpeta con PDF> [--simular]
//
// Cada PDF se lee con el mismo extractor de la pantalla de carga y se asocia a la muestra por formato + radicado
// (o, si no, por fecha de toma + punto). No crea muestras ni cambia sus datos: solo agrega el PDF como archivo del
// resultado. Idempotente: un PDF con el mismo nombre ya adjunto a esa muestra se salta. Con --simular solo informa.
import fs from "node:fs";
import path from "node:path";
import { prisma } from "../src/lib/prisma.js";
import { borrarArchivo, guardarArchivo } from "../src/lib/storage.js";
import { extraerDePdf } from "../src/lib/calidadAgua/extraccion/extraer.js";
import { ocrPdf } from "../src/lib/calidadAgua/extraccion/ocr.js";

function* pdfsEn(dir: string): Generator<string> {
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, "es", { numeric: true }))) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* pdfsEn(p);
    else if (/\.pdf$/i.test(e.name)) yield p;
  }
}

async function main() {
  const args = process.argv.slice(2);
  const simular = args.includes("--simular");
  const carpeta = args.find((a) => !a.startsWith("--"));
  if (!carpeta || !fs.existsSync(carpeta)) {
    console.error("Uso: npm run adjuntar-pdfs-calidad-agua -- <carpeta con PDF> [--simular]");
    process.exit(1);
  }

  const puntos = await prisma.puntoMuestreo.findMany();
  const catalogo = puntos.map((p) => ({ id: p.id, nspm: p.nspm, nombre: p.nombre, codigoPuntoIns: p.codigoPuntoIns, activo: p.activo, vigenteDesde: p.vigenteDesde, vigenteHasta: p.vigenteHasta }));

  let adjuntados = 0;
  let yaEstaban = 0;
  const sinMuestra: string[] = [];
  for (const ruta of pdfsEn(carpeta)) {
    const nombre = path.basename(ruta);
    const buffer = fs.readFileSync(ruta);
    if (buffer.subarray(0, 5).toString("latin1") !== "%PDF-") {
      sinMuestra.push(`${nombre}: no es un PDF`);
      continue;
    }
    const e = await extraerDePdf(buffer, catalogo, { ocr: ocrPdf });
    const radicado = e.campos.radicado.valor;
    const fecha = e.campos.fechaToma.valor;

    let muestras = e.formato && radicado ? await prisma.muestraAgua.findMany({ where: { formatoOrigen: e.formato, radicado } }) : [];
    if (muestras.length === 0 && fecha && e.puntoId) {
      muestras = await prisma.muestraAgua.findMany({ where: { fechaToma: new Date(`${fecha}T00:00:00.000Z`), puntoId: e.puntoId } });
    }
    if (muestras.length !== 1) {
      sinMuestra.push(`${nombre}: ${muestras.length === 0 ? "no hay una muestra cargada que coincida" : "coincide con varias muestras"} (formato ${e.formato ?? "?"}, radicado ${radicado ?? "?"}, fecha ${fecha ?? "?"})`);
      continue;
    }
    const muestra = muestras[0];

    const previo = await prisma.muestraArchivo.findFirst({ where: { muestraId: muestra.id, tipo: "resultado", nombreOriginal: nombre } });
    if (previo) {
      yaEstaban++;
      continue;
    }
    console.log(`${simular ? "[simulación] " : ""}${nombre} → muestra ${muestra.codigoMuestra} (${fecha}, formato ${e.formato})`);
    if (simular) {
      adjuntados++;
      continue;
    }
    // Orden sin huérfanos: primero se sube el archivo; si la base falla, se borra.
    const url = await guardarArchivo("calidad-agua", buffer, nombre, "application/pdf");
    try {
      await prisma.muestraArchivo.create({
        data: { muestraId: muestra.id, tipo: "resultado", formato: e.formato, archivoUrl: url, nombreOriginal: nombre, metodoExtraccion: e.metodo, extraccion: e as any },
      });
      adjuntados++;
    } catch (err) {
      await borrarArchivo(url);
      throw err;
    }
  }
  console.log(`${simular ? "Se adjuntarían" : "Adjuntados"}: ${adjuntados} · ya estaban: ${yaEstaban} · sin asociar: ${sinMuestra.length}`);
  for (const s of sinMuestra) console.log("  sin asociar —", s);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
