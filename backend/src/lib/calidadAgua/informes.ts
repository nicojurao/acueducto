// Informes de calidad de agua en PDF y Excel (anual y mensual). Reciben los datos ya calculados
// (resumen.ts) — acá solo se dibujan, para que el dashboard, el PDF y el Excel coincidan siempre.
import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { agregarHojaInforme } from "../excelBranding.js";
import { fechaLegibleColombia } from "../fechaColombia.js";
import {
  COLOR_PDF,
  encabezadoPdf,
  saltoDePaginaSiHaceFaltaPdf,
  tablaPdf,
  tarjetaDatosPdf,
  tituloSeccionPdf,
} from "../pdfBranding.js";
import { MESES_SUI, numeroSui } from "./csvSui.js";
import { COLOR_SIN_MUESTRAS, NIVELES_RIESGO, nivelRiesgoIrca } from "./res2115.js";
import type { EstadoMes, FilaNoConformidad, ResumenAnual, ResumenMes } from "./resumen.js";

export type MuestraInforme = {
  fechaToma: Date;
  horaToma: string | null;
  puntoNspm: number;
  codigoMuestra: string;
  ph: string | null;
  cloroResidual: string | null;
  turbiedad: string | null;
  coliformesTotales: string | null;
  eColi: string | null;
  irca: string | null;
};

export type DatosInforme = {
  tipo: "anual" | "mensual";
  anio: number;
  mes?: number; // solo en el mensual
  entidad: string;
  puntoFiltro?: string; // nombre del punto, si se filtró
  resumen: ResumenAnual;
  muestras: MuestraInforme[];
  noConformidades: FilaNoConformidad[];
};

const nombreMes = (mes: number) => MESES_SUI[mes - 1].charAt(0) + MESES_SUI[mes - 1].slice(1).toLowerCase();
const coma = (texto: string) => texto.replace(".", ",");
const fechaCorta = (f: Date) =>
  `${String(f.getUTCDate()).padStart(2, "0")}/${String(f.getUTCMonth() + 1).padStart(2, "0")}/${f.getUTCFullYear()}`;

function etiquetaEstado(estado: EstadoMes): string {
  if (estado === "sin_muestras") return "Sin muestras";
  if (estado === "futuro") return "—";
  return NIVELES_RIESGO.find((n) => n.id === estado)?.etiqueta ?? estado;
}

function colorEstado(estado: EstadoMes): string {
  return NIVELES_RIESGO.find((n) => n.id === estado)?.color ?? COLOR_SIN_MUESTRAS;
}

function textoCausa(m: ResumenMes): string {
  const partes = m.causas.map((c) => `${c.nombre} (${c.muestras} ${c.muestras === 1 ? "muestra" : "muestras"})`);
  if (m.causaNoIdentificada) partes.push("No identificada con los parámetros registrados");
  return partes.join("; ");
}

const nivelDeMuestra = (irca: string | null) => (irca === null ? "" : etiquetaEstado(nivelRiesgoIrca(irca)));
const celdaNum = (v: string | null) => (v === null ? "" : coma(numeroSui(v)));

function mesesDelInforme(d: DatosInforme): ResumenMes[] {
  return d.tipo === "mensual" ? d.resumen.meses.filter((m) => m.mes === d.mes) : d.resumen.meses;
}

function tituloInforme(d: DatosInforme): string {
  return d.tipo === "anual"
    ? `Informe anual de calidad de agua — ${d.anio}`
    : `Informe mensual de calidad de agua — ${nombreMes(d.mes as number)} ${d.anio}`;
}

// ── Excel ───────────────────────────────────────────────────────────────────────────────────────

export async function excelInforme(d: DatosInforme): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const subtitulo = `${d.entidad} · ${d.puntoFiltro ? `Punto: ${d.puntoFiltro}` : "Todos los puntos"} · Generado el ${fechaLegibleColombia()}`;
  const titulo = tituloInforme(d);

  agregarHojaInforme(
    wb,
    "Resumen mensual",
    titulo,
    subtitulo,
    [
      { titulo: "MES", clave: "mes", ancho: 14 },
      { titulo: "MUESTRAS", clave: "muestras", ancho: 11 },
      { titulo: "IRCA MENSUAL", clave: "irca", ancho: 14 },
      { titulo: "NIVEL DE RIESGO", clave: "nivel", ancho: 24 },
      { titulo: "CAUSA (PARÁMETRO FUERA DE NORMA)", clave: "causa", ancho: 56 },
    ],
    mesesDelInforme(d).map((m) => ({
      mes: nombreMes(m.mes),
      muestras: m.muestras,
      irca: m.ircaMensual === null ? "" : Number(m.ircaMensual),
      nivel: etiquetaEstado(m.estado),
      causa: textoCausa(m),
      _resaltar: m.estado !== "sin_riesgo" && m.estado !== "sin_muestras" && m.estado !== "futuro",
    }))
  );

  agregarHojaInforme(
    wb,
    "Muestras",
    titulo,
    subtitulo,
    [
      { titulo: "FECHA", clave: "fecha", ancho: 12 },
      { titulo: "HORA", clave: "hora", ancho: 8 },
      { titulo: "NSPM", clave: "nspm", ancho: 10 },
      { titulo: "CÓDIGO", clave: "codigo", ancho: 12 },
      { titulo: "pH", clave: "ph", ancho: 8 },
      { titulo: "CLORO (mg/L)", clave: "cloro", ancho: 13 },
      { titulo: "TURBIEDAD (NTU)", clave: "turbiedad", ancho: 16 },
      { titulo: "COLIFORMES TOTALES", clave: "coliformes", ancho: 19 },
      { titulo: "E. COLI", clave: "ecoli", ancho: 9 },
      { titulo: "IRCA", clave: "irca", ancho: 9 },
      { titulo: "NIVEL", clave: "nivel", ancho: 22 },
    ],
    d.muestras.map((m) => ({
      fecha: fechaCorta(m.fechaToma),
      hora: m.horaToma ?? "",
      nspm: m.puntoNspm,
      codigo: m.codigoMuestra,
      ph: m.ph === null ? "" : Number(m.ph),
      cloro: m.cloroResidual === null ? "" : Number(m.cloroResidual),
      turbiedad: m.turbiedad === null ? "" : Number(m.turbiedad),
      coliformes: m.coliformesTotales === null ? "" : Number(m.coliformesTotales),
      ecoli: m.eColi === null ? "" : Number(m.eColi),
      irca: m.irca === null ? "" : Number(numeroSui(m.irca, 2)),
      nivel: nivelDeMuestra(m.irca),
      _resaltar: m.irca !== null && nivelRiesgoIrca(m.irca) !== "sin_riesgo",
    }))
  );

  agregarHojaInforme(
    wb,
    "No conformidades",
    titulo,
    subtitulo,
    [
      { titulo: "FECHA", clave: "fecha", ancho: 12 },
      { titulo: "HORA", clave: "hora", ancho: 8 },
      { titulo: "NSPM", clave: "nspm", ancho: 10 },
      { titulo: "CÓDIGO", clave: "codigo", ancho: 12 },
      { titulo: "PARÁMETRO", clave: "parametro", ancho: 24 },
      { titulo: "VALOR", clave: "valor", ancho: 10 },
      { titulo: "LÍMITE (RES. 2115/2007)", clave: "limite", ancho: 26 },
    ],
    d.noConformidades.map((n) => ({
      fecha: fechaCorta(n.fechaToma),
      hora: n.horaToma ?? "",
      nspm: n.nspm,
      codigo: n.codigoMuestra,
      parametro: n.nombre,
      valor: Number(n.valor),
      limite: n.limite,
    }))
  );

  return Buffer.from(await wb.xlsx.writeBuffer());
}

// ── PDF ─────────────────────────────────────────────────────────────────────────────────────────

// Gráfica de barras del IRCA mensual, dibujada con primitivas de pdfkit (sin imagen): una barra por
// mes con muestras, coloreada por nivel de riesgo, con las fronteras de la Res. 2115 como líneas guía.
function graficaIrcaMensual(doc: PDFKit.PDFDocument, meses: ResumenMes[]) {
  const alto = 110;
  saltoDePaginaSiHaceFaltaPdf(doc, alto + 70);
  const izq = doc.page.margins.left + 26;
  const ancho = doc.page.width - doc.page.margins.right - izq;
  const arriba = doc.y + 6;
  const base = arriba + alto;
  const y = (valor: number) => base - (valor / 100) * alto;

  doc.lineWidth(0.5).font("Helvetica").fontSize(7);
  for (const frontera of [0, 5, 14, 35, 80, 100]) {
    doc.strokeColor(frontera === 0 ? "#94a3b8" : COLOR_PDF.bordeSuave).moveTo(izq, y(frontera)).lineTo(izq + ancho, y(frontera)).stroke();
    // sin rótulo en 0: se amontonaría con el 5 y el 14, y la línea base ya se entiende sola
    if (frontera > 0) doc.fillColor(COLOR_PDF.muted).text(String(frontera), izq - 24, y(frontera) - 3, { width: 20, align: "right" });
  }

  const paso = ancho / 12;
  const anchoBarra = paso * 0.56;
  meses.forEach((m, i) => {
    const cx = izq + paso * i + (paso - anchoBarra) / 2;
    if (m.ircaMensual !== null) {
      const valor = Number(m.ircaMensual);
      const h = Math.max((valor / 100) * alto, 1.5);
      doc.rect(cx, base - h, anchoBarra, h).fill(colorEstado(m.estado));
      doc.fillColor(COLOR_PDF.texto).font("Helvetica-Bold").fontSize(7.5).text(coma(m.ircaMensual), cx - 8, base - h - 10, { width: anchoBarra + 16, align: "center" });
    } else if (m.estado === "sin_muestras") {
      doc.fillColor(COLOR_SIN_MUESTRAS).font("Helvetica").fontSize(7).text("sin\nmuestras", cx - 8, base - 22, { width: anchoBarra + 16, align: "center" });
    }
    doc.fillColor(COLOR_PDF.muted).font("Helvetica").fontSize(7.5).text(nombreMes(m.mes).slice(0, 3), cx - 8, base + 4, { width: anchoBarra + 16, align: "center" });
  });

  // leyenda
  let lx = izq;
  const ly = base + 20;
  doc.fontSize(7.5);
  for (const n of NIVELES_RIESGO) {
    doc.rect(lx, ly, 8, 8).fill(n.color);
    const texto = `${n.etiqueta} (${n.rango})`;
    doc.fillColor(COLOR_PDF.texto).font("Helvetica").text(texto, lx + 11, ly + 0.5, { lineBreak: false });
    lx += 11 + doc.widthOfString(texto) + 12;
  }
  doc.fillColor(COLOR_PDF.texto).strokeColor("#000");
  doc.y = ly + 20;
}

export async function pdfInforme(d: DatosInforme): Promise<Buffer> {
  const doc = new PDFDocument({ margin: 40, size: "A4" });
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const terminado = new Promise<Buffer>((resolve) => doc.on("end", () => resolve(Buffer.concat(chunks))));

  encabezadoPdf(doc, tituloInforme(d), `${d.entidad} · Generado el ${fechaLegibleColombia()}`);

  const t = d.resumen.tarjetas;
  const punto = d.puntoFiltro ?? "Todos los puntos";
  if (d.tipo === "anual") {
    tarjetaDatosPdf(doc, [
      ["Muestras del año", String(t.muestrasAnio)],
      ["IRCA promedio anual", t.ircaPromedioAnual === null ? "—" : coma(t.ircaPromedioAnual)],
      ["Meses sin riesgo", String(t.mesesSinRiesgo)],
      ["Meses en riesgo (IRCA > 5)", String(t.mesesEnRiesgo)],
      ["Meses sin muestras", String(t.mesesSinMuestras)],
      ["Punto de muestreo", punto],
    ]);
    tituloSeccionPdf(doc, "IRCA mensual (Res. 2115/2007, Art. 14 y 15)");
    graficaIrcaMensual(doc, d.resumen.meses);
  } else {
    const m = mesesDelInforme(d)[0];
    tarjetaDatosPdf(doc, [
      ["Muestras del mes", String(m.muestras)],
      ["IRCA mensual", m.ircaMensual === null ? "—" : coma(m.ircaMensual)],
      ["Nivel de riesgo", etiquetaEstado(m.estado)],
      ["Causa", textoCausa(m) || "—"],
      ["Punto de muestreo", punto],
    ]);
  }

  if (d.tipo === "anual") {
    tituloSeccionPdf(doc, "Detalle por mes");
    tablaPdf(
      doc,
      [
        { titulo: "Mes", clave: "mes", ancho: 70 },
        { titulo: "Muestras", clave: "muestras", ancho: 55, align: "right" },
        { titulo: "IRCA mensual", clave: "irca", ancho: 70, align: "right" },
        { titulo: "Nivel de riesgo", clave: "nivel", ancho: 120 },
        { titulo: "Causa", clave: "causa", ancho: 200 },
      ],
      d.resumen.meses
        .filter((m) => m.estado !== "futuro")
        .map((m) => ({
          mes: nombreMes(m.mes),
          muestras: String(m.muestras),
          irca: m.ircaMensual === null ? "—" : coma(m.ircaMensual),
          nivel: etiquetaEstado(m.estado),
          causa: textoCausa(m),
        }))
    );
  }

  tituloSeccionPdf(doc, "Muestras");
  tablaPdf(
    doc,
    [
      { titulo: "Fecha", clave: "fecha", ancho: 56 },
      { titulo: "Hora", clave: "hora", ancho: 34 },
      { titulo: "NSPM", clave: "nspm", ancho: 46 },
      { titulo: "Código", clave: "codigo", ancho: 50 },
      { titulo: "pH", clave: "ph", ancho: 32, align: "right" },
      { titulo: "Cloro", clave: "cloro", ancho: 38, align: "right" },
      { titulo: "Turb.", clave: "turbiedad", ancho: 34, align: "right" },
      { titulo: "Colif.", clave: "coliformes", ancho: 34, align: "right" },
      { titulo: "E. coli", clave: "ecoli", ancho: 36, align: "right" },
      { titulo: "IRCA", clave: "irca", ancho: 42, align: "right" },
      { titulo: "Nivel", clave: "nivel", ancho: 113 },
    ],
    d.muestras.map((m) => ({
      fecha: fechaCorta(m.fechaToma),
      hora: m.horaToma ?? "—",
      nspm: String(m.puntoNspm),
      codigo: m.codigoMuestra,
      ph: celdaNum(m.ph),
      cloro: celdaNum(m.cloroResidual),
      turbiedad: celdaNum(m.turbiedad),
      coliformes: celdaNum(m.coliformesTotales),
      ecoli: celdaNum(m.eColi),
      irca: m.irca === null ? "—" : coma(numeroSui(m.irca, 2)),
      nivel: nivelDeMuestra(m.irca),
    }))
  );

  tituloSeccionPdf(doc, "No conformidades (valores fuera de la Res. 2115/2007)");
  tablaPdf(
    doc,
    [
      { titulo: "Fecha", clave: "fecha", ancho: 60 },
      { titulo: "NSPM", clave: "nspm", ancho: 50 },
      { titulo: "Código", clave: "codigo", ancho: 60 },
      { titulo: "Parámetro", clave: "parametro", ancho: 130 },
      { titulo: "Valor", clave: "valor", ancho: 55, align: "right" },
      { titulo: "Límite", clave: "limite", ancho: 160 },
    ],
    d.noConformidades.map((n) => ({
      fecha: fechaCorta(n.fechaToma),
      nspm: String(n.nspm),
      codigo: n.codigoMuestra,
      parametro: n.nombre,
      valor: coma(n.valor),
      limite: coma(n.limite),
    }))
  );

  // x y ancho explícitos: tras una tabla, doc.x queda en la última columna y el texto saldría arrinconado.
  doc.font("Helvetica").fontSize(7.5).fillColor(COLOR_PDF.muted).text(
    "IRCA mensual = suma de los IRCA de las muestras del mes ÷ número de muestras del mes (Res. 2115 de 2007, Art. 14). " +
      "Los IRCA por muestra son los reportados por el laboratorio.",
    doc.page.margins.left,
    doc.y + 4,
    { width: doc.page.width - doc.page.margins.left - doc.page.margins.right }
  );

  doc.end();
  return terminado;
}
