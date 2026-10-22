import { describe, expect, it } from "vitest";
import {
  ENCABEZADO_CSV_SUI,
  ErrorExportacionSui,
  fechaSui,
  generarCsvSui,
  nombreArchivoSui,
  numeroSui,
  type ConfigCsvSui,
  type MuestraParaCsv,
} from "./csvSui.js";
import { HISTORICO_2025, type FilaHistorica } from "./historico.js";

const CONFIG: ConfigCsvSui = { codigoLaboratorio: 31, tipoMuestra: 2, clasificacionMuestra: 2, tecnicaColiformes: 2, tecnicaEcoli: 2 };

// Escrito a mano a partir del formato oficial (NO se importa de csvSui.ts) para que un error de
// tipeo en el encabezado de producción haga fallar la prueba.
const ENCABEZADO =
  "FECHA DE TOMA DE MUESTRA,HORA DE TOMA DE MUESTRA,FECHA DE ENTREGA AL LABORATORIO,CODIGO DE LA MUESTRA,NSPM," +
  "CODIGO DEL LABORATORIO,TIPO DE MUESTRA,CLASIFICACION DE LA MUESTRA,COLOR APARENTE,TURBIEDAD,Ph," +
  "CLORO RESIDUAL LIBRE O RESIDUAL DEL DESINFECTANTE UTILIZADO,DUREZA TOTAL,HIERRO TOTAL,CLORUROS,COLIFORMES TOTALES," +
  "TECNICAS EMPLEADAS PARA LA DETERMINACION DE LOS COLIFORMES TOTALES,ESCHERICHIA COLI," +
  "TECNICA EMPLEADA PARA LA DETERMINACION DE LAS ESCHERICHIA COLI,RESULTADOS DEL IRCA POR MUESTRA";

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

const delMes = (mes: number) => HISTORICO_2025.filter((f) => Number(f.fecha.slice(5, 7)) === mes).map(aMuestra);
const lineas = (csv: Buffer) => csv.toString("utf8").replace(/^﻿/, "").split("\r\n");

describe("generarCsvSui — criterio de terminado (julio 2025)", () => {
  it("es idéntico byte a byte al archivo reportado", () => {
    const esperado = Buffer.from(
      "﻿" +
        ENCABEZADO +
        "\r\n" +
        "16-07-2025,10:27,16-07-2025,275524,117385,31,2,2,,,7.52,2.07,,,,,,,,85.71\r\n" +
        "16-07-2025,10:46,16-07-2025,275529,117389,31,2,2,,,7.57,2.04,,,,,,,,85.71\r\n",
      "utf8"
    );
    const generado = generarCsvSui(delMes(7), CONFIG);
    expect(generado.equals(esperado)).toBe(true);
  });
});

describe("generarCsvSui — formato", () => {
  const csv = generarCsvSui(delMes(1), CONFIG);

  it("empieza con el BOM de UTF-8", () => {
    expect([...csv.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  });

  it("usa CRLF en todas partes y termina con salto de línea", () => {
    const texto = csv.toString("utf8");
    expect(texto.endsWith("\r\n")).toBe(true);
    // ningún LF suelto: todo "\n" va precedido de "\r"
    expect(texto.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
  });

  it("el encabezado exportado es el oficial (20 columnas)", () => {
    expect(ENCABEZADO_CSV_SUI.join(",")).toBe(ENCABEZADO);
    expect(ENCABEZADO_CSV_SUI).toHaveLength(20);
    expect(lineas(csv)[0]).toBe(ENCABEZADO);
  });

  it("reproduce la fila de ejemplo de enero (con coliformes y E. coli = 0)", () => {
    expect(lineas(csv)[1]).toBe("22-01-2025,08:40,22-01-2025,252215,117385,31,2,2,,,7.25,1.41,,,,0,2,0,2,0");
  });

  it("todas las filas del año tienen 20 columnas", () => {
    for (let mes = 1; mes <= 12; mes++) {
      const filasMes = delMes(mes);
      if (filasMes.length === 0) continue;
      const [, ...filas] = lineas(generarCsvSui(filasMes, CONFIG)).filter((l) => l !== "");
      expect(filas).toHaveLength(filasMes.length);
      for (const fila of filas) expect(fila.split(",")).toHaveLength(20);
    }
  });

  it("quita los ceros sobrantes (0.90 → 0.9, 1.0 → 1) y no cuela el IRCA como %", () => {
    const octubre = lineas(generarCsvSui(delMes(10), CONFIG));
    expect(octubre[1]).toBe("16-10-2025,09:26,16-10-2025,290274,117385,31,2,2,,1,7.27,1.49,,,,0,2,0,2,0");
    expect(octubre[2]).toBe("16-10-2025,09:50,16-10-2025,290282,117389,31,2,2,,0.9,7.12,1.43,,,,0,2,0,2,0");
    const abril = lineas(generarCsvSui(delMes(4), CONFIG));
    expect(abril[1]).toBe("29-04-2025,10:13,29-04-2025,51,117385,31,2,2,,,7.01,0.9,,,,,,,,0");
  });

  it("deja vacíos coliformes/E. coli y sus técnicas cuando no hubo análisis microbiológico", () => {
    const fila = lineas(generarCsvSui(delMes(8), CONFIG))[1].split(",");
    expect(fila.slice(15, 19)).toEqual(["", "", "", ""]);
  });

  it("ordena por fecha y hora de toma aunque lleguen desordenadas", () => {
    const desordenadas = [...delMes(1)].reverse();
    const filas = lineas(generarCsvSui(desordenadas, CONFIG)).slice(1, 4);
    expect(filas.map((f) => f.split(",")[1])).toEqual(["08:40", "09:17", "09:39"]);
  });

  it("usa la configuración para las columnas fijas", () => {
    const otra: ConfigCsvSui = { codigoLaboratorio: 40, tipoMuestra: 1, clasificacionMuestra: 3, tecnicaColiformes: 5, tecnicaEcoli: 6 };
    const fila = lineas(generarCsvSui(delMes(1), otra))[1].split(",");
    expect(fila.slice(5, 8)).toEqual(["40", "1", "3"]);
    expect(fila[16]).toBe("5");
    expect(fila[18]).toBe("6");
  });

  it("el código de laboratorio de la muestra gana sobre el de la configuración (solo en esa fila)", () => {
    const m = delMes(1);
    m[1].codigoLaboratorio = 186;
    const filas = lineas(generarCsvSui(m, CONFIG)).slice(1, 4).map((f) => f.split(",")[5]);
    expect(filas).toEqual(["31", "186", "31"]);
  });
});

describe("generarCsvSui — validaciones", () => {
  it("no genera el archivo si falta la hora de toma, y lista todas las muestras con problema", () => {
    const m = delMes(7);
    m[0].horaToma = null;
    m[1].horaToma = "10:75";
    try {
      generarCsvSui(m, CONFIG);
      throw new Error("debió lanzar");
    } catch (e) {
      expect(e).toBeInstanceOf(ErrorExportacionSui);
      const errores = (e as ErrorExportacionSui).errores;
      expect(errores.map((x) => [x.codigoMuestra, x.campo])).toEqual([
        ["275524", "horaToma"],
        ["275529", "horaToma"],
      ]);
    }
  });

  it("exige fecha de entrega al laboratorio, pH, cloro e IRCA", () => {
    const m = delMes(7)[0];
    m.fechaRecepcion = null;
    m.ph = null;
    m.cloroResidual = "";
    m.irca = undefined;
    expect(() => generarCsvSui([m], CONFIG)).toThrowError(ErrorExportacionSui);
    try {
      generarCsvSui([m], CONFIG);
    } catch (e) {
      expect((e as ErrorExportacionSui).errores.map((x) => x.campo)).toEqual(["fechaRecepcion", "ph", "cloroResidual", "irca"]);
    }
  });

  it("un mes sin muestras produce solo el encabezado", () => {
    expect(lineas(generarCsvSui([], CONFIG)).filter((l) => l !== "")).toEqual([ENCABEZADO]);
  });
});

describe("numeroSui", () => {
  it("quita ceros sobrantes y respeta valores enteros", () => {
    expect(numeroSui("0.90")).toBe("0.9");
    expect(numeroSui("1.00")).toBe("1");
    expect(numeroSui("7.50")).toBe("7.5");
    expect(numeroSui(0)).toBe("0");
    expect(numeroSui("0.00")).toBe("0");
    expect(numeroSui(100)).toBe("100");
  });

  it("acepta coma decimal", () => {
    expect(numeroSui("7,25")).toBe("7.25");
  });

  it("redondea a 2 decimales (mitad hacia arriba) cuando se pide", () => {
    expect(numeroSui("85.7142", 2)).toBe("85.71");
    expect(numeroSui("85.7150", 2)).toBe("85.72");
    expect(numeroSui("0.125", 2)).toBe("0.13");
    expect(numeroSui("0", 2)).toBe("0");
    expect(numeroSui("14.999", 2)).toBe("15");
  });

  it("devuelve vacío para null, undefined y cadena vacía", () => {
    expect(numeroSui(null)).toBe("");
    expect(numeroSui(undefined)).toBe("");
    expect(numeroSui("  ")).toBe("");
  });

  it("rechaza texto que no es un número", () => {
    expect(() => numeroSui("No determinado")).toThrow();
  });
});

describe("fechaSui y nombreArchivoSui", () => {
  it("formatea DD-MM-AAAA sin correr el día por la zona horaria", () => {
    expect(fechaSui(new Date("2025-07-16T00:00:00.000Z"))).toBe("16-07-2025");
    expect(fechaSui(new Date("2025-01-01T00:00:00.000Z"))).toBe("01-01-2025");
  });

  it("arma el nombre del archivo con el mes en número y en mayúsculas", () => {
    expect(nombreArchivoSui(2025, 7)).toBe("7. JULIO CALIDAD AGUA BASICAS - RANGO 2 - 2025.csv");
    expect(nombreArchivoSui(2025, 10)).toBe("10. OCTUBRE CALIDAD AGUA BASICAS - RANGO 2 - 2025.csv");
    expect(nombreArchivoSui(2026, 1)).toBe("1. ENERO CALIDAD AGUA BASICAS - RANGO 2 - 2026.csv");
    expect(() => nombreArchivoSui(2025, 13)).toThrow();
  });
});
