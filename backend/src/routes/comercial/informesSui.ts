import { Router, type Response } from "express";
import ExcelJS from "exceljs";
import { prisma } from "../../lib/prisma.js";
import { obtenerEmpresa } from "../../lib/empresaCache.js";
import { fechaArchivoColombia } from "../../lib/fechaColombia.js";
import { agregarHojaInforme, enviarExcel } from "../../lib/excelBranding.js";
import { TIPOS_INTERRUPCION } from "../../lib/interrupciones.js";
import {
  DONDE_SUSCRIPTOR_ABASTECIDO,
  ErrorInformeSui,
  NOMBRES_MES,
  calcularContinuidad,
  clasificarAbastecidos,
  mesTerminado,
  rangoDelMes,
  validarAnioMes,
} from "../../lib/informesSui.js";

// Informes que se reportan al SUI, calculados con los datos de Fluvi. Montado en index.ts bajo
// /api/informes-sui con el permiso informes_sui (solo lectura). Por ahora: el 51, continuidad en la oferta
// del servicio de acueducto.
export const informesSuiRouter = Router();

function responderError(res: Response, err: unknown): boolean {
  if (err instanceof ErrorInformeSui) {
    res.status(400).json({ error: err.message });
    return true;
  }
  return false;
}

const nombreTipo = (codigo: number) => TIPOS_INTERRUPCION.find((t) => t.codigo === codigo)?.nombre ?? `Tipo ${codigo}`;

// Todo lo que necesita el informe 51 de un mes. Los suscriptores se cuentan con el estado de HOY (Fluvi no
// guarda cuántos había en cada mes); las horas salen de las suspensiones del servicio registradas en ese mes.
async function datosContinuidad(anio: number, mes: number) {
  const { desde, hasta } = rangoDelMes(anio, mes);
  const [suspensiones, grupos, estratos] = await Promise.all([
    prisma.interrupcionServicio.findMany({
      where: { fecha: { gte: desde, lte: hasta } },
      include: { barrios: { include: { barrio: { select: { nombre: true } } }, orderBy: { barrio: { nombre: "asc" } } } },
      orderBy: [{ fecha: "asc" }, { id: "asc" }],
    }),
    prisma.suscriptor.groupBy({ by: ["estratoId"], where: DONDE_SUSCRIPTOR_ABASTECIDO, _count: { _all: true } }),
    prisma.estrato.findMany({ orderBy: { id: "asc" } }),
  ]);

  const cantidadPorEstrato = new Map(grupos.map((g) => [g.estratoId, g._count._all]));
  const abastecidos = clasificarAbastecidos([
    // Todo el catálogo (también los estratos sin suscriptores, en 0) para que se vea cómo se clasificó cada uno.
    ...estratos.map((e) => ({ codigo: e.codigo, etiqueta: e.etiqueta, cantidad: cantidadPorEstrato.get(e.id) ?? 0 })),
    { codigo: null, etiqueta: null, cantidad: cantidadPorEstrato.get(null) ?? 0 },
  ]);

  const horas = calcularContinuidad(
    anio,
    mes,
    suspensiones.reduce((suma, s) => suma + Number(s.horas), 0)
  );

  return {
    anio,
    mes,
    nombreMes: NOMBRES_MES[mes - 1],
    mesTerminado: mesTerminado(anio, mes),
    ...horas,
    suspensiones: suspensiones.map((s) => ({
      id: s.id,
      fecha: s.fecha.toISOString().slice(0, 10),
      tipo: s.tipo,
      tipoNombre: nombreTipo(s.tipo),
      horas: Number(s.horas),
      afectados: s.afectados,
      barrios: s.barrios.map((b) => b.barrio.nombre),
    })),
    abastecidos,
  };
}

informesSuiRouter.get("/continuidad", async (req, res) => {
  try {
    const { anio, mes } = validarAnioMes(req.query.anio, req.query.mes);
    res.json(await datosContinuidad(anio, mes));
  } catch (err) {
    if (!responderError(res, err)) throw err;
  }
});

// Mismo informe en Excel: una hoja con lo que pide el SUI y otras dos con cómo se calculó, para poder revisarlo.
informesSuiRouter.get("/continuidad/excel", async (req, res) => {
  try {
    const { anio, mes } = validarAnioMes(req.query.anio, req.query.mes);
    const [d, empresa] = await Promise.all([datosContinuidad(anio, mes), obtenerEmpresa()]);
    const subtitulo = `${empresa.nombre ? `${empresa.nombre} · ` : ""}${d.nombreMes} de ${anio} · generado el ${fechaArchivoColombia()}`;

    const wb = new ExcelJS.Workbook();
    agregarHojaInforme(
      wb,
      "51 Continuidad",
      "51. Continuidad en la Oferta del Servicio de Acueducto",
      subtitulo,
      [
        { titulo: "Año", clave: "anio", ancho: 8 },
        { titulo: "Mes", clave: "mes", ancho: 8 },
        { titulo: "Número de suscriptores Residenciales abastecidos", clave: "residenciales", ancho: 28 },
        { titulo: "Número de suscriptores No Residenciales abastecidos", clave: "noResidenciales", ancho: 30 },
        { titulo: "Número de horas al mes que se abasteció al sector", clave: "horas", ancho: 30 },
      ],
      [{ anio, mes, residenciales: d.abastecidos.residenciales, noResidenciales: d.abastecidos.noResidenciales, horas: d.horasAbastecidas }]
    );
    agregarHojaInforme(
      wb,
      "Suscriptores por estrato",
      "Suscriptores abastecidos por estrato",
      `${subtitulo} · predio activo, con acueducto y sin el servicio dado de baja, con el estado de hoy`,
      [
        { titulo: "Estrato", clave: "codigo", ancho: 10 },
        { titulo: "Descripción", clave: "etiqueta", ancho: 22 },
        { titulo: "Se cuenta como", clave: "uso", ancho: 18 },
        { titulo: "Suscriptores abastecidos", clave: "cantidad", ancho: 24 },
      ],
      [
        ...d.abastecidos.porEstrato.map((f) => ({
          codigo: f.codigo,
          etiqueta: f.etiqueta,
          uso: f.uso === "residencial" ? "Residencial" : "No residencial",
          cantidad: f.cantidad,
        })),
        ...(d.abastecidos.sinEstrato > 0
          ? [{ codigo: "—", etiqueta: "Sin estrato", uso: "No se cuenta", cantidad: d.abastecidos.sinEstrato }]
          : []),
      ]
    );
    agregarHojaInforme(
      wb,
      "Suspensiones del mes",
      "Suspensiones del servicio del mes",
      `${subtitulo} · horas del mes ${d.horasMes} − horas de suspensión ${d.horasSuspension} = ${d.horasAbastecidas}`,
      [
        { titulo: "Fecha", clave: "fecha", ancho: 14 },
        { titulo: "Tipo", clave: "tipo", ancho: 44 },
        { titulo: "Horas", clave: "horas", ancho: 10 },
        { titulo: "Suscriptores afectados", clave: "afectados", ancho: 22 },
        { titulo: "Barrios", clave: "barrios", ancho: 60 },
      ],
      d.suspensiones.map((s) => ({
        fecha: s.fecha,
        tipo: s.tipoNombre,
        horas: s.horas,
        afectados: s.afectados,
        barrios: s.barrios.join(", "),
      }))
    );

    const buffer = Buffer.from(await wb.xlsx.writeBuffer());
    enviarExcel(res, buffer, `informe_sui_51_continuidad_${anio}-${String(mes).padStart(2, "0")}.xlsx`);
  } catch (err) {
    if (!responderError(res, err)) throw err;
  }
});
