import { Router } from "express";
import multer from "multer";
import { prisma } from "../../lib/prisma.js";
import { borrarArchivo, borrarArchivos, guardarArchivo } from "../../lib/storage.js";
import { ErrorSubida, LIMITE_DOCUMENTO_BYTES, filtroDocumento } from "../../lib/uploads.js";
import { logger } from "../../lib/logger.js";
import { extraerDePdf } from "../../lib/calidadAgua/extraccion/extraer.js";
import { ocrPdf } from "../../lib/calidadAgua/extraccion/ocr.js";
import { ErrorPdf, numeroPaginas } from "../../lib/calidadAgua/extraccion/texto.js";
import { CAMPOS_EXTRAIDOS, type ExtraccionPdf } from "../../lib/calidadAgua/extraccion/tipos.js";
import { camposCorregidos, registrarCorreccionesRevision, registrarOrigenMuestra } from "../../lib/calidadAgua/auditoria.js";
import { conPunto, datosDeMuestra, decorarMuestra, responderErrorEntrada } from "./calidadAgua.js";

// Carga de PDF de resultados de laboratorio y revisión. Se monta en index.ts bajo /api/calidad-agua con
// requirePermisoVerAvanzado("calidad_agua_ver", "calidad_agua_avanzado"): todo lo de acá (POST/DELETE) exige
// el permiso avanzado; los GET, cualquiera de los dos.
export const calidadAguaCargasRouter = Router();

const MAX_PAGINAS = 10;
const MAX_ARCHIVOS_POR_CARGA = 20;

// Multer entrega el nombre original como latin1: «Resumen año.pdf» llegaría como «Resumen aÃ±o.pdf».
const nombreReal = (original: string) => Buffer.from(original, "latin1").toString("utf8");

const subirPdfs = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: LIMITE_DOCUMENTO_BYTES, files: MAX_ARCHIVOS_POR_CARGA },
  fileFilter: (_req, file, cb) =>
    file.mimetype === "application/pdf" ? cb(null, true) : cb(new ErrorSubida("Solo se aceptan archivos PDF.")),
});

const subirDocumento = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: LIMITE_DOCUMENTO_BYTES },
  fileFilter: filtroDocumento,
});

export type ResultadoCarga =
  | { nombre: string; estado: "lista"; cargaId: number; formato: string | null; metodo: string; faltantes: string[]; advertencias: string[] }
  | { nombre: string; estado: "duplicada"; mensaje: string; muestraId?: number; cargaId?: number }
  | { nombre: string; estado: "error"; mensaje: string };

async function procesarArchivo(archivo: Express.Multer.File, usuarioId: number): Promise<ResultadoCarga> {
  const nombre = nombreReal(archivo.originalname);
  try {
    // El tipo que declara el navegador no es de fiar: se comprueba la firma real del archivo.
    if (!archivo.buffer.subarray(0, 5).toString("latin1").startsWith("%PDF-")) {
      return { nombre, estado: "error", mensaje: "El archivo no es un PDF válido" };
    }
    const paginas = await numeroPaginas(archivo.buffer);
    if (paginas > MAX_PAGINAS) {
      return { nombre, estado: "error", mensaje: `Tiene ${paginas} páginas: los informes de laboratorio tienen 1 o 2 (máximo ${MAX_PAGINAS})` };
    }

    const puntos = await prisma.puntoMuestreo.findMany({ select: { id: true, nspm: true, nombre: true, codigoPuntoIns: true, activo: true, vigenteDesde: true, vigenteHasta: true } });
    const extraccion = await extraerDePdf(archivo.buffer, puntos, { ocr: ocrPdf });
    const codigo = extraccion.campos.codigoMuestra.valor;
    const radicado = extraccion.campos.radicado.valor;

    // Duplicados: por código de muestra, o por radicado dentro del mismo formato de informe (el radicado del
    // formato A y el «Código Laboratorio» del B son series distintas y pueden coincidir sin ser la misma muestra).
    if (codigo) {
      const yaRegistrada = await prisma.muestraAgua.findFirst({
        where: {
          OR: [
            { codigoMuestra: codigo },
            ...(radicado && extraccion.formato ? [{ formatoOrigen: extraccion.formato, radicado }] : []),
          ],
        },
        select: { id: true, codigoMuestra: true },
      });
      if (yaRegistrada) {
        return { nombre, estado: "duplicada", mensaje: `La muestra ${yaRegistrada.codigoMuestra} ya está registrada`, muestraId: yaRegistrada.id };
      }
      const pendiente = await prisma.cargaPdf.findFirst({ where: { codigoMuestra: codigo }, select: { id: true } });
      if (pendiente) {
        return { nombre, estado: "duplicada", mensaje: `La muestra ${codigo} ya se cargó y está pendiente de revisión`, cargaId: pendiente.id };
      }
    }

    const url = await guardarArchivo("calidad-agua", archivo.buffer, nombre, "application/pdf");
    let carga;
    try {
      carga = await prisma.cargaPdf.create({
        data: {
          archivoUrl: url,
          nombreOriginal: nombre,
          formato: extraccion.formato,
          metodo: extraccion.metodo,
          extraccion: extraccion as any,
          codigoMuestra: codigo,
          radicado,
          subidoPorId: usuarioId,
        },
      });
    } catch (err) {
      await borrarArchivo(url); // sin huérfanos si la BD rechaza el guardado
      throw err;
    }
    const faltantes = CAMPOS_EXTRAIDOS.filter((c) => extraccion.campos[c].valor === null && c !== "tomadaPor").map((c) => c as string);
    if (extraccion.puntoId === null) faltantes.push("punto");
    return { nombre, estado: "lista", cargaId: carga.id, formato: extraccion.formato, metodo: extraccion.metodo, faltantes, advertencias: extraccion.advertencias };
  } catch (err) {
    if (!(err instanceof ErrorPdf)) logger.error({ err, nombre }, "Falló la extracción de un PDF de calidad de agua");
    return { nombre, estado: "error", mensaje: err instanceof ErrorPdf ? err.message : "No se pudo procesar el archivo" };
  }
}

// Sube varios PDF de una vez. Cada uno se procesa por separado: que uno falle o esté duplicado no frena a los demás.
calidadAguaCargasRouter.post("/cargas", subirPdfs.array("archivos", MAX_ARCHIVOS_POR_CARGA), async (req, res) => {
  const archivos = (req.files as Express.Multer.File[] | undefined) ?? [];
  if (archivos.length === 0) return res.status(400).json({ error: "Adjunte al menos un PDF" });
  const resultados: ResultadoCarga[] = [];
  for (const archivo of archivos) resultados.push(await procesarArchivo(archivo, req.usuario!.id));
  res.status(201).json({ resultados });
});

calidadAguaCargasRouter.get("/cargas", async (_req, res) => {
  const cargas = await prisma.cargaPdf.findMany({
    orderBy: { createdAt: "desc" },
    include: { subidoPor: { select: { nombre: true } } },
  });
  res.json(cargas);
});

calidadAguaCargasRouter.get("/cargas/:id", async (req, res) => {
  const carga = await prisma.cargaPdf.findUnique({ where: { id: Number(req.params.id) }, include: { subidoPor: { select: { nombre: true } } } });
  if (!carga) return res.status(404).json({ error: "Carga no encontrada" });
  res.json(carga);
});

// Descartar una carga: se borra la fila y, después, el PDF (sin dejar huérfanos).
calidadAguaCargasRouter.delete("/cargas/:id", async (req, res) => {
  const id = Number(req.params.id);
  const carga = await prisma.cargaPdf.findUnique({ where: { id } });
  if (!carga) return res.status(404).json({ error: "Carga no encontrada" });
  await prisma.cargaPdf.delete({ where: { id } });
  await borrarArchivos([carga.archivoUrl]);
  res.status(204).end();
});

// Confirmar una carga: la persona revisó (y corrigió) los datos y los envía completos. Recién acá se crea la
// muestra. El origen de los datos (texto del PDF, OCR o manual) y lo que se corrigió quedan en la auditoría.
calidadAguaCargasRouter.post("/cargas/:id/confirmar", async (req, res) => {
  const id = Number(req.params.id);
  const carga = await prisma.cargaPdf.findUnique({ where: { id } });
  if (!carga) return res.status(404).json({ error: "Carga no encontrada o ya confirmada" });
  const extraccion = carga.extraccion as unknown as ExtraccionPdf;
  const usuarioId = req.usuario!.id;

  try {
    const data = await datosDeMuestra(req.body, true);
    const origen = extraccion.metodo === "texto_pdf" ? "texto_pdf" : extraccion.metodo === "ocr" ? "ocr" : "manual";

    const muestra = await prisma.$transaction(async (tx) => {
      const creada = await tx.muestraAgua.create({
        data: {
          ...(data as any),
          formatoOrigen: carga.formato,
          origenDatos: origen,
          estado: "confirmada",
          creadoPorId: carga.subidoPorId,
          confirmadoPorId: usuarioId,
          confirmadoEn: new Date(),
          archivos: {
            create: {
              tipo: "resultado",
              formato: carga.formato,
              archivoUrl: carga.archivoUrl,
              nombreOriginal: carga.nombreOriginal,
              metodoExtraccion: extraccion.metodo,
              extraccion: carga.extraccion as any,
              subidoPorId: carga.subidoPorId,
            },
          },
        },
        include: conPunto,
      });
      await tx.cargaPdf.delete({ where: { id: carga.id } });
      return creada;
    });

    await registrarOrigenMuestra(muestra.id, origen, usuarioId);
    if (origen !== "manual") {
      await registrarCorreccionesRevision(muestra.id, camposCorregidos(extraccion.campos, data, extraccion.puntoId, muestra.puntoId), usuarioId);
    }
    res.status(201).json(decorarMuestra(muestra));
  } catch (err) {
    if (!responderErrorEntrada(res, err)) throw err;
  }
});

// ── Archivos adjuntos de una muestra ya registrada (p. ej. el acta de toma, que viene escaneada) ──────────────
calidadAguaCargasRouter.post("/muestras/:id/archivos", subirDocumento.single("archivo"), async (req, res) => {
  const muestraId = Number(req.params.id);
  const muestra = await prisma.muestraAgua.findUnique({ where: { id: muestraId }, select: { id: true } });
  if (!muestra) return res.status(404).json({ error: "Muestra no encontrada" });
  if (!req.file) return res.status(400).json({ error: "Adjunte el archivo" });
  const tipo = req.body.tipo === "resultado" ? "resultado" : "acta";

  const nombre = nombreReal(req.file.originalname);
  const url = await guardarArchivo("calidad-agua", req.file.buffer, nombre, req.file.mimetype);
  try {
    const archivo = await prisma.muestraArchivo.create({
      data: { muestraId, tipo, archivoUrl: url, nombreOriginal: nombre, metodoExtraccion: "manual", subidoPorId: req.usuario!.id },
    });
    res.status(201).json(archivo);
  } catch (err) {
    await borrarArchivo(url);
    throw err;
  }
});

calidadAguaCargasRouter.delete("/muestras/:id/archivos/:archivoId", async (req, res) => {
  const archivo = await prisma.muestraArchivo.findFirst({ where: { id: Number(req.params.archivoId), muestraId: Number(req.params.id) } });
  if (!archivo) return res.status(404).json({ error: "Archivo no encontrado" });
  await prisma.muestraArchivo.delete({ where: { id: archivo.id } });
  await borrarArchivos([archivo.archivoUrl]);
  res.status(204).end();
});

