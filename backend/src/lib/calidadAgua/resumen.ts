// Agregaciones del dashboard y de los informes de calidad de agua. Funciones puras sobre una lista de
// muestras ya filtrada (año / punto, solo las confirmadas) — así se prueban sin base de datos y el
// dashboard, el PDF y el Excel muestran exactamente los mismos números.
import { Prisma } from "@prisma/client";
import type { ValorNumerico } from "./csvSui.js";
import {
  ircaMensual,
  nivelRiesgoIrca,
  noConformidades,
  type NivelRiesgo,
  type NoConformidad,
  type ParametroNorma,
} from "./res2115.js";

export type MuestraParaResumen = {
  id: number;
  codigoMuestra: string;
  fechaToma: Date;
  horaToma: string | null;
  puntoId: number;
  nspm: number;
  puntoNombre: string;
  ph?: ValorNumerico;
  cloroResidual?: ValorNumerico;
  turbiedad?: ValorNumerico;
  coliformesTotales?: ValorNumerico;
  eColi?: ValorNumerico;
  irca?: ValorNumerico;
};

// "sin_muestras": un mes que ya pasó (o el actual) y no tiene ninguna muestra — es un hueco en el
// reporte, no "sin riesgo". "futuro": un mes que todavía no llega.
export type EstadoMes = NivelRiesgo | "sin_muestras" | "futuro";

export type CausaMes = { parametro: ParametroNorma; nombre: string; muestras: number };

export type ResumenMes = {
  mes: number;
  muestras: number;
  ircaMensual: string | null;
  estado: EstadoMes;
  // Parámetros fuera de norma en las muestras con IRCA > 5 de ese mes.
  causas: CausaMes[];
  // Hay muestras con IRCA > 5 cuyos parámetros registrados están todos dentro de norma (el IRCA
  // salió de algo que no se capturó en la muestra).
  causaNoIdentificada: boolean;
};

export type TarjetasAnuales = {
  muestrasAnio: number;
  // Promedio de los IRCA mensuales de los meses que tienen muestras (null si no hay ninguno).
  ircaPromedioAnual: string | null;
  estadoPromedioAnual: NivelRiesgo | null;
  mesesSinRiesgo: number;
  mesesEnRiesgo: number;
  mesesSinMuestras: number;
};

export type ResumenAnual = { anio: number; meses: ResumenMes[]; tarjetas: TarjetasAnuales };

const texto = (v: ValorNumerico) => String(v).trim().replace(",", ".");
const hayValor = (v: ValorNumerico) => v !== null && v !== undefined && texto(v) !== "";
const esRiesgo = (irca: ValorNumerico) => hayValor(irca) && nivelRiesgoIrca(irca) !== "sin_riesgo";

function estadoDeMesSinDatos(anio: number, mes: number, hoy: Date): EstadoMes {
  const anioHoy = hoy.getUTCFullYear();
  const mesHoy = hoy.getUTCMonth() + 1;
  if (anio > anioHoy || (anio === anioHoy && mes > mesHoy)) return "futuro";
  return "sin_muestras";
}

export function resumirAnio(muestras: MuestraParaResumen[], anio: number, hoy: Date = new Date()): ResumenAnual {
  const meses: ResumenMes[] = [];

  for (let mes = 1; mes <= 12; mes++) {
    const delMes = muestras.filter((m) => m.fechaToma.getUTCFullYear() === anio && m.fechaToma.getUTCMonth() + 1 === mes);
    const irca = ircaMensual(delMes.map((m) => m.irca));

    if (delMes.length === 0 || irca === null) {
      meses.push({ mes, muestras: delMes.length, ircaMensual: null, estado: estadoDeMesSinDatos(anio, mes, hoy), causas: [], causaNoIdentificada: false });
      continue;
    }

    const causas = new Map<ParametroNorma, CausaMes>();
    let causaNoIdentificada = false;
    for (const m of delMes.filter((x) => esRiesgo(x.irca))) {
      const incumplidos = noConformidades(m);
      if (incumplidos.length === 0) causaNoIdentificada = true;
      for (const nc of incumplidos) {
        const previa = causas.get(nc.parametro);
        if (previa) previa.muestras++;
        else causas.set(nc.parametro, { parametro: nc.parametro, nombre: nc.nombre, muestras: 1 });
      }
    }

    meses.push({
      mes,
      muestras: delMes.length,
      ircaMensual: irca,
      estado: nivelRiesgoIrca(irca),
      causas: [...causas.values()],
      causaNoIdentificada,
    });
  }

  const conDatos = meses.filter((m) => m.ircaMensual !== null);
  const promedio = ircaMensual(conDatos.map((m) => m.ircaMensual));
  return {
    anio,
    meses,
    tarjetas: {
      muestrasAnio: meses.reduce((a, m) => a + m.muestras, 0),
      ircaPromedioAnual: promedio,
      estadoPromedioAnual: promedio === null ? null : nivelRiesgoIrca(promedio),
      mesesSinRiesgo: conDatos.filter((m) => m.estado === "sin_riesgo").length,
      mesesEnRiesgo: conDatos.filter((m) => m.estado !== "sin_riesgo").length,
      mesesSinMuestras: meses.filter((m) => m.estado === "sin_muestras").length,
    },
  };
}

export type FilaNoConformidad = NoConformidad & {
  muestraId: number;
  codigoMuestra: string;
  fechaToma: Date;
  horaToma: string | null;
  puntoId: number;
  nspm: number;
  puntoNombre: string;
};

// Tabla de no conformidades: una fila por parámetro fuera de norma de cada muestra, la más reciente primero.
export function listarNoConformidades(muestras: MuestraParaResumen[]): FilaNoConformidad[] {
  const filas: FilaNoConformidad[] = [];
  for (const m of muestras) {
    for (const nc of noConformidades(m)) {
      filas.push({
        ...nc,
        muestraId: m.id,
        codigoMuestra: m.codigoMuestra,
        fechaToma: m.fechaToma,
        horaToma: m.horaToma,
        puntoId: m.puntoId,
        nspm: m.nspm,
        puntoNombre: m.puntoNombre,
      });
    }
  }
  return filas.sort(
    (a, b) => b.fechaToma.getTime() - a.fechaToma.getTime() || (b.horaToma ?? "").localeCompare(a.horaToma ?? "")
  );
}

export type SeriePunto = {
  puntoId: number;
  nspm: number;
  nombre: string;
  // fecha AAAA-MM-DD + hora: cada muestra es un punto de la serie, en orden cronológico.
  datos: { fecha: string; hora: string | null; valor: number; muestraId: number }[];
};

// Evolución de un parámetro (pH o cloro) por punto de muestreo. Las muestras sin ese valor (no
// analizado) no entran en la serie. El valor sale como number: es solo para graficar.
export function seriesPorPunto(muestras: MuestraParaResumen[], parametro: "ph" | "cloroResidual"): SeriePunto[] {
  const porPunto = new Map<number, SeriePunto>();
  const ordenadas = [...muestras].sort(
    (a, b) => a.fechaToma.getTime() - b.fechaToma.getTime() || (a.horaToma ?? "").localeCompare(b.horaToma ?? "")
  );
  for (const m of ordenadas) {
    const valor = m[parametro];
    if (!hayValor(valor)) continue;
    let serie = porPunto.get(m.puntoId);
    if (!serie) {
      serie = { puntoId: m.puntoId, nspm: m.nspm, nombre: m.puntoNombre, datos: [] };
      porPunto.set(m.puntoId, serie);
    }
    serie.datos.push({
      fecha: m.fechaToma.toISOString().slice(0, 10),
      hora: m.horaToma,
      valor: new Prisma.Decimal(texto(valor)).toNumber(),
      muestraId: m.id,
    });
  }
  return [...porPunto.values()].sort((a, b) => a.nspm - b.nspm);
}
