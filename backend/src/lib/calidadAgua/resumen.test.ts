import { describe, expect, it } from "vitest";
import { HISTORICO_2025, type FilaHistorica } from "./historico2025.js";
import { listarNoConformidades, resumirAnio, seriesPorPunto, type MuestraParaResumen } from "./resumen.js";

const aMuestra = (f: FilaHistorica, i: number): MuestraParaResumen => ({
  id: i + 1,
  codigoMuestra: f.codigo,
  fechaToma: new Date(`${f.fecha}T00:00:00.000Z`),
  horaToma: f.hora,
  puntoId: f.nspm === 117385 ? 1 : f.nspm === 117387 ? 2 : 3,
  nspm: f.nspm,
  puntoNombre: `Punto ${f.nspm}`,
  ph: f.ph,
  cloroResidual: f.cloro,
  turbiedad: f.turbiedad,
  coliformesTotales: f.coliformes,
  eColi: f.eColi,
  irca: f.irca,
});

const MUESTRAS_2025 = HISTORICO_2025.map(aMuestra);
const HOY_2026 = new Date("2026-10-21T12:00:00.000Z");

describe("resumirAnio — histórico 2025", () => {
  const r = resumirAnio(MUESTRAS_2025, 2025, HOY_2026);
  const mes = (n: number) => r.meses[n - 1];

  it("julio es 'Inviable sanitariamente' (IRCA mensual 85.71) y su causa es el cloro", () => {
    expect(mes(7)).toMatchObject({ muestras: 2, ircaMensual: "85.71", estado: "inviable", causaNoIdentificada: false });
    expect(mes(7).causas).toEqual([{ parametro: "cloroResidual", nombre: "Cloro residual libre", muestras: 2 }]);
  });

  it("el resto de los meses con datos es 'Sin riesgo'", () => {
    for (const n of [1, 4, 5, 6, 8, 9, 10, 11, 12]) {
      expect(mes(n).estado, `mes ${n}`).toBe("sin_riesgo");
      expect(mes(n).ircaMensual).toBe("0");
      expect(mes(n).causas).toEqual([]);
    }
  });

  it("febrero y marzo (sin muestras) son 'sin_muestras', no 'sin riesgo'", () => {
    expect(mes(2)).toMatchObject({ muestras: 0, ircaMensual: null, estado: "sin_muestras" });
    expect(mes(3)).toMatchObject({ muestras: 0, ircaMensual: null, estado: "sin_muestras" });
  });

  it("calcula las tarjetas anuales", () => {
    expect(r.tarjetas).toEqual({
      muestrasAnio: 21,
      ircaPromedioAnual: "8.57", // promedio de los IRCA mensuales: 85.71 / 10 meses con datos
      estadoPromedioAnual: "bajo",
      mesesSinRiesgo: 9,
      mesesEnRiesgo: 1,
      mesesSinMuestras: 2,
    });
  });
});

describe("resumirAnio — meses futuros y años sin datos", () => {
  it("en el año en curso, los meses que no han llegado son 'futuro' (no cuentan como huecos)", () => {
    const r = resumirAnio([], 2026, new Date("2026-03-15T12:00:00.000Z"));
    expect(r.meses.map((m) => m.estado)).toEqual([
      "sin_muestras", "sin_muestras", "sin_muestras", // ene, feb, mar (el mes actual cuenta)
      ...Array(9).fill("futuro"),
    ]);
    expect(r.tarjetas).toMatchObject({ muestrasAnio: 0, ircaPromedioAnual: null, estadoPromedioAnual: null, mesesSinMuestras: 3 });
  });

  it("un año completo ya pasado sin datos: los 12 meses son huecos", () => {
    expect(resumirAnio([], 2024, HOY_2026).tarjetas.mesesSinMuestras).toBe(12);
  });

  it("ignora muestras de otro año", () => {
    const r = resumirAnio(MUESTRAS_2025, 2024, HOY_2026);
    expect(r.tarjetas.muestrasAnio).toBe(0);
  });
});

describe("resumirAnio — causa no identificada", () => {
  it("marca el mes cuando hay IRCA > 5 pero todos los parámetros registrados están en norma", () => {
    const m: MuestraParaResumen = { ...MUESTRAS_2025[0], irca: "21.4286", ph: "7.2", cloroResidual: "1.0" };
    const r = resumirAnio([m], 2025, HOY_2026);
    expect(r.meses[0]).toMatchObject({ ircaMensual: "21.43", estado: "medio", causas: [], causaNoIdentificada: true });
  });
});

describe("listarNoConformidades", () => {
  it("lista el cloro de julio, la más reciente primero, con muestra y punto", () => {
    const filas = listarNoConformidades(MUESTRAS_2025);
    expect(filas).toHaveLength(2);
    expect(filas.map((f) => [f.codigoMuestra, f.parametro, f.valor, f.limite])).toEqual([
      ["275529", "cloroResidual", "2.04", "0.3 – 2 mg/L"],
      ["275524", "cloroResidual", "2.07", "0.3 – 2 mg/L"],
    ]);
  });
});

describe("seriesPorPunto", () => {
  it("separa por punto, en orden cronológico, y omite lo no analizado", () => {
    const series = seriesPorPunto(MUESTRAS_2025, "ph");
    expect(series.map((s) => s.nspm)).toEqual([117385, 117387, 117389]);
    const esmeralda = series[0];
    expect(esmeralda.datos[0]).toMatchObject({ fecha: "2025-01-22", hora: "08:40", valor: 7.25 });
    expect(esmeralda.datos.map((d) => d.fecha)).toEqual([...esmeralda.datos.map((d) => d.fecha)].sort());
    // el punto 117387 solo tiene la muestra de enero
    expect(series[1].datos).toHaveLength(1);
  });

  it("no incluye puntos sin valores del parámetro", () => {
    const sinPh = MUESTRAS_2025.map((m) => ({ ...m, ph: null }));
    expect(seriesPorPunto(sinPh, "ph")).toEqual([]);
  });
});
