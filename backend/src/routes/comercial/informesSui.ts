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
  dondeAbastecidoAlCierre,
  dondeAbastecidoAltaDelMes,
  mesSinHistorial,
  mesTerminado,
  mesesDelRango,
  observacionesDelMes,
  rangoDelMes,
  validarAnioMes,
} from "../../lib/informesSui.js";
import { diaDeFecha, fechaLegibleDia } from "../../lib/diaCalendario.js";
import { nombreXmlContinuidad, validarInstancia, xmlContinuidad } from "../../lib/informesSuiXml.js";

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

// Todo lo que necesita el informe 51 de un mes. Los suscriptores son los abastecidos HOY que ya lo eran al
// terminar el mes (por su fecha de alta, ver dondeAbastecidoAlCierre); las horas salen de las suspensiones
// del servicio registradas en ese mes.
async function datosContinuidad(anio: number, mes: number) {
  const { desde, hasta } = rangoDelMes(anio, mes);
  const [suspensiones, grupos, estratos, primeraAlta, sinFechaAlta, altasDelMes] = await Promise.all([
    prisma.interrupcionServicio.findMany({
      where: { fecha: { gte: desde, lte: hasta } },
      include: { barrios: { include: { barrio: { select: { nombre: true } } }, orderBy: { barrio: { nombre: "asc" } } } },
      orderBy: [{ fecha: "asc" }, { id: "asc" }],
    }),
    prisma.suscriptor.groupBy({ by: ["estratoId"], where: dondeAbastecidoAlCierre(anio, mes), _count: { _all: true } }),
    prisma.estrato.findMany({ orderBy: { id: "asc" } }),
    // La primera alta registrada de CUALQUIER suscriptor (también de uno dado de baja después): desde ahí hay historial.
    prisma.suscriptor.aggregate({ _min: { fechaAlta: true } }),
    prisma.suscriptor.count({ where: { ...DONDE_SUSCRIPTOR_ABASTECIDO, fechaAlta: null } }),
    prisma.suscriptor.count({ where: dondeAbastecidoAltaDelMes(anio, mes) }),
  ]);
  const primera = diaDeFecha(primeraAlta._min.fechaAlta);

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
    // De dónde sale la cifra de suscriptores: quién ya existía desde la carga inicial (sin fecha de alta) y desde
    // cuándo hay altas registradas. Antes de esa fecha no hay historial: la cifra es la de los que ya existían.
    fechas: {
      primeraAlta: primera,
      sinFechaAlta,
      altasDelMes,
      sinHistorial: sinFechaAlta > 0 && mesSinHistorial(anio, mes, primera),
    },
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

// El archivo que recibe la plataforma del SUI: XML con las mismas cifras. El número de instancia lo da el SUI.
informesSuiRouter.get("/continuidad/xml", async (req, res) => {
  try {
    const { anio, mes } = validarAnioMes(req.query.anio, req.query.mes);
    const instancia = validarInstancia(req.query.instancia);
    const d = await datosContinuidad(anio, mes);
    const xml = xmlContinuidad({
      instancia,
      anio,
      residenciales: d.abastecidos.residenciales,
      noResidenciales: d.abastecidos.noResidenciales,
      horas: d.horasAbastecidas,
    });
    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename=${nombreXmlContinuidad(instancia, anio)}`);
    res.send(Buffer.from(xml, "utf8"));
  } catch (err) {
    if (!responderError(res, err)) throw err;
  }
});

// El informe de varios meses en un solo Excel: una fila por mes con lo que pide el SUI. Cada mes se calcula igual
// que en pantalla (datosContinuidad), de uno en uno para no saturar la base.
informesSuiRouter.get("/continuidad/rango/excel", async (req, res) => {
  try {
    const meses = mesesDelRango(req.query.desde, req.query.hasta);
    const datos = [];
    for (const m of meses) datos.push(await datosContinuidad(m.anio, m.mes));
    const empresa = await obtenerEmpresa();
    const primero = datos[0];
    const ultimo = datos[datos.length - 1];
    const periodo = `${primero.nombreMes} de ${primero.anio} a ${ultimo.nombreMes.toLowerCase()} de ${ultimo.anio}`;
    const subtitulo = `${empresa.nombre ? `${empresa.nombre} · ` : ""}${periodo} · generado el ${fechaArchivoColombia()}`;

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
        { titulo: "Observaciones", clave: "observaciones", ancho: 48 },
      ],
      datos.map((d) => ({
        anio: d.anio,
        mes: d.mes,
        residenciales: d.abastecidos.residenciales,
        noResidenciales: d.abastecidos.noResidenciales,
        horas: d.horasAbastecidas,
        observaciones: observacionesDelMes({
          sinHistorial: d.fechas.sinHistorial,
          mesTerminado: d.mesTerminado,
          sinEstrato: d.abastecidos.sinEstrato,
          excedido: d.excedido,
        }),
      }))
    );

    // Una columna por estrato (el catálogo es el mismo en todos los meses, con 0 donde no hay suscriptores).
    const estratos = primero.abastecidos.porEstrato;
    const haySinEstrato = datos.some((d) => d.abastecidos.sinEstrato > 0);
    agregarHojaInforme(
      wb,
      "Suscriptores por estrato",
      "Suscriptores abastecidos por estrato",
      `${subtitulo} · predio activo, con acueducto y sin el servicio dado de baja, que ya era suscriptor al terminar cada mes`,
      [
        { titulo: "Año", clave: "anio", ancho: 8 },
        { titulo: "Mes", clave: "mes", ancho: 8 },
        ...estratos.map((e) => ({ titulo: `${e.codigo} · ${e.etiqueta}`, clave: `e${e.codigo}`, ancho: 16 })),
        ...(haySinEstrato ? [{ titulo: "Sin estrato (no se cuenta)", clave: "sinEstrato", ancho: 24 }] : []),
        { titulo: "Altas del mes", clave: "altas", ancho: 14 },
      ],
      datos.map((d) => ({
        anio: d.anio,
        mes: d.mes,
        ...Object.fromEntries(d.abastecidos.porEstrato.map((f) => [`e${f.codigo}`, f.cantidad])),
        sinEstrato: d.abastecidos.sinEstrato,
        altas: d.fechas.altasDelMes,
      }))
    );

    agregarHojaInforme(
      wb,
      "Horas",
      "Horas en que se abasteció el servicio",
      `${subtitulo} · horas del mes (días × 24) − horas de las suspensiones registradas en el mes`,
      [
        { titulo: "Año", clave: "anio", ancho: 8 },
        { titulo: "Mes", clave: "mes", ancho: 8 },
        { titulo: "Horas del mes", clave: "horasMes", ancho: 16 },
        { titulo: "Suspensiones", clave: "cuantas", ancho: 16 },
        { titulo: "Horas de suspensión", clave: "horasSuspension", ancho: 20 },
        { titulo: "Horas que se abasteció", clave: "horas", ancho: 24 },
      ],
      datos.map((d) => ({
        anio: d.anio,
        mes: d.mes,
        horasMes: d.horasMes,
        cuantas: d.suspensiones.length,
        horasSuspension: d.horasSuspension,
        horas: d.horasAbastecidas,
      }))
    );

    agregarHojaInforme(
      wb,
      "Suspensiones",
      "Suspensiones del servicio del periodo",
      subtitulo,
      [
        { titulo: "Fecha", clave: "fecha", ancho: 14 },
        { titulo: "Tipo", clave: "tipo", ancho: 44 },
        { titulo: "Horas", clave: "horas", ancho: 10 },
        { titulo: "Suscriptores afectados", clave: "afectados", ancho: 22 },
        { titulo: "Barrios", clave: "barrios", ancho: 60 },
      ],
      datos.flatMap((d) =>
        d.suspensiones.map((s) => ({ fecha: s.fecha, tipo: s.tipoNombre, horas: s.horas, afectados: s.afectados, barrios: s.barrios.join(", ") }))
      )
    );

    const buffer = Buffer.from(await wb.xlsx.writeBuffer());
    const sello = (d: { anio: number; mes: number }) => `${d.anio}-${String(d.mes).padStart(2, "0")}`;
    enviarExcel(res, buffer, `informe_sui_51_continuidad_${sello(primero)}_a_${sello(ultimo)}.xlsx`);
  } catch (err) {
    if (!responderError(res, err)) throw err;
  }
});

// Mismo informe en Excel: una hoja con lo que pide el SUI y otras con cómo se calculó, para poder revisarlo.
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
      `${subtitulo} · predio activo, con acueducto y sin el servicio dado de baja, que ya era suscriptor al terminar el mes`,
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

    const notas: { concepto: string; detalle: string }[] = [
      {
        concepto: "Suscriptores abastecidos",
        detalle:
          "Predios activos, con acueducto y sin el servicio dado de baja que ya eran suscriptores al terminar el mes (fecha de alta hasta el último día del mes). " +
          "Los suscriptores sin fecha de alta ya existían desde la carga inicial y se cuentan en todos los meses.",
      },
      { concepto: "Altas del mes", detalle: `${d.fechas.altasDelMes} suscriptor(es) abastecido(s) se hicieron suscriptores en ${d.nombreMes.toLowerCase()} de ${anio}.` },
      {
        concepto: "Historial de altas",
        detalle: d.fechas.primeraAlta
          ? `Hay fechas de alta desde el ${fechaLegibleDia(d.fechas.primeraAlta)}. Los ${d.fechas.sinFechaAlta} suscriptores sin fecha de alta vienen de la carga inicial del sistema.`
          : `Ningún suscriptor tiene fecha de alta registrada: la cifra es la misma en todos los meses.`,
      },
      {
        concepto: "Bajas posteriores",
        detalle: "Un predio que se dio de baja después de este mes no se cuenta en él: Fluvi no guarda cuándo dejó de ser abastecido cada predio.",
      },
    ];
    if (d.fechas.sinHistorial) {
      notas.unshift({
        concepto: "AVISO: mes sin historial",
        detalle:
          `${d.nombreMes} de ${anio} es anterior a la primera alta registrada (${fechaLegibleDia(d.fechas.primeraAlta) ?? "ninguna"}): no hay historial de suscriptores de esa época, ` +
          "así que se cuentan los que ya existían en la carga inicial (la misma cifra de los meses anteriores a esa fecha).",
      });
    }
    agregarHojaInforme(
      wb,
      "Notas",
      "Cómo se calculó el informe",
      subtitulo,
      [
        { titulo: "Concepto", clave: "concepto", ancho: 28 },
        { titulo: "Detalle", clave: "detalle", ancho: 110 },
      ],
      notas
    );

    const buffer = Buffer.from(await wb.xlsx.writeBuffer());
    enviarExcel(res, buffer, `informe_sui_51_continuidad_${anio}-${String(mes).padStart(2, "0")}.xlsx`);
  } catch (err) {
    if (!responderError(res, err)) throw err;
  }
});
