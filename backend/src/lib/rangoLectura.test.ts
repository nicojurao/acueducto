import { describe, it, expect } from "vitest";
import { errorDeRangoLectura } from "./rangoLectura";

const mes = (anio: number, m: number) => new Date(Date.UTC(anio, m - 1, 1));

describe("errorDeRangoLectura", () => {
  it("acepta una lectura igual o mayor que la anterior", () => {
    expect(errorDeRangoLectura(33788, { valor: 33788, periodo: mes(2026, 10) }, null)).toBeNull();
    expect(errorDeRangoLectura(34928, { valor: 33788, periodo: mes(2026, 10) }, null)).toBeNull();
  });

  it("rechaza una lectura menor que la del periodo anterior (caso NUID 1571)", () => {
    const error = errorDeRangoLectura(4928, { valor: 33788, periodo: mes(2026, 10) }, null);
    expect(error).toContain("no puede ser menor que la anterior");
    expect(error).toContain("33.788");
    expect(error).toContain("octubre de 2026");
    expect(error).toContain("novedad");
  });

  it("si no hay lectura anterior, la base es la lectura inicial del medidor", () => {
    expect(errorDeRangoLectura(0, { valor: 1, periodo: null }, null)).toContain("lectura inicial del medidor");
    expect(errorDeRangoLectura(1, { valor: 1, periodo: null }, null)).toBeNull();
  });

  it("al capturar un mes viejo, no puede pasar la lectura del mes siguiente ya registrada", () => {
    const anterior = { valor: 100, periodo: mes(2026, 8) };
    const siguiente = { valor: 150, periodo: mes(2026, 10) };
    expect(errorDeRangoLectura(150, anterior, siguiente)).toBeNull();
    expect(errorDeRangoLectura(151, anterior, siguiente)).toContain("no puede ser mayor que la de octubre de 2026");
  });

  it("rechaza valores que no son números o negativos", () => {
    expect(errorDeRangoLectura(Number("abc"), null, null)).toContain("igual o mayor que cero");
    expect(errorDeRangoLectura(-1, null, null)).toContain("igual o mayor que cero");
    expect(errorDeRangoLectura(0, null, null)).toBeNull();
  });
});
