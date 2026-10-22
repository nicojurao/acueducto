import { Router, type Response } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { borrarArchivos } from "../../lib/storage.js";
import { obtenerEmpresa } from "../../lib/empresaCache.js";
import { enviarExcel } from "../../lib/excelBranding.js";
import { fechaArchivoColombia } from "../../lib/fechaColombia.js";
import {
  ErrorExportacionSui,
  erroresDeExportacion,
  generarCsvSui,
  horaValida,
  nombreArchivoSui,
  type MuestraParaCsv,
} from "../../lib/calidadAgua/csvSui.js";
import { LIMITES_RES_2115, NIVELES_RIESGO, COLOR_SIN_MUESTRAS, nivelRiesgoIrca, noConformidades } from "../../lib/calidadAgua/res2115.js";
import {
  listarNoConformidades,
  resumirAnio,
  seriesPorPunto,
  type MuestraParaResumen,
} from "../../lib/calidadAgua/resumen.js";
import { excelInforme, pdfInforme, type DatosInforme } from "../../lib/calidadAgua/informes.js";
import {
  registrarCambiosMuestra,
  registrarEliminacionMuestra,
  registrarOrigenMuestra,
} from "../../lib/calidadAgua/auditoria.js";

// Montado en index.ts con requirePermisoVerAvanzado("calidad_agua_ver", "calidad_agua_avanzado"):
// GET con cualquiera de los dos permisos; crear, editar, borrar y generar el archivo del SUI solo
// con el avanzado.
export const calidadAguaRouter = Router();

export const conPunto = { punto: { select: { id: true, nspm: true, nombre: true } } } as const;

// ── Utilidades ──────────────────────────────────────────────────────────────────────────────────

export class ErrorEntrada extends Error {}

// Las fechas de calendario (columna DATE) se guardan a medianoche UTC para que la zona horaria del
// servidor nunca corra el día.
function fechaDia(valor: unknown, campo: string): Date {
  const s = String(valor ?? "").trim();
  const d = new Date(`${s}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) {
    throw new ErrorEntrada(`${campo} no es una fecha válida (use AAAA-MM-DD)`);
  }
  return d;
}

const CAMPOS_NUMERICOS = [
  ["colorAparente", "El color aparente", 0, 100000],
  ["turbiedad", "La turbiedad", 0, 100000],
  ["ph", "El pH", 0, 14],
  ["cloroResidual", "El cloro residual libre", 0, 1000],
  ["alcalinidad", "La alcalinidad", 0, 100000],
  ["conductividad", "La conductividad", 0, 1000000],
  ["durezaTotal", "La dureza total", 0, 100000],
  ["hierroTotal", "El hierro total", 0, 100000],
  ["cloruros", "Los cloruros", 0, 100000],
  ["coliformesTotales", "Los coliformes totales", 0, 100000000],
  ["eColi", "La E. coli", 0, 100000000],
  ["irca", "El IRCA", 0, 100],
] as const;

// undefined = no vino en el body (no se toca); null = vacío; string = número normalizado.
function numeroOpcional(valor: unknown, etiqueta: string, min: number, max: number): string | null | undefined {
  if (valor === undefined) return undefined;
  if (valor === null) return null;
  const s = String(valor).trim().replace(",", ".");
  if (s === "") return null;
  if (!/^-?\d+(\.\d+)?$/.test(s)) throw new ErrorEntrada(`${etiqueta} no es un número válido`);
  const n = Number(s);
  if (n < min || n > max) throw new ErrorEntrada(`${etiqueta} debe estar entre ${min} y ${max}`);
  return s;
}

function textoOpcional(valor: unknown): string | null | undefined {
  if (valor === undefined) return undefined;
  if (valor === null) return null;
  const s = String(valor).trim();
  return s === "" ? null : s;
}

// Arma el `data` de Prisma a partir del body. En creación los campos obligatorios se exigen; en una
// edición solo se procesan los que vinieron.
export async function datosDeMuestra(body: any, creando: boolean) {
  const data: Record<string, unknown> = {};

  if (creando || body.fechaToma !== undefined) data.fechaToma = fechaDia(body.fechaToma, "La fecha de toma");
  if (body.fechaRecepcion !== undefined) {
    data.fechaRecepcion = body.fechaRecepcion === null || body.fechaRecepcion === "" ? null : fechaDia(body.fechaRecepcion, "La fecha de entrega al laboratorio");
  }

  if (body.horaToma !== undefined) {
    const hora = textoOpcional(body.horaToma);
    if (hora !== null && !horaValida(hora as string)) throw new ErrorEntrada("La hora de toma debe ser HH:MM de 24 horas (ej. 08:40)");
    data.horaToma = hora;
  }

  if (creando || body.codigoMuestra !== undefined) {
    const codigo = String(body.codigoMuestra ?? "").trim();
    if (!codigo) throw new ErrorEntrada("El código de la muestra es requerido");
    data.codigoMuestra = codigo;
  }
  const radicado = textoOpcional(body.radicado);
  if (radicado !== undefined) data.radicado = radicado;
  const tomadaPor = textoOpcional(body.tomadaPor);
  if (tomadaPor !== undefined) data.tomadaPor = tomadaPor;
  if (body.codigoLaboratorio !== undefined) {
    const lab = numeroOpcional(body.codigoLaboratorio, "El código del laboratorio", 1, 99999);
    if (lab !== null && !/^\d+$/.test(lab as string)) throw new ErrorEntrada("El código del laboratorio debe ser un número entero");
    data.codigoLaboratorio = lab === null ? null : Number(lab);
  }

  if (creando || body.puntoId !== undefined) {
    const punto = await prisma.puntoMuestreo.findUnique({ where: { id: Number(body.puntoId) } });
    if (!punto) throw new ErrorEntrada("Seleccione un punto de muestreo válido");
    data.puntoId = punto.id;
  }

  for (const [campo, etiqueta, min, max] of CAMPOS_NUMERICOS) {
    const v = numeroOpcional(body[campo], etiqueta, min, max);
    if (v !== undefined) data[campo] = v;
  }
  return data;
}

export function responderErrorEntrada(res: Response, err: unknown): boolean {
  if (err instanceof ErrorEntrada) {
    res.status(400).json({ error: err.message });
    return true;
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
    const objetivo = String((err.meta as any)?.target ?? "");
    res.status(409).json({
      error: objetivo.includes("codigoMuestra")
        ? "Ya existe una muestra con ese código"
        : "Ya existe una muestra con ese radicado para el mismo formato de informe",
    });
    return true;
  }
  return false;
}

const rangoAnio = (anio: number) => ({ gte: new Date(Date.UTC(anio, 0, 1)), lt: new Date(Date.UTC(anio + 1, 0, 1)) });
const rangoMes = (anio: number, mes: number) => ({ gte: new Date(Date.UTC(anio, mes - 1, 1)), lt: new Date(Date.UTC(anio, mes, 1)) });

function anioMesDeParams(req: { params: Record<string, string> }): { anio: number; mes: number } | null {
  const anio = Number(req.params.anio);
  const mes = Number(req.params.mes);
  if (!Number.isInteger(anio) || anio < 2000 || anio > 2100 || !Number.isInteger(mes) || mes < 1 || mes > 12) return null;
  return { anio, mes };
}

type MuestraConPunto = Prisma.MuestraAguaGetPayload<{ include: typeof conPunto }>;

function aResumen(m: MuestraConPunto): MuestraParaResumen {
  return {
    id: m.id,
    codigoMuestra: m.codigoMuestra,
    fechaToma: m.fechaToma,
    horaToma: m.horaToma,
    puntoId: m.puntoId,
    nspm: m.punto.nspm,
    puntoNombre: m.punto.nombre,
    ph: m.ph,
    cloroResidual: m.cloroResidual,
    turbiedad: m.turbiedad,
    coliformesTotales: m.coliformesTotales,
    eColi: m.eColi,
    irca: m.irca,
  };
}

function aCsv(m: MuestraConPunto): MuestraParaCsv {
  return {
    id: m.id,
    fechaToma: m.fechaToma,
    horaToma: m.horaToma,
    fechaRecepcion: m.fechaRecepcion,
    codigoMuestra: m.codigoMuestra,
    nspm: m.punto.nspm,
    codigoLaboratorio: m.codigoLaboratorio,
    colorAparente: m.colorAparente,
    turbiedad: m.turbiedad,
    ph: m.ph,
    cloroResidual: m.cloroResidual,
    durezaTotal: m.durezaTotal,
    hierroTotal: m.hierroTotal,
    cloruros: m.cloruros,
    coliformesTotales: m.coliformesTotales,
    eColi: m.eColi,
    irca: m.irca,
  };
}

const hoyColombia = () => new Date(`${fechaArchivoColombia()}T00:00:00.000Z`);

// ── Puntos de muestreo ──────────────────────────────────────────────────────────────────────────

// Sin `anio`: todo el catálogo. Con `anio`: los puntos de ESE año — los que tienen muestras en él o cuya vigencia
// declarada lo toca (un punto sin ninguna fecha de vigencia solo cuenta si tiene muestras ese año: de otro modo
// aparecería en todos los años, incluso en los anteriores a que existiera).
calidadAguaRouter.get("/puntos", async (req, res) => {
  const anio = req.query.anio ? Number(req.query.anio) : undefined;
  let where: Prisma.PuntoMuestreoWhereInput | undefined;
  if (anio && Number.isInteger(anio)) {
    const { gte: inicio } = rangoAnio(anio);
    const fin = new Date(Date.UTC(anio, 11, 31));
    where = {
      OR: [
        { muestras: { some: { fechaToma: rangoAnio(anio) } } },
        {
          AND: [
            { OR: [{ vigenteDesde: { not: null } }, { vigenteHasta: { not: null } }] },
            { OR: [{ vigenteDesde: null }, { vigenteDesde: { lte: fin } }] },
            { OR: [{ vigenteHasta: null }, { vigenteHasta: { gte: inicio } }] },
          ],
        },
      ],
    };
  }
  const puntos = await prisma.puntoMuestreo.findMany({
    where,
    orderBy: { nspm: "asc" },
    include: { _count: { select: { muestras: true } } },
  });
  res.json(puntos);
});

function datosDePunto(body: any, creando: boolean) {
  const data: Record<string, unknown> = {};
  if (creando || body.nspm !== undefined) {
    const nspm = Number(body.nspm);
    if (!Number.isInteger(nspm) || nspm <= 0) throw new ErrorEntrada("El NSPM debe ser un número entero positivo");
    data.nspm = nspm;
  }
  if (creando || body.nombre !== undefined) {
    const nombre = String(body.nombre ?? "").trim();
    if (!nombre) throw new ErrorEntrada("El nombre del punto es requerido");
    data.nombre = nombre;
  }
  if (body.codigoPuntoIns !== undefined) {
    if (body.codigoPuntoIns === null || body.codigoPuntoIns === "") data.codigoPuntoIns = null;
    else {
      const codigo = Number(body.codigoPuntoIns);
      if (!Number.isInteger(codigo) || codigo <= 0) throw new ErrorEntrada("El código del punto en el INS debe ser un número entero positivo");
      data.codigoPuntoIns = codigo;
    }
  }
  for (const [campo, etiqueta] of [
    ["vigenteDesde", "La vigencia desde"],
    ["vigenteHasta", "La vigencia hasta"],
  ] as const) {
    if (body[campo] === undefined) continue;
    data[campo] = body[campo] === null || body[campo] === "" ? null : fechaDia(body[campo], etiqueta);
  }
  if (body.activo !== undefined) data.activo = Boolean(body.activo);
  return data;
}

function validarVigencia(desde: unknown, hasta: unknown) {
  if (desde instanceof Date && hasta instanceof Date && hasta < desde) {
    throw new ErrorEntrada("La vigencia termina antes de empezar: revise las fechas");
  }
}

function errorPunto(res: Response, err: unknown): boolean {
  if (err instanceof ErrorEntrada) {
    res.status(400).json({ error: err.message });
    return true;
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
    res.status(409).json({ error: "Ya existe un punto de muestreo con ese NSPM" });
    return true;
  }
  return false;
}

calidadAguaRouter.post("/puntos", async (req, res) => {
  try {
    const data = datosDePunto(req.body, true);
    validarVigencia(data.vigenteDesde, data.vigenteHasta);
    const punto = await prisma.puntoMuestreo.create({ data: data as any });
    res.status(201).json(punto);
  } catch (err) {
    if (!errorPunto(res, err)) throw err;
  }
});

calidadAguaRouter.put("/puntos/:id", async (req, res) => {
  const id = Number(req.params.id);
  const existente = await prisma.puntoMuestreo.findUnique({ where: { id } });
  if (!existente) return res.status(404).json({ error: "Punto no encontrado" });
  try {
    const data = datosDePunto(req.body, false);
    validarVigencia(
      data.vigenteDesde !== undefined ? data.vigenteDesde : existente.vigenteDesde,
      data.vigenteHasta !== undefined ? data.vigenteHasta : existente.vigenteHasta
    );
    const punto = await prisma.puntoMuestreo.update({ where: { id }, data: data as any });
    res.json(punto);
  } catch (err) {
    if (!errorPunto(res, err)) throw err;
  }
});

// Un punto con muestras no se borra (se desactiva): las muestras históricas deben seguir mostrando su punto.
calidadAguaRouter.delete("/puntos/:id", async (req, res) => {
  const id = Number(req.params.id);
  const punto = await prisma.puntoMuestreo.findUnique({ where: { id }, include: { _count: { select: { muestras: true } } } });
  if (!punto) return res.status(404).json({ error: "Punto no encontrado" });
  if (punto._count.muestras > 0) {
    return res.status(409).json({ error: "Este punto ya tiene muestras: no se puede eliminar, desactívelo para que no aparezca al registrar muestras nuevas" });
  }
  await prisma.puntoMuestreo.delete({ where: { id } });
  res.status(204).end();
});

// ── Configuración del archivo SUI ───────────────────────────────────────────────────────────────

async function leerConfig() {
  return prisma.configCalidadAgua.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} });
}

calidadAguaRouter.get("/config", async (_req, res) => {
  res.json(await leerConfig());
});

calidadAguaRouter.put("/config", async (req, res) => {
  const data: Record<string, number> = {};
  const campos = ["codigoLaboratorio", "tipoMuestra", "clasificacionMuestra", "tecnicaColiformes", "tecnicaEcoli"] as const;
  for (const campo of campos) {
    if (req.body[campo] === undefined) continue;
    const n = Number(req.body[campo]);
    if (!Number.isInteger(n) || n < 0 || n > 999) return res.status(400).json({ error: `${campo} debe ser un número entero entre 0 y 999` });
    data[campo] = n;
  }
  res.json(await prisma.configCalidadAgua.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data }));
});

// ── Muestras ────────────────────────────────────────────────────────────────────────────────────

export function decorarMuestra<T extends MuestraConPunto>(m: T) {
  return {
    ...m,
    nivelRiesgo: m.irca === null ? null : nivelRiesgoIrca(m.irca),
    noConformidades: noConformidades(m),
  };
}

calidadAguaRouter.get("/muestras", async (req, res) => {
  const anio = req.query.anio ? Number(req.query.anio) : undefined;
  const mes = req.query.mes ? Number(req.query.mes) : undefined;
  const puntoId = req.query.puntoId ? Number(req.query.puntoId) : undefined;
  const estado = req.query.estado ? String(req.query.estado) : undefined;
  const q = req.query.q ? String(req.query.q).trim() : "";
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 30));

  const where: Prisma.MuestraAguaWhereInput = {
    estado,
    puntoId,
    fechaToma: anio ? (mes ? rangoMes(anio, mes) : rangoAnio(anio)) : undefined,
    OR: q
      ? [
          { codigoMuestra: { contains: q, mode: "insensitive" } },
          { radicado: { contains: q, mode: "insensitive" } },
        ]
      : undefined,
  };

  const [items, total] = await Promise.all([
    prisma.muestraAgua.findMany({
      where,
      include: conPunto,
      orderBy: [{ fechaToma: "desc" }, { horaToma: "desc" }, { id: "desc" }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.muestraAgua.count({ where }),
  ]);
  res.json({ data: items.map(decorarMuestra), total, page, limit });
});

calidadAguaRouter.get("/muestras/:id", async (req, res) => {
  const muestra = await prisma.muestraAgua.findUnique({
    where: { id: Number(req.params.id) },
    include: { ...conPunto, archivos: { orderBy: { createdAt: "asc" } } },
  });
  if (!muestra) return res.status(404).json({ error: "Muestra no encontrada" });
  res.json(decorarMuestra(muestra));
});

// Una muestra digitada a mano (el origen queda registrado como "manual"). Las que salen de PDFs entran
// por el flujo de carga con revisión.
calidadAguaRouter.post("/muestras", async (req, res) => {
  try {
    const data = await datosDeMuestra(req.body, true);
    const usuarioId = req.usuario!.id;
    const muestra = await prisma.muestraAgua.create({
      data: {
        ...(data as any),
        origenDatos: "manual",
        estado: "confirmada",
        creadoPorId: usuarioId,
        confirmadoPorId: usuarioId,
        confirmadoEn: new Date(),
      },
      include: conPunto,
    });
    await registrarOrigenMuestra(muestra.id, "manual", usuarioId);
    res.status(201).json(decorarMuestra(muestra));
  } catch (err) {
    if (!responderErrorEntrada(res, err)) throw err;
  }
});

calidadAguaRouter.put("/muestras/:id", async (req, res) => {
  const id = Number(req.params.id);
  const antes = await prisma.muestraAgua.findUnique({ where: { id }, include: conPunto });
  if (!antes) return res.status(404).json({ error: "Muestra no encontrada" });
  try {
    const data = await datosDeMuestra(req.body, false);
    const despues = await prisma.muestraAgua.update({ where: { id }, data: data as any, include: conPunto });
    await registrarCambiosMuestra(id, antes, despues, req.usuario!.id);
    res.json(decorarMuestra(despues));
  } catch (err) {
    if (!responderErrorEntrada(res, err)) throw err;
  }
});

calidadAguaRouter.delete("/muestras/:id", async (req, res) => {
  const id = Number(req.params.id);
  const muestra = await prisma.muestraAgua.findUnique({ where: { id }, include: { archivos: true } });
  if (!muestra) return res.status(404).json({ error: "Muestra no encontrada" });
  await prisma.muestraAgua.delete({ where: { id } });
  await registrarEliminacionMuestra(id, muestra.codigoMuestra, req.usuario!.id);
  // Los PDF originales se borran de MinIO solo después de que la BD quedó bien (sin huérfanos).
  await borrarArchivos(muestra.archivos.map((a) => a.archivoUrl));
  res.status(204).end();
});

// ── Dashboard ───────────────────────────────────────────────────────────────────────────────────

// Muestras confirmadas del año (y punto) — la base de todo lo que se calcula: las que están en
// borrador todavía no son datos oficiales.
async function muestrasConfirmadas(anio: number, puntoId?: number) {
  return prisma.muestraAgua.findMany({
    where: { estado: "confirmada", puntoId, fechaToma: rangoAnio(anio) },
    include: conPunto,
    orderBy: [{ fechaToma: "asc" }, { horaToma: "asc" }, { id: "asc" }],
  });
}

calidadAguaRouter.get("/dashboard", async (req, res) => {
  const hoy = hoyColombia();
  const anio = Number(req.query.anio) || hoy.getUTCFullYear();
  const mes = req.query.mes ? Number(req.query.mes) : undefined;
  const puntoId = req.query.puntoId ? Number(req.query.puntoId) : undefined;

  const muestras = await muestrasConfirmadas(anio, puntoId);
  const resumen = resumirAnio(muestras.map(aResumen), anio, hoy);

  // El filtro de mes acota las tablas y las series; las tarjetas y la gráfica mensual siempre son del año.
  const enMes = mes ? muestras.filter((m) => m.fechaToma.getUTCMonth() + 1 === mes) : muestras;
  const paraTablas = enMes.map(aResumen);

  const [exportaciones, rango, borradores, puntos] = await Promise.all([
    prisma.exportacionSui.findMany({ where: { anio }, orderBy: { generadaEn: "desc" } }),
    prisma.muestraAgua.aggregate({ where: { estado: "confirmada" }, _min: { fechaToma: true }, _max: { fechaToma: true } }),
    prisma.muestraAgua.count({ where: { estado: "borrador" } }),
    // Solo los puntos con muestras confirmadas en ESE año (en 2024 no se ofrecen los puntos de 2026 ni al revés);
    // ignora el filtro de punto para que se pueda cambiar de punto sin recargar la lista.
    prisma.puntoMuestreo.findMany({
      where: { muestras: { some: { estado: "confirmada", fechaToma: rangoAnio(anio) } } },
      orderBy: { nspm: "asc" },
      select: { id: true, nspm: true, nombre: true, activo: true, vigenteDesde: true, vigenteHasta: true },
    }),
  ]);

  const ultimaPorMes = new Map<number, Date>();
  for (const e of exportaciones) if (!ultimaPorMes.has(e.mes)) ultimaPorMes.set(e.mes, e.generadaEn);
  const mesesConCsv = new Set(ultimaPorMes.keys());

  const anioMin = rango._min.fechaToma?.getUTCFullYear() ?? hoy.getUTCFullYear();
  const anioMax = Math.max(rango._max.fechaToma?.getUTCFullYear() ?? hoy.getUTCFullYear(), hoy.getUTCFullYear());
  const anios: number[] = [];
  for (let a = anioMax; a >= Math.min(anioMin, anio); a--) anios.push(a);

  res.json({
    anio,
    mes: mes ?? null,
    puntoId: puntoId ?? null,
    aniosDisponibles: anios,
    // para que la primera carga muestre el último año con datos si el año en curso aún no tiene muestras
    ultimoAnioConDatos: rango._max.fechaToma?.getUTCFullYear() ?? null,
    puntos,
    niveles: NIVELES_RIESGO,
    colorSinMuestras: COLOR_SIN_MUESTRAS,
    limites: { ph: LIMITES_RES_2115.ph, cloroResidual: LIMITES_RES_2115.cloroResidual },
    tarjetas: resumen.tarjetas,
    meses: resumen.meses.map((m) => ({
      ...m,
      // un mes con muestras pero sin archivo del SUI generado es un pendiente
      csvGenerado: ultimaPorMes.get(m.mes) ?? null,
      pendienteCsv: m.muestras > 0 && !mesesConCsv.has(m.mes),
    })),
    mesesEnRiesgo: resumen.meses.filter((m) => m.ircaMensual !== null && m.estado !== "sin_riesgo"),
    mesesSinMuestras: resumen.meses.filter((m) => m.estado === "sin_muestras").map((m) => m.mes),
    mesesSinCsv: resumen.meses.filter((m) => m.muestras > 0 && !mesesConCsv.has(m.mes)).map((m) => m.mes),
    borradoresPendientes: borradores,
    noConformidades: listarNoConformidades(paraTablas),
    seriesPh: seriesPorPunto(paraTablas, "ph"),
    seriesCloro: seriesPorPunto(paraTablas, "cloroResidual"),
  });
});

// ── Informes (PDF / Excel) ──────────────────────────────────────────────────────────────────────

async function datosInforme(anio: number, mes: number | undefined, puntoId: number | undefined): Promise<DatosInforme> {
  const hoy = hoyColombia();
  const todas = await muestrasConfirmadas(anio, puntoId);
  const resumen = resumirAnio(todas.map(aResumen), anio, hoy);
  const delPeriodo = mes ? todas.filter((m) => m.fechaToma.getUTCMonth() + 1 === mes) : todas;
  const punto = puntoId ? await prisma.puntoMuestreo.findUnique({ where: { id: puntoId } }) : null;
  const empresa = await obtenerEmpresa();
  const dec = (v: unknown) => (v === null || v === undefined ? null : String(v));
  return {
    tipo: mes ? "mensual" : "anual",
    anio,
    mes,
    entidad: empresa.nombre || "Acueducto",
    puntoFiltro: punto ? `${punto.nspm} — ${punto.nombre}` : undefined,
    resumen,
    muestras: delPeriodo.map((m) => ({
      fechaToma: m.fechaToma,
      horaToma: m.horaToma,
      puntoNspm: m.punto.nspm,
      codigoMuestra: m.codigoMuestra,
      ph: dec(m.ph),
      cloroResidual: dec(m.cloroResidual),
      turbiedad: dec(m.turbiedad),
      coliformesTotales: dec(m.coliformesTotales),
      eColi: dec(m.eColi),
      irca: dec(m.irca),
    })),
    noConformidades: listarNoConformidades(delPeriodo.map(aResumen)),
  };
}

async function responderInforme(
  res: Response,
  formato: unknown,
  anio: number,
  mes: number | undefined,
  puntoId: number | undefined
) {
  const datos = await datosInforme(anio, mes, puntoId);
  const base = `calidad-agua-${anio}${mes ? `-${String(mes).padStart(2, "0")}` : ""}`;
  if (formato === "excel") {
    return enviarExcel(res, await excelInforme(datos), `${base}.xlsx`);
  }
  const pdf = await pdfInforme(datos);
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${base}.pdf"`);
  res.send(pdf);
}

calidadAguaRouter.get("/informe/anual", async (req, res) => {
  const anio = Number(req.query.anio) || hoyColombia().getUTCFullYear();
  const puntoId = req.query.puntoId ? Number(req.query.puntoId) : undefined;
  await responderInforme(res, req.query.formato, anio, undefined, puntoId);
});

calidadAguaRouter.get("/informe/mensual", async (req, res) => {
  const anio = Number(req.query.anio) || hoyColombia().getUTCFullYear();
  const mes = Number(req.query.mes);
  if (!Number.isInteger(mes) || mes < 1 || mes > 12) return res.status(400).json({ error: "Indique el mes (1 a 12)" });
  const puntoId = req.query.puntoId ? Number(req.query.puntoId) : undefined;
  await responderInforme(res, req.query.formato, anio, mes, puntoId);
});

// ── Archivo del SUI ─────────────────────────────────────────────────────────────────────────────

async function muestrasDelMesParaSui(anio: number, mes: number) {
  return prisma.muestraAgua.findMany({
    where: { estado: "confirmada", fechaToma: rangoMes(anio, mes) },
    include: conPunto,
    orderBy: [{ fechaToma: "asc" }, { horaToma: "asc" }, { id: "asc" }],
  });
}

// Estado del mes antes de generar: qué falta, qué está fuera de norma y qué se generó antes.
calidadAguaRouter.get("/sui/:anio/:mes/validacion", async (req, res) => {
  const p = anioMesDeParams(req);
  if (!p) return res.status(400).json({ error: "Año o mes inválido" });
  const [muestras, borradores, exportaciones] = await Promise.all([
    muestrasDelMesParaSui(p.anio, p.mes),
    prisma.muestraAgua.count({ where: { estado: "borrador", fechaToma: rangoMes(p.anio, p.mes) } }),
    prisma.exportacionSui.findMany({
      where: { anio: p.anio, mes: p.mes },
      orderBy: { generadaEn: "desc" },
      take: 10,
      include: { generadaPor: { select: { nombre: true } } },
    }),
  ]);
  const errores = erroresDeExportacion(muestras.map(aCsv));
  res.json({
    anio: p.anio,
    mes: p.mes,
    nombreArchivo: nombreArchivoSui(p.anio, p.mes),
    muestras: muestras.map((m) => ({
      id: m.id,
      codigoMuestra: m.codigoMuestra,
      fechaToma: m.fechaToma,
      horaToma: m.horaToma,
      nspm: m.punto.nspm,
    })),
    errores,
    advertencias: listarNoConformidades(muestras.map(aResumen)),
    borradoresDelMes: borradores,
    listo: muestras.length > 0 && errores.length === 0,
    exportaciones: exportaciones.map((e) => ({ id: e.id, filas: e.filas, generadaEn: e.generadaEn, generadaPor: e.generadaPor?.nombre ?? null })),
  });
});

// Genera y descarga el CSV. Es un POST porque deja constancia (ExportacionSui) de quién lo generó y cuándo.
calidadAguaRouter.post("/sui/:anio/:mes/generar", async (req, res) => {
  const p = anioMesDeParams(req);
  if (!p) return res.status(400).json({ error: "Año o mes inválido" });

  const muestras = await muestrasDelMesParaSui(p.anio, p.mes);
  if (muestras.length === 0) return res.status(400).json({ error: "No hay muestras confirmadas en ese mes" });

  const config = await leerConfig();
  let csv: Buffer;
  try {
    csv = generarCsvSui(muestras.map(aCsv), config);
  } catch (err) {
    if (err instanceof ErrorExportacionSui) {
      return res.status(400).json({ error: "Hay datos incompletos: corríjalos antes de generar el archivo", errores: err.errores });
    }
    throw err;
  }

  const nombreArchivo = nombreArchivoSui(p.anio, p.mes);
  await prisma.exportacionSui.create({
    data: { anio: p.anio, mes: p.mes, nombreArchivo, filas: muestras.length, generadaPorId: req.usuario!.id },
  });

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${nombreArchivo}"`);
  res.setHeader("Content-Length", String(csv.length));
  res.send(csv);
});
