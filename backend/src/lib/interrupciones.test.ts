import { describe, expect, it } from "vitest";
import {
  CABECERA_CSV,
  ErrorInterrupcion,
  codigoDaneEmpresa,
  fechaParaCsv,
  generarCsvInterrupciones,
  nombreArchivoCsv,
  nushEmpresa,
  aniosParaSelector,
  parsearHoras,
  resumirPorMes,
  validarDatosInterrupcion,
} from "./interrupciones.js";
import { leerVolcadoSuspensiones } from "./interrupcionesVolcado.js";

const dia = (s: string) => new Date(`${s}T00:00:00.000Z`);

describe("archivo para el SUI", () => {
  it("usa la misma cabecera y el mismo formato de filas que la página anterior", () => {
    const csv = generarCsvInterrupciones(
      [
        { fecha: dia("2026-09-15"), tipo: 1, afectados: 3568, horas: 2 },
        { fecha: dia("2025-01-24"), tipo: 1, afectados: 3568, horas: "2.0" },
        { fecha: dia("2025-06-11"), tipo: 4, afectados: 43, horas: { toString: () => "9.9" } },
        { fecha: dia("2025-09-09"), tipo: 1, afectados: 43, horas: 1.5 },
      ],
      { codigoDane: "86001000", nush: "10161" }
    );
    expect(CABECERA_CSV).toBe("codigo_dane,nush,Fecha,Tipo,Afectados,Horas");
    expect(csv).toBe(
      [
        "codigo_dane,nush,Fecha,Tipo,Afectados,Horas",
        "86001000,10161,15-09-2026,1,3568,2.0",
        "86001000,10161,24-01-2025,1,3568,2.0",
        "86001000,10161,11-06-2025,4,43,9.9",
        "86001000,10161,09-09-2025,1,43,1.5",
        "",
      ].join("\n")
    );
    expect(csv.includes("\r")).toBe(false);
  });

  it("no corre la fecha por la zona horaria", () => {
    expect(fechaParaCsv(dia("2026-01-01"))).toBe("01-01-2026");
    expect(fechaParaCsv(dia("2025-12-31"))).toBe("31-12-2025");
  });

  it("arma el código DANE con departamento, municipio y centro poblado", () => {
    expect(codigoDaneEmpresa({ daneDepartamento: "86", daneMunicipio: "001", daneCentroPoblado: "000" })).toBe("86001000");
    expect(() => codigoDaneEmpresa({ daneDepartamento: "86", daneMunicipio: "", daneCentroPoblado: "" })).toThrow(ErrorInterrupcion);
    expect(() => codigoDaneEmpresa({ daneDepartamento: "8", daneMunicipio: "001", daneCentroPoblado: "000" })).toThrow(ErrorInterrupcion);
  });

  it("exige un NUSH numérico", () => {
    expect(nushEmpresa(" 10161 ")).toBe("10161");
    expect(() => nushEmpresa("")).toThrow(ErrorInterrupcion);
    expect(() => nushEmpresa("abc")).toThrow(ErrorInterrupcion);
  });

  it("nombra el archivo según el rango", () => {
    expect(nombreArchivoCsv("2026-01-01", "2026-01-31", "2026-11-04")).toBe("suspensiones_2026-01-01_2026-01-31.csv");
    expect(nombreArchivoCsv(undefined, undefined, "2026-11-04")).toBe("suspensiones_todas_2026-11-04.csv");
  });
});

describe("resumen por mes", () => {
  it("cuenta y suma las horas de cada mes, con los 12 meses siempre presentes", () => {
    const r = resumirPorMes([
      { fecha: dia("2026-01-05"), horas: 4 },
      { fecha: dia("2026-01-20"), horas: "2.5" },
      { fecha: dia("2026-09-09"), horas: { toString: () => "5.0" } },
      { fecha: dia("2026-12-31"), horas: 1.5 },
    ]);
    expect(r).toHaveLength(12);
    expect(r[0]).toEqual({ mes: 1, suspensiones: 2, horas: 6.5 });
    expect(r[1]).toEqual({ mes: 2, suspensiones: 0, horas: 0 });
    expect(r[8]).toEqual({ mes: 9, suspensiones: 1, horas: 5 });
    expect(r[11]).toEqual({ mes: 12, suspensiones: 1, horas: 1.5 });
  });

  it("el primer y el último día del mes caen en su mes (sin correrse por la zona horaria)", () => {
    const r = resumirPorMes([{ fecha: dia("2026-03-01"), horas: 1 }, { fecha: dia("2026-03-31"), horas: 1 }, { fecha: dia("2026-04-01"), horas: 1 }]);
    expect(r[2].suspensiones).toBe(2);
    expect(r[3].suspensiones).toBe(1);
  });

  it("suma horas con décimas sin dejar colas de punto flotante", () => {
    const r = resumirPorMes([{ fecha: dia("2026-02-01"), horas: 0.1 }, { fecha: dia("2026-02-02"), horas: 0.2 }]);
    expect(r[1].horas).toBe(0.3);
  });

  it("sin suspensiones devuelve todo en cero", () => {
    expect(resumirPorMes([]).every((m) => m.suspensiones === 0 && m.horas === 0)).toBe(true);
  });

  it("el selector de años va del más reciente al más antiguo e incluye siempre el actual", () => {
    expect(aniosParaSelector(dia("2025-01-24"), dia("2026-09-15"), 2026)).toEqual([2026, 2025]);
    expect(aniosParaSelector(null, null, 2026)).toEqual([2026]);
    expect(aniosParaSelector(dia("2024-05-01"), dia("2025-02-01"), 2026)).toEqual([2026, 2025, 2024]);
    expect(aniosParaSelector(dia("2026-01-01"), dia("2027-01-01"), 2026)).toEqual([2027, 2026]);
  });
});

describe("validación de una suspensión", () => {
  const base = { fecha: "2026-09-09", tipo: 1, horas: "5", barrioIds: [3, 5] };

  it("acepta una suspensión válida y calcula los afectados después, a partir de los barrios", () => {
    const d = validarDatosInterrupcion(base);
    expect(d.fecha.toISOString()).toBe("2026-09-09T00:00:00.000Z");
    expect(d.tipo).toBe(1);
    expect(d.horas).toBe(5);
    expect(d.afectados).toBeUndefined();
    expect(d.barrioIds).toEqual([3, 5]);
    expect(d.observaciones).toBeNull();
  });

  it("acepta coma decimal en las horas y afectados corregidos a mano", () => {
    const d = validarDatosInterrupcion({ ...base, horas: "1,5", afectados: "126", barrioIds: [], observaciones: "  Rotura en la bocatoma " });
    expect(d.horas).toBe(1.5);
    expect(d.afectados).toBe(126);
    expect(d.observaciones).toBe("Rotura en la bocatoma");
  });

  it("quita los barrios repetidos", () => {
    expect(validarDatosInterrupcion({ ...base, barrioIds: [3, 3, "5"] }).barrioIds).toEqual([3, 5]);
  });

  it("rechaza datos inválidos con un mensaje claro", () => {
    expect(() => validarDatosInterrupcion({ ...base, fecha: "2025-02-30" })).toThrow(/fecha/);
    expect(() => validarDatosInterrupcion({ ...base, fecha: "" })).toThrow(/fecha/);
    expect(() => validarDatosInterrupcion({ ...base, tipo: 6 })).toThrow(/tipo/);
    expect(() => validarDatosInterrupcion({ ...base, tipo: "x" })).toThrow(/tipo/);
    expect(() => validarDatosInterrupcion({ ...base, horas: "1.25" })).toThrow(/horas/i);
    expect(() => validarDatosInterrupcion({ ...base, horas: "0" })).toThrow(/horas/i);
    expect(() => validarDatosInterrupcion({ ...base, afectados: 0 })).toThrow(/al menos 1/);
    expect(() => validarDatosInterrupcion({ ...base, barrioIds: [], afectados: undefined })).toThrow(/barrio/);
    expect(() => validarDatosInterrupcion({ ...base, barrioIds: "3" })).toThrow(/lista/);
  });

  it("las horas llegan hasta 999.9", () => {
    expect(parsearHoras("24")).toBe(24);
    expect(parsearHoras("999.9")).toBe(999.9);
    expect(() => parsearHoras("1000")).toThrow(ErrorInterrupcion);
  });
});

describe("volcado de la página anterior", () => {
  const sql = `
CREATE TABLE \`suspensiones\` (
  \`id_suspension\` int(11) NOT NULL
);
INSERT INTO \`suspensiones\` (\`id_suspension\`, \`codigo_dane\`, \`nush\`, \`fecha\`, \`tipo\`, \`afectados\`, \`horas\`) VALUES
(1, 86001000, 10161, '2025-01-24', 1, 3568, 2.0),
(2, 86001000, 10161, '2025-02-12', 1, 403, 3.0),
(26, 86001000, 10161, '2025-06-11', 1, 622, 9.9);

INSERT INTO \`usuarios\` (\`id\`, \`username\`, \`password\`) VALUES
(1, 'alguien', '$2y$10$hashquenosedebeleer');
`;

  it("lee solo la tabla de suspensiones", () => {
    const filas = leerVolcadoSuspensiones(sql);
    expect(filas).toEqual([
      { idLegado: 1, codigoDane: "86001000", nush: "10161", fecha: "2025-01-24", tipo: 1, afectados: 3568, horas: 2 },
      { idLegado: 2, codigoDane: "86001000", nush: "10161", fecha: "2025-02-12", tipo: 1, afectados: 403, horas: 3 },
      { idLegado: 26, codigoDane: "86001000", nush: "10161", fecha: "2025-06-11", tipo: 1, afectados: 622, horas: 9.9 },
    ]);
  });

  it("avisa si el archivo no es el esperado", () => {
    expect(() => leerVolcadoSuspensiones("SELECT 1;")).toThrow(/suspensiones/);
    expect(() =>
      leerVolcadoSuspensiones("INSERT INTO `suspensiones` (`id_suspension`, `fecha`) VALUES (1, '2025-01-01');")
    ).toThrow(/columna/);
  });
});
