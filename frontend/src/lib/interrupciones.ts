// Códigos que usa el SUI para el tipo de suspensión del servicio (mismos que backend/src/lib/interrupciones.ts).
export const TIPOS_INTERRUPCION: { codigo: number; nombre: string; corto: string }[] = [
  { codigo: 1, nombre: "Mantenimiento o reparación con aviso", corto: "Mantenimiento con aviso" },
  { codigo: 2, nombre: "Racionamientos", corto: "Racionamiento" },
  { codigo: 3, nombre: "Suspensión por prevenciones", corto: "Prevención" },
  { codigo: 4, nombre: "Suspensiones no programadas", corto: "No programada" },
  { codigo: 5, nombre: "Suspensiones por no oferta del servicio u otros", corto: "No oferta / otros" },
];

export const nombreTipoInterrupcion = (codigo: number): string => TIPOS_INTERRUPCION.find((t) => t.codigo === codigo)?.corto ?? `Tipo ${codigo}`;

export const NOMBRES_MES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];

// "2026-09-09" de HOY en la hora del navegador (no en UTC, que de noche ya es el día siguiente).
export const hoyLocal = (): string => new Date().toLocaleDateString("en-CA");

const aIso = (d: Date): string => d.toLocaleDateString("en-CA");

// Primer y último día de un mes (`mes` de 1 a 12).
export function rangoDeMes(anio: number, mes: number): { desde: string; hasta: string } {
  return { desde: aIso(new Date(anio, mes - 1, 1)), hasta: aIso(new Date(anio, mes, 0)) };
}

export const rangoDelAnio = (anio: number): { desde: string; hasta: string } => ({ desde: `${anio}-01-01`, hasta: `${anio}-12-31` });

export const fmtHoras = (h: number): string => h.toLocaleString("es-CO", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
