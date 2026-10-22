import { describe, expect, it } from "vitest";
import { erroresDeExportacion, generarCsvSui, type ConfigCsvSui, type MuestraParaCsv } from "./csvSui.js";
import { HISTORICO, HISTORICO_2025, PUNTOS_HISTORICOS, type FilaHistorica } from "./historico.js";

const CONFIG: ConfigCsvSui = { codigoLaboratorio: 31, tipoMuestra: 2, clasificacionMuestra: 2, tecnicaColiformes: 2, tecnicaEcoli: 2 };

const aMuestra = (f: FilaHistorica): MuestraParaCsv => {
  const fecha = new Date(`${f.fecha}T00:00:00.000Z`);
  return {
    fechaToma: fecha,
    horaToma: f.hora,
    fechaRecepcion: fecha,
    codigoMuestra: f.codigo,
    nspm: f.nspm,
    codigoLaboratorio: f.lab,
    turbiedad: f.turbiedad,
    ph: f.ph,
    cloroResidual: f.cloro,
    durezaTotal: f.dureza,
    coliformesTotales: f.coliformes,
    eColi: f.eColi,
    irca: f.irca,
  };
};

// Filas de datos (sin encabezado) del CSV de un mes.
function filasDelMes(anio: number, mes: number): string[] {
  const del = HISTORICO.filter((f) => f.fecha.startsWith(`${anio}-${String(mes).padStart(2, "0")}-`)).map(aMuestra);
  return generarCsvSui(del, CONFIG).toString("utf8").replace(/^﻿/, "").split("\r\n").slice(1, -1);
}

describe("histórico 2022-2025 — integridad de los datos", () => {
  it("trae las 106 muestras: 35 / 32 / 18 / 21 por año", () => {
    const porAnio = (a: string) => HISTORICO.filter((f) => f.fecha.startsWith(a)).length;
    expect(HISTORICO).toHaveLength(106);
    expect([porAnio("2022"), porAnio("2023"), porAnio("2024"), porAnio("2025")]).toEqual([35, 32, 18, 21]);
    expect(HISTORICO_2025).toHaveLength(21);
  });

  it("no repite códigos de muestra", () => {
    const codigos = HISTORICO.map((f) => f.codigo);
    expect(new Set(codigos).size).toBe(codigos.length);
  });

  it("no repite NSPM entre los puntos", () => {
    const nspm = PUNTOS_HISTORICOS.map((p) => p.nspm);
    expect(new Set(nspm).size).toBe(nspm.length);
  });

  it("cada muestra apunta a un punto que estaba vigente el día que se tomó", () => {
    const puntos = new Map(PUNTOS_HISTORICOS.map((p) => [p.nspm, p]));
    for (const f of HISTORICO) {
      const p = puntos.get(f.nspm);
      expect(p, `NSPM ${f.nspm} de la muestra ${f.codigo} no está en el catálogo`).toBeDefined();
      expect(f.fecha >= p!.vigenteDesde, `${f.codigo}: se tomó antes de que existiera el punto ${f.nspm}`).toBe(true);
      expect(p!.vigenteHasta === null || f.fecha <= p!.vigenteHasta, `${f.codigo}: se tomó después de que el punto ${f.nspm} dejó de vigir`).toBe(true);
    }
  });

  it("los puntos cambian por año: 5 en 2022-2023, los de 2024 y los de 2025 son otros NSPM", () => {
    const nspmDe = (anio: string) => new Set(HISTORICO.filter((f) => f.fecha.startsWith(anio)).map((f) => f.nspm));
    expect([...nspmDe("2022")].sort()).toEqual([89549, 89550, 89551, 89552, 89553]);
    expect([...nspmDe("2023")].sort()).toEqual([89549, 89550, 89551, 89552, 89553]);
    expect([...nspmDe("2024")].sort()).toEqual([98245, 98249, 98250]);
    expect([...nspmDe("2025")].sort()).toEqual([117385, 117387, 117389]);
    for (const a of ["2022", "2023"]) for (const b of ["2024", "2025"]) expect([...nspmDe(a)].some((n) => nspmDe(b).has(n))).toBe(false);
  });

  it("el código del laboratorio es 186 hasta mayo de 2022 y 31 desde junio", () => {
    for (const f of HISTORICO) {
      const esperado = f.fecha < "2022-06-01" ? 186 : 31;
      expect(f.lab ?? 31, `${f.codigo} (${f.fecha})`).toBe(esperado);
    }
  });

  it("las 21 muestras de 2025 traen el formato y el radicado de su informe, sin repetir", () => {
    const llaves = HISTORICO_2025.map((f) => `${f.formato}/${f.radicado}`);
    expect(llaves.every((l) => /^[AB]\/\d+$/.test(l))).toBe(true);
    expect(new Set(llaves).size).toBe(21);
    expect(HISTORICO.filter((f) => !f.fecha.startsWith("2025-") && (f.formato || f.radicado))).toEqual([]);
  });

  it("todas las muestras se pueden exportar al SUI", () => {
    expect(erroresDeExportacion(HISTORICO.map(aMuestra))).toEqual([]);
  });
});

// Líneas copiadas de los archivos que se reportaron al SUI (las correcciones están documentadas en historico.ts).
describe("histórico 2022-2025 — el generador reproduce lo reportado", () => {
  it("enero 2022: laboratorio 186", () => {
    expect(filasDelMes(2022, 1)).toEqual([
      "20-01-2022,09:13,20-01-2022,97725,89549,186,2,2,,0.24,8.81,1.49,,,,0,2,0,2,0",
      "20-01-2022,09:32,20-01-2022,97726,89550,186,2,2,,0.18,8.22,1.44,,,,0,2,0,2,0",
      "20-01-2022,09:51,20-01-2022,97727,89551,186,2,2,,0.75,8.71,1.44,,,,0,2,0,2,0",
    ]);
  });

  it("marzo 2022: coliformes y E. coli con valores, IRCA 76.92", () => {
    expect(filasDelMes(2022, 3)[0]).toBe("14-03-2022,10:20,14-03-2022,105702,89549,186,2,2,,0.37,7.46,0,,,,2419.6,2,27.5,2,76.92");
  });

  it("diciembre 2022: con dureza total", () => {
    expect(filasDelMes(2022, 12)[0]).toBe("05-12-2022,11:00,05-12-2022,146275,89549,31,2,2,,2.31,7.61,0.18,20,,,2419.6,2,0,2,60.4");
  });

  it("enero 2023: el IRCA «020.98» del original sale como 20.98", () => {
    expect(filasDelMes(2023, 1)[0]).toBe("12-01-2023,10:55,12-01-2023,150243,89549,31,2,2,,0.9,7.29,2.4,,,,0,2,0,2,20.98");
  });

  it("marzo 2023: las fechas y horas sin cero salen normalizadas", () => {
    expect(filasDelMes(2023, 3)[0]).toBe("08-03-2023,08:50,08-03-2023,156985,89549,31,2,2,,1.2,7.03,0.69,,,,0,2,0,2,0");
  });

  it("abril 2024: con el NSPM 98250", () => {
    expect(filasDelMes(2024, 4)).toEqual([
      "11-04-2024,10:23,11-04-2024,210305,98245,31,2,2,,0.5,7.15,0.93,,,,0,2,0,2,0",
      "11-04-2024,10:26,11-04-2024,210308,98250,31,2,2,,0.4,7.18,0.84,,,,0,2,0,2,0",
    ]);
  });

  it("julio 2025: IRCA exacto 85.7142 reportado como 85.71", () => {
    expect(filasDelMes(2025, 7)).toEqual([
      "16-07-2025,10:27,16-07-2025,275524,117385,31,2,2,,,7.52,2.07,,,,,,,,85.71",
      "16-07-2025,10:46,16-07-2025,275529,117389,31,2,2,,,7.57,2.04,,,,,,,,85.71",
    ]);
  });
});
