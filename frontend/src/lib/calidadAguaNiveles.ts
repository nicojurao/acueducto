// Niveles de riesgo del IRCA (Res. 2115 de 2007, Art. 15) y utilidades de presentación del módulo de
// calidad de agua. Los colores deben coincidir con NIVELES_RIESGO de backend/src/lib/calidadAgua/res2115.ts
// (los usan los PDF). Siguen la paleta de ESTADO del sistema de visualización: bueno / advertencia /
// serio / crítico + un rojo oscuro para "inviable". Nunca se usan solos: cada nivel lleva su nombre y
// su ícono (el amarillo "bajo" no llega a 3:1 sobre fondo claro; el nombre y el ícono lo compensan).
import { AlertOctagon, AlertTriangle, CheckCircle2, XOctagon, LucideIcon } from "lucide-react";
import type { EstadoMes, NivelRiesgo } from "../api/domains/calidadAgua";

export const NIVELES: Record<NivelRiesgo, { etiqueta: string; rango: string; color: string; colorOscuro: string; Icono: LucideIcon }> = {
  sin_riesgo: { etiqueta: "Sin riesgo", rango: "0 – 5", color: "#0ca30c", colorOscuro: "#0ca30c", Icono: CheckCircle2 },
  bajo: { etiqueta: "Bajo", rango: "5,1 – 14", color: "#fab219", colorOscuro: "#fab219", Icono: AlertTriangle },
  medio: { etiqueta: "Medio", rango: "14,1 – 35", color: "#ec835a", colorOscuro: "#ec835a", Icono: AlertTriangle },
  alto: { etiqueta: "Alto", rango: "35,1 – 80", color: "#d03b3b", colorOscuro: "#d03b3b", Icono: AlertOctagon },
  inviable: { etiqueta: "Inviable sanitariamente", rango: "80,1 – 100", color: "#7f1d1d", colorOscuro: "#b91c1c", Icono: XOctagon },
};

export const ORDEN_NIVELES: NivelRiesgo[] = ["sin_riesgo", "bajo", "medio", "alto", "inviable"];

export const COLOR_SIN_MUESTRAS = "#898781";

export const esNivel = (e: EstadoMes | null | undefined): e is NivelRiesgo => !!e && e in NIVELES;

export function colorNivel(nivel: NivelRiesgo, oscuro: boolean): string {
  return oscuro ? NIVELES[nivel].colorOscuro : NIVELES[nivel].color;
}

export function etiquetaEstado(estado: EstadoMes): string {
  if (esNivel(estado)) return NIVELES[estado].etiqueta;
  return estado === "sin_muestras" ? "Sin muestras" : "Aún no llega";
}

export const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
export const MESES_CORTOS = MESES.map((m) => m.slice(0, 3));

// "Barrio La Esmeralda – Inicio red de distribución, …" → "Barrio La Esmeralda"
export function nombreCortoPunto(nombre: string): string {
  return nombre.split(" – ")[0].trim();
}

// ¿El punto estaba vigente ese día? (fechas AAAA-MM-DD; null en un extremo = sin límite por ese lado). Sin fecha no
// hay restricción. Mismo criterio que backend/src/lib/calidadAgua/extraccion/puntos.ts.
export function puntoVigenteEn(p: { vigenteDesde: string | null; vigenteHasta: string | null }, fecha: string): boolean {
  if (!fecha) return true;
  if (p.vigenteDesde && p.vigenteDesde.slice(0, 10) > fecha) return false;
  if (p.vigenteHasta && p.vigenteHasta.slice(0, 10) < fecha) return false;
  return true;
}

// Número con coma decimal y sin ceros sobrantes: "1.10" → "1,1", "85.7142" → "85,71". "—" si no hay valor.
export function fmtNum(valor: string | number | null | undefined, maxDecimales = 2): string {
  if (valor === null || valor === undefined || valor === "") return "—";
  const n = Number(valor);
  if (Number.isNaN(n)) return "—";
  return n.toLocaleString("es-CO", { maximumFractionDigits: maxDecimales });
}

// Series de los gráficos por punto: el color sigue al PUNTO (su posición en el catálogo completo, por
// NSPM), no a cuántos se muestran — filtrar a un punto no lo repinta. Son los 8 espacios categóricos de la
// paleta, en su orden fijo (el orden es lo que los mantiene distinguibles para daltónicos). Con más de 8
// puntos no se inventan tonos: los sobrantes reutilizan el último y se apoyan en la leyenda y el tooltip.
const SERIES_CLARO = ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#008300", "#4a3aa7", "#e34948"];
const SERIES_OSCURO = ["#3987e5", "#d95926", "#199e70", "#c98500", "#d55181", "#008300", "#9085e9", "#e66767"];
export function colorSerie(indice: number, oscuro: boolean): string {
  const paleta = oscuro ? SERIES_OSCURO : SERIES_CLARO;
  return paleta[Math.min(indice, paleta.length - 1)];
}

// Valores aceptables de la Res. 2115 de 2007 para las características básicas — solo para avisar mientras
// se digita; el servidor es quien calcula las no conformidades oficiales (lib/calidadAgua/res2115.ts).
export const LIMITES_NORMA = {
  ph: { nombre: "pH", min: 6.5, max: 9.0, unidad: "" },
  cloroResidual: { nombre: "Cloro residual libre", min: 0.3, max: 2.0, unidad: "mg/L" },
  turbiedad: { nombre: "Turbiedad", max: 2, unidad: "NTU" },
  coliformesTotales: { nombre: "Coliformes totales", max: 0, unidad: "UFC/100 cm³" },
  eColi: { nombre: "E. coli", max: 0, unidad: "UFC/100 cm³" },
} as const;

// "Fuera de norma (6,5 – 9)" para un valor digitado, o null si está bien / no es un número todavía.
export function avisoFueraDeNorma(parametro: keyof typeof LIMITES_NORMA, texto: string): string | null {
  const s = texto.trim().replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  const l = LIMITES_NORMA[parametro] as { min?: number; max?: number; unidad: string };
  const fuera = (l.min !== undefined && n < l.min) || (l.max !== undefined && n > l.max);
  if (!fuera) return null;
  const u = l.unidad ? ` ${l.unidad}` : "";
  const rango = l.min !== undefined && l.max !== undefined ? `${fmtNum(l.min)} – ${fmtNum(l.max)}${u}` : l.max === 0 ? "0 (ausencia)" : `≤ ${fmtNum(l.max)}${u}`;
  return `Fuera de norma (${rango})`;
}

// Fecha de un INSTANTE (ej. cuándo se generó un archivo) en la hora local. No usar fmtFecha: ese es para
// fechas de calendario sin hora y tomaría el día en UTC (en Colombia, de noche, saldría un día adelantado).
export function fmtFechaLocal(iso: string): string {
  return new Date(iso).toLocaleDateString("es-CO", { day: "2-digit", month: "2-digit", year: "numeric" });
}
