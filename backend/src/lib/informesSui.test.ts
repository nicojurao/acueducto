import { describe, it, expect } from "vitest";
import {
  ErrorInformeSui,
  calcularContinuidad,
  clasificarAbastecidos,
  dondeAbastecidoAlCierre,
  dondeAbastecidoAltaDelMes,
  mesSinHistorial,
  mesesDelRango,
  observacionesDelMes,
  diasDelMes,
  horasDelMes,
  mesTerminado,
  rangoDelMes,
  validarAnioMes,
} from "./informesSui";

describe("meses y horas", () => {
  it("cuenta los días de cada mes, también febrero bisiesto", () => {
    expect(diasDelMes(2026, 11)).toBe(30);
    expect(diasDelMes(2026, 12)).toBe(31);
    expect(diasDelMes(2026, 2)).toBe(28);
    expect(diasDelMes(2028, 2)).toBe(29);
  });

  it("horas del mes = días × 24", () => {
    expect(horasDelMes(2026, 11)).toBe(720);
    expect(horasDelMes(2026, 12)).toBe(744);
    expect(horasDelMes(2028, 2)).toBe(696);
  });

  it("el rango del mes va del primer al último día (medianoche UTC)", () => {
    const r = rangoDelMes(2026, 11);
    expect(r.desde.toISOString()).toBe("2026-11-01T00:00:00.000Z");
    expect(r.hasta.toISOString()).toBe("2026-11-30T00:00:00.000Z");
  });

  it("el mes termina a la medianoche de Colombia (UTC-5)", () => {
    expect(mesTerminado(2026, 11, new Date("2026-12-01T04:59:00Z"))).toBe(false);
    expect(mesTerminado(2026, 11, new Date("2026-12-01T05:00:00Z"))).toBe(true);
    expect(mesTerminado(2026, 12, new Date("2026-12-11T12:00:00Z"))).toBe(false);
    expect(mesTerminado(2026, 12, new Date("2027-01-01T05:00:00Z"))).toBe(true);
  });

  it("valida el año y el mes", () => {
    expect(validarAnioMes("2026", "11")).toEqual({ anio: 2026, mes: 11 });
    expect(() => validarAnioMes("2026", "13")).toThrow(ErrorInformeSui);
    expect(() => validarAnioMes("2026", "0")).toThrow(/mes/);
    expect(() => validarAnioMes("abc", "5")).toThrow(/año/);
    expect(() => validarAnioMes(undefined, undefined)).toThrow(ErrorInformeSui);
  });
});

describe("clasificarAbastecidos", () => {
  const grupos = [
    { codigo: "1", etiqueta: "Bajo - Bajo", cantidad: 2140 },
    { codigo: "2", etiqueta: "Bajo", cantidad: 1343 },
    { codigo: "3", etiqueta: "Medio - Bajo", cantidad: 242 },
    { codigo: "4", etiqueta: "Medio", cantidad: 0 },
    { codigo: "11", etiqueta: "Comercial", cantidad: 105 },
    { codigo: "12", etiqueta: "Oficial", cantidad: 21 },
  ];

  it("estratos 1 a 4 son residenciales; comercial y oficial, no residenciales", () => {
    const r = clasificarAbastecidos(grupos);
    expect(r.residenciales).toBe(2140 + 1343 + 242);
    expect(r.noResidenciales).toBe(126);
    expect(r.sinEstrato).toBe(0);
  });

  it("los estratos 5 y 6 también son residenciales", () => {
    const r = clasificarAbastecidos([...grupos, { codigo: "5", etiqueta: "Medio - Alto", cantidad: 3 }, { codigo: "6", etiqueta: "Alto", cantidad: 2 }]);
    expect(r.residenciales).toBe(3725 + 5);
  });

  it("los códigos de texto del catálogo nuevo (Comercial, Oficial) cuentan como no residenciales", () => {
    const r = clasificarAbastecidos([
      { codigo: "1", etiqueta: "Bajo - Bajo", cantidad: 10 },
      { codigo: "Comercial", etiqueta: "Comercial", cantidad: 4 },
      { codigo: "Oficial", etiqueta: "Oficial", cantidad: 1 },
    ]);
    expect(r).toMatchObject({ residenciales: 10, noResidenciales: 5 });
  });

  it("quien no tiene estrato se cuenta aparte y no suma a ninguno", () => {
    const r = clasificarAbastecidos([...grupos, { codigo: null, etiqueta: null, cantidad: 7 }]);
    expect(r.sinEstrato).toBe(7);
    expect(r.residenciales).toBe(3725);
    expect(r.noResidenciales).toBe(126);
  });

  it("deja el detalle ordenado: residenciales por código y luego los no residenciales", () => {
    const r = clasificarAbastecidos([grupos[5], grupos[4], grupos[2], grupos[0], grupos[1], grupos[3]]);
    expect(r.porEstrato.map((f) => f.codigo)).toEqual(["1", "2", "3", "4", "11", "12"]);
    expect(r.porEstrato[0].uso).toBe("residencial");
    expect(r.porEstrato[4].uso).toBe("no_residencial");
  });
});

describe("calcularContinuidad", () => {
  it("horas abastecidas = horas del mes − horas de suspensión", () => {
    expect(calcularContinuidad(2026, 7, 30)).toEqual({ horasMes: 744, horasSuspension: 30, horasAbastecidas: 714, excedido: false });
    expect(calcularContinuidad(2026, 9, 7)).toMatchObject({ horasMes: 720, horasAbastecidas: 713 });
  });

  it("un mes sin suspensiones se abasteció todas las horas", () => {
    expect(calcularContinuidad(2026, 10, 0)).toMatchObject({ horasMes: 744, horasAbastecidas: 744, excedido: false });
  });

  it("redondea a un decimal sin arrastrar errores de punto flotante", () => {
    expect(calcularContinuidad(2026, 11, 0.1 + 0.2).horasSuspension).toBe(0.3);
    expect(calcularContinuidad(2026, 11, 0.1 + 0.2).horasAbastecidas).toBe(719.7);
  });

  it("si las suspensiones suman más que el mes, avisa y deja 0 horas abastecidas", () => {
    expect(calcularContinuidad(2026, 2, 700)).toMatchObject({ horasAbastecidas: 0, excedido: true });
  });
});

describe("abastecidos al cierre de un mes (fecha de alta)", () => {
  it("cuenta a quien no tiene fecha de alta (ya existía) y a quien se hizo suscriptor hasta el último día del mes", () => {
    const donde = dondeAbastecidoAlCierre(2026, 11);
    expect(donde).toMatchObject({ estadoPredio: "activo", tieneAcueducto: true });
    expect(donde.OR).toEqual([{ fechaAlta: null }, { fechaAlta: { lte: new Date("2026-11-30T00:00:00.000Z") } }]);
  });

  it("febrero bisiesto cierra el día 29", () => {
    expect(dondeAbastecidoAlCierre(2028, 2).OR).toEqual([{ fechaAlta: null }, { fechaAlta: { lte: new Date("2028-02-29T00:00:00.000Z") } }]);
  });

  it("las altas del mes van del primer al último día del mes", () => {
    expect(dondeAbastecidoAltaDelMes(2026, 12)).toMatchObject({
      estadoPredio: "activo",
      fechaAlta: { gte: new Date("2026-12-01T00:00:00.000Z"), lte: new Date("2026-12-31T00:00:00.000Z") },
    });
  });
});

describe("mesSinHistorial", () => {
  it("los meses anteriores a la primera alta registrada no tienen historial", () => {
    expect(mesSinHistorial(2025, 6, "2025-07-29")).toBe(true);
    expect(mesSinHistorial(2024, 12, "2025-07-29")).toBe(true);
  });

  it("el mes de la primera alta y los siguientes sí", () => {
    expect(mesSinHistorial(2025, 7, "2025-07-29")).toBe(false);
    expect(mesSinHistorial(2026, 11, "2025-07-29")).toBe(false);
  });

  it("sin ninguna alta registrada todos los meses carecen de historial", () => {
    expect(mesSinHistorial(2026, 11, null)).toBe(true);
  });
});

describe("mesesDelRango (Excel de varios meses)", () => {
  const hoy = new Date("2026-12-15T12:00:00Z");

  it("devuelve cada mes, incluidos los extremos, cruzando de año", () => {
    expect(mesesDelRango("2025-11", "2026-02", hoy)).toEqual([
      { anio: 2025, mes: 11 },
      { anio: 2025, mes: 12 },
      { anio: 2026, mes: 1 },
      { anio: 2026, mes: 2 },
    ]);
    expect(mesesDelRango("2026-07", "2026-07", hoy)).toEqual([{ anio: 2026, mes: 7 }]);
  });

  it("el mes en curso se permite; uno que no ha empezado no", () => {
    expect(mesesDelRango("2026-11", "2026-12", hoy)).toHaveLength(2);
    expect(() => mesesDelRango("2026-11", "2027-01", hoy)).toThrow(ErrorInformeSui);
    // El 1 de enero a las 03:00 UTC todavía es 31 de diciembre en Colombia: enero no ha empezado.
    expect(() => mesesDelRango("2026-12", "2027-01", new Date("2027-01-01T03:00:00Z"))).toThrow(ErrorInformeSui);
  });

  it("rechaza rangos al revés, demasiado largos o mal escritos", () => {
    expect(() => mesesDelRango("2026-05", "2026-04", hoy)).toThrow(/posterior/);
    expect(() => mesesDelRango("2019-01", "2026-12", hoy)).toThrow(/72 meses/);
    expect(mesesDelRango("2021-01", "2026-12", hoy)).toHaveLength(72);
    for (const malo of [undefined, "", "2026", "2026-13", "2026-1", "enero", ["2026-01"]]) {
      expect(() => mesesDelRango(malo, "2026-02", hoy), String(malo)).toThrow(ErrorInformeSui);
    }
  });
});

describe("observacionesDelMes", () => {
  const limpio = { sinHistorial: false, mesTerminado: true, sinEstrato: 0, excedido: false };

  it("un mes normal no lleva observaciones", () => {
    expect(observacionesDelMes(limpio)).toBe("");
  });

  it("junta todo lo que haya que saber", () => {
    expect(observacionesDelMes({ sinHistorial: true, mesTerminado: false, sinEstrato: 2, excedido: true })).toBe(
      "Sin historial de altas: cifra de la carga inicial · El mes todavía no termina · 2 sin estrato (no se cuentan) · Las suspensiones suman más horas que el mes"
    );
  });
});
