import { Router, type Response } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { requirePermiso } from "../../middleware/auth.js";
import { obtenerEmpresa } from "../../lib/empresaCache.js";
import { DONDE_SUSCRIPTOR_ABASTECIDO } from "../../lib/informesSui.js";
import { fechaArchivoColombia } from "../../lib/fechaColombia.js";
import {
  ErrorInterrupcion,
  aniosParaSelector,
  codigoDaneEmpresa,
  fechaDia,
  generarCsvInterrupciones,
  nombreArchivoCsv,
  nushEmpresa,
  resumirPorMes,
  validarDatosInterrupcion,
} from "../../lib/interrupciones.js";

// Suspensiones (cortes de agua) del servicio de acueducto que se reportan al SUI. Montado en index.ts
// bajo /api/interrupciones con interrupciones_ver o interrupciones_avanzado; crear, editar y borrar
// piden el avanzado. El módulo de suspensión de UN suscriptor por mora es otro (routes/comercial/suspensiones.ts).
export const interrupcionesRouter = Router();
const permisoAvanzado = requirePermiso("interrupciones_avanzado");

const incluir = {
  barrios: { include: { barrio: { select: { id: true, nombre: true } } }, orderBy: { barrio: { nombre: "asc" } } },
  creadoPor: { select: { nombre: true } },
} satisfies Prisma.InterrupcionServicioInclude;

type ConRelaciones = Prisma.InterrupcionServicioGetPayload<{ include: typeof incluir }>;

function aRespuesta(i: ConRelaciones) {
  return {
    id: i.id,
    fecha: i.fecha.toISOString().slice(0, 10),
    tipo: i.tipo,
    afectados: i.afectados,
    horas: Number(i.horas),
    observaciones: i.observaciones,
    importada: i.idLegado !== null,
    barrios: i.barrios.map((b) => ({ id: b.barrio.id, nombre: b.barrio.nombre, suscriptores: b.suscriptores })),
    creadoPor: i.creadoPor?.nombre ?? null,
    createdAt: i.createdAt,
  };
}

function responderError(res: Response, err: unknown): boolean {
  if (err instanceof ErrorInterrupcion) {
    res.status(400).json({ error: err.message });
    return true;
  }
  return false;
}

// Rango opcional de fechas (AAAA-MM-DD) para el listado y el archivo.
function rangoDeQuery(query: Record<string, unknown>): { desde?: Date; hasta?: Date; desdeTxt?: string; hastaTxt?: string } {
  const desdeTxt = typeof query.desde === "string" && query.desde ? query.desde : undefined;
  const hastaTxt = typeof query.hasta === "string" && query.hasta ? query.hasta : undefined;
  const desde = desdeTxt ? fechaDia(desdeTxt) : undefined;
  const hasta = hastaTxt ? fechaDia(hastaTxt) : undefined;
  if (desde && hasta && desde > hasta) throw new ErrorInterrupcion("La fecha inicial no puede ser posterior a la final");
  return { desde, hasta, desdeTxt, hastaTxt };
}

function filtroFechas(desde?: Date, hasta?: Date): Prisma.InterrupcionServicioWhereInput {
  if (!desde && !hasta) return {};
  return { fecha: { ...(desde ? { gte: desde } : {}), ...(hasta ? { lte: hasta } : {}) } };
}

// Suscriptores que cuentan como «afectados» por barrio: los del predio activo cuyo servicio no está
// dado de baja. Es una sugerencia — la persona puede corregir el total al registrar la suspensión.
async function suscriptoresPorBarrio(): Promise<Map<number | null, number>> {
  const grupos = await prisma.suscriptor.groupBy({
    by: ["barrioId"],
    where: DONDE_SUSCRIPTOR_ABASTECIDO,
    _count: { _all: true },
  });
  return new Map(grupos.map((g) => [g.barrioId, g._count._all]));
}

// Barrios con cuántos suscriptores tiene cada uno hoy (lo que se sugiere como «afectados»).
interrupcionesRouter.get("/barrios", async (_req, res) => {
  const [barrios, conteo] = await Promise.all([
    prisma.barrio.findMany({ orderBy: { nombre: "asc" }, select: { id: true, nombre: true } }),
    suscriptoresPorBarrio(),
  ]);
  const lista = barrios.map((b) => ({ id: b.id, nombre: b.nombre, suscriptores: conteo.get(b.id) ?? 0 }));
  const sinBarrio = conteo.get(null) ?? 0;
  res.json({ barrios: lista, sinBarrio, total: lista.reduce((a, b) => a + b.suscriptores, 0) + sinBarrio });
});

// Pantalla de inicio: cuántas suspensiones hubo en cada mes del año elegido (por defecto el actual) y
// los años que se pueden elegir. La lista de cada mes se pide aparte, con el rango de fechas del mes.
interrupcionesRouter.get("/resumen", async (req, res) => {
  const anioActual = Number(fechaArchivoColombia().slice(0, 4));
  const pedido = req.query.anio === undefined ? anioActual : Number(req.query.anio);
  if (!Number.isInteger(pedido) || pedido < 2000 || pedido > 2100) return res.status(400).json({ error: "El año no es válido" });

  const [filas, limites] = await Promise.all([
    prisma.interrupcionServicio.findMany({
      where: { fecha: { gte: new Date(Date.UTC(pedido, 0, 1)), lt: new Date(Date.UTC(pedido + 1, 0, 1)) } },
      select: { fecha: true, horas: true },
    }),
    prisma.interrupcionServicio.aggregate({ _min: { fecha: true }, _max: { fecha: true } }),
  ]);
  const meses = resumirPorMes(filas);
  res.json({
    anio: pedido,
    meses,
    total: {
      suspensiones: filas.length,
      horas: Math.round(meses.reduce((a, m) => a + m.horas, 0) * 10) / 10,
    },
    anios: aniosParaSelector(limites._min.fecha, limites._max.fecha, anioActual),
  });
});

interrupcionesRouter.get("/", async (req, res) => {
  try {
    const { desde, hasta } = rangoDeQuery(req.query);
    const tipo = req.query.tipo ? Number(req.query.tipo) : undefined;
    const pagina = Math.max(1, Number(req.query.page) || 1);
    const limite = Math.min(200, Math.max(1, Number(req.query.limit) || 30));
    const where: Prisma.InterrupcionServicioWhereInput = { ...filtroFechas(desde, hasta), ...(tipo ? { tipo } : {}) };

    const [filas, total, suma] = await Promise.all([
      prisma.interrupcionServicio.findMany({
        where,
        include: incluir,
        orderBy: [{ fecha: "desc" }, { id: "desc" }],
        skip: (pagina - 1) * limite,
        take: limite,
      }),
      prisma.interrupcionServicio.count({ where }),
      prisma.interrupcionServicio.aggregate({ where, _sum: { horas: true } }),
    ]);
    res.json({
      data: filas.map(aRespuesta),
      total,
      page: pagina,
      limit: limite,
      resumen: { eventos: total, horas: Number(suma._sum.horas ?? 0) },
    });
  } catch (err) {
    if (!responderError(res, err)) throw err;
  }
});

// Archivo para el SUI (.csv). Sin fechas baja todo el histórico; con fechas, solo ese rango.
interrupcionesRouter.get("/exportar", async (req, res) => {
  try {
    const { desde, hasta, desdeTxt, hastaTxt } = rangoDeQuery(req.query);
    const empresa = await obtenerEmpresa();
    const datos = { codigoDane: codigoDaneEmpresa(empresa), nush: nushEmpresa(empresa.nush) };

    const filas = await prisma.interrupcionServicio.findMany({
      where: filtroFechas(desde, hasta),
      orderBy: [{ fecha: "desc" }, { id: "asc" }],
    });
    if (filas.length === 0) return res.status(404).json({ error: "No hay suspensiones para exportar en ese rango" });

    const csv = Buffer.from(generarCsvInterrupciones(filas, datos), "utf-8");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${nombreArchivoCsv(desdeTxt, hastaTxt, fechaArchivoColombia())}"`);
    res.setHeader("Content-Length", String(csv.length));
    res.send(csv);
  } catch (err) {
    if (!responderError(res, err)) throw err;
  }
});

// Conteo congelado de los barrios elegidos. `previos` = lo ya guardado en la suspensión que se edita:
// esos barrios conservan su conteo de entonces; solo los barrios nuevos toman el conteo de hoy.
async function conteoDeBarrios(barrioIds: number[], previos: Map<number, number> = new Map()): Promise<{ barrioId: number; suscriptores: number }[]> {
  if (barrioIds.length === 0) return [];
  const existentes = await prisma.barrio.findMany({ where: { id: { in: barrioIds } }, select: { id: true } });
  const faltan = barrioIds.filter((id) => !existentes.some((b) => b.id === id));
  if (faltan.length > 0) throw new ErrorInterrupcion(`No existe el barrio ${faltan.join(", ")}`);
  const actuales = await suscriptoresPorBarrio();
  return barrioIds.map((barrioId) => ({ barrioId, suscriptores: previos.get(barrioId) ?? actuales.get(barrioId) ?? 0 }));
}

interrupcionesRouter.post("/", permisoAvanzado, async (req, res) => {
  try {
    const datos = validarDatosInterrupcion(req.body ?? {});
    const barrios = await conteoDeBarrios(datos.barrioIds);
    const afectados = datos.afectados ?? barrios.reduce((a, b) => a + b.suscriptores, 0);
    if (afectados < 1) throw new ErrorInterrupcion("Los barrios elegidos no tienen suscriptores activos: escribe cuántos se afectaron");

    const creada = await prisma.interrupcionServicio.create({
      data: {
        fecha: datos.fecha,
        tipo: datos.tipo,
        afectados,
        horas: datos.horas,
        observaciones: datos.observaciones,
        creadoPorId: req.usuario?.id ?? null,
        barrios: { create: barrios },
      },
      include: incluir,
    });
    res.status(201).json(aRespuesta(creada));
  } catch (err) {
    if (!responderError(res, err)) throw err;
  }
});

interrupcionesRouter.put("/:id", permisoAvanzado, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const actual = await prisma.interrupcionServicio.findUnique({ where: { id }, include: { barrios: true } });
    if (!actual) return res.status(404).json({ error: "Suspensión no encontrada" });

    const datos = validarDatosInterrupcion(req.body ?? {});
    const previos = new Map(actual.barrios.map((b) => [b.barrioId, b.suscriptores]));
    const barrios = await conteoDeBarrios(datos.barrioIds, previos);
    const afectados = datos.afectados ?? barrios.reduce((a, b) => a + b.suscriptores, 0);
    if (afectados < 1) throw new ErrorInterrupcion("Los barrios elegidos no tienen suscriptores activos: escribe cuántos se afectaron");

    const actualizada = await prisma.$transaction(async (tx) => {
      await tx.interrupcionBarrio.deleteMany({ where: { interrupcionId: id } });
      return tx.interrupcionServicio.update({
        where: { id },
        data: {
          fecha: datos.fecha,
          tipo: datos.tipo,
          afectados,
          horas: datos.horas,
          observaciones: datos.observaciones,
          barrios: { create: barrios },
        },
        include: incluir,
      });
    });
    res.json(aRespuesta(actualizada));
  } catch (err) {
    if (!responderError(res, err)) throw err;
  }
});

interrupcionesRouter.delete("/:id", permisoAvanzado, async (req, res) => {
  const id = Number(req.params.id);
  const existe = await prisma.interrupcionServicio.findUnique({ where: { id }, select: { id: true } });
  if (!existe) return res.status(404).json({ error: "Suspensión no encontrada" });
  await prisma.interrupcionServicio.delete({ where: { id } });
  res.status(204).end();
});
