// Criterios de la Resolución 2115 de 2007 (calidad del agua para consumo humano) que usa el módulo:
// valores aceptables de las características básicas, IRCA mensual (Art. 14) y nivel de riesgo (Art. 15).
import { Prisma } from "@prisma/client";
import type { ValorNumerico } from "./csvSui.js";

export type ParametroNorma = "ph" | "cloroResidual" | "turbiedad" | "coliformesTotales" | "eColi";

type Limite = { nombre: string; unidad: string; min?: number; max?: number };

export const LIMITES_RES_2115: Record<ParametroNorma, Limite> = {
  ph: { nombre: "pH", unidad: "", min: 6.5, max: 9.0 },
  cloroResidual: { nombre: "Cloro residual libre", unidad: "mg/L", min: 0.3, max: 2.0 },
  turbiedad: { nombre: "Turbiedad", unidad: "NTU", max: 2 },
  coliformesTotales: { nombre: "Coliformes totales", unidad: "UFC/100 cm³", max: 0 },
  eColi: { nombre: "E. coli", unidad: "UFC/100 cm³", max: 0 },
};

export type NoConformidad = {
  parametro: ParametroNorma;
  nombre: string;
  valor: string;
  limite: string;
};

const texto = (v: ValorNumerico) => String(v).trim().replace(",", ".");
const vacio = (v: ValorNumerico) => v === null || v === undefined || texto(v) === "";

function textoLimite(l: Limite): string {
  const u = l.unidad ? ` ${l.unidad}` : "";
  if (l.min !== undefined && l.max !== undefined) return `${l.min} – ${l.max}${u}`;
  if (l.max === 0) return "0 (ausencia)";
  return `≤ ${l.max}${u}`;
}

// Parámetros de una muestra que quedan fuera de norma. Un parámetro sin valor (no analizado) no es
// una no conformidad: simplemente no se evalúa. Compara con Decimal para que 2.0 no falle por float.
export function noConformidades(muestra: Partial<Record<ParametroNorma, ValorNumerico>>): NoConformidad[] {
  const resultado: NoConformidad[] = [];
  for (const parametro of Object.keys(LIMITES_RES_2115) as ParametroNorma[]) {
    const valor = muestra[parametro];
    if (vacio(valor)) continue;
    const limite = LIMITES_RES_2115[parametro];
    const d = new Prisma.Decimal(texto(valor));
    const fuera = (limite.min !== undefined && d.lt(limite.min)) || (limite.max !== undefined && d.gt(limite.max));
    if (fuera) resultado.push({ parametro, nombre: limite.nombre, valor: d.toFixed(), limite: textoLimite(limite) });
  }
  return resultado;
}

export type NivelRiesgo = "sin_riesgo" | "bajo" | "medio" | "alto" | "inviable";

// color: el mismo en el dashboard, el PDF y el Excel (una sola fuente). "Sin riesgo" verde → "Inviable"
// rojo oscuro; los niveles se distinguen también por su nombre, nunca solo por el color.
export const NIVELES_RIESGO: { id: NivelRiesgo; etiqueta: string; rango: string; color: string }[] = [
  { id: "sin_riesgo", etiqueta: "Sin riesgo", rango: "0 – 5", color: "#16a34a" },
  { id: "bajo", etiqueta: "Bajo", rango: "5.1 – 14", color: "#eab308" },
  { id: "medio", etiqueta: "Medio", rango: "14.1 – 35", color: "#f97316" },
  { id: "alto", etiqueta: "Alto", rango: "35.1 – 80", color: "#dc2626" },
  { id: "inviable", etiqueta: "Inviable sanitariamente", rango: "80.1 – 100", color: "#7f1d1d" },
];

// Meses sin muestras: gris, para que no se confundan con "sin riesgo".
export const COLOR_SIN_MUESTRAS = "#94a3b8";

// Art. 15: 0–5 sin riesgo, 5.1–14 bajo, 14.1–35 medio, 35.1–80 alto, 80.1–100 inviable. El IRCA se
// maneja a 2 decimales, así que "más de 5" ya es riesgo bajo.
export function nivelRiesgoIrca(irca: ValorNumerico): NivelRiesgo {
  const d = new Prisma.Decimal(texto(irca)).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  if (d.lte(5)) return "sin_riesgo";
  if (d.lte(14)) return "bajo";
  if (d.lte(35)) return "medio";
  if (d.lte(80)) return "alto";
  return "inviable";
}

// Art. 14: IRCA mensual = suma de los IRCA de las muestras del mes ÷ número de muestras del mes.
// Se redondea a 2 decimales (como se reporta) y el nivel de riesgo se calcula sobre ese valor, para
// que lo que se ve y la clasificación nunca se contradigan. null si el mes no tiene muestras con IRCA.
export function ircaMensual(ircas: ValorNumerico[]): string | null {
  const validos = ircas.filter((v) => !vacio(v));
  if (validos.length === 0) return null;
  const suma = validos.reduce<Prisma.Decimal>((acc, v) => acc.plus(texto(v)), new Prisma.Decimal(0));
  return suma.div(validos.length).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).toFixed();
}
