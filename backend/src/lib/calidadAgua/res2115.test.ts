import { describe, expect, it } from "vitest";
import { ircaMensual, nivelRiesgoIrca, noConformidades } from "./res2115.js";

describe("noConformidades", () => {
  it("no marca nada cuando todo está dentro de la norma (incluidos los límites exactos)", () => {
    expect(noConformidades({ ph: "6.5", cloroResidual: "0.3", turbiedad: "2", coliformesTotales: 0, eColi: 0 })).toEqual([]);
    expect(noConformidades({ ph: "9.0", cloroResidual: "2.0" })).toEqual([]);
  });

  it("marca el cloro de julio 2025 (2.07 > 2.0)", () => {
    const nc = noConformidades({ ph: "7.52", cloroResidual: "2.07" });
    expect(nc).toHaveLength(1);
    expect(nc[0]).toMatchObject({ parametro: "cloroResidual", nombre: "Cloro residual libre", valor: "2.07" });
  });

  it("marca pH, cloro bajo, turbiedad y microbiología fuera de norma", () => {
    const nc = noConformidades({ ph: "6.4", cloroResidual: "0.29", turbiedad: "2.01", coliformesTotales: 1, eColi: 3 });
    expect(nc.map((n) => n.parametro)).toEqual(["ph", "cloroResidual", "turbiedad", "coliformesTotales", "eColi"]);
    expect(noConformidades({ ph: "9.01" }).map((n) => n.parametro)).toEqual(["ph"]);
  });

  it("ignora los parámetros que no se analizaron (null / vacío)", () => {
    expect(noConformidades({ ph: null, cloroResidual: undefined, turbiedad: "", coliformesTotales: null })).toEqual([]);
  });

  it("acepta coma decimal", () => {
    expect(noConformidades({ cloroResidual: "2,07" }).map((n) => n.parametro)).toEqual(["cloroResidual"]);
  });
});

describe("nivelRiesgoIrca (Res. 2115 Art. 15)", () => {
  it.each([
    ["0", "sin_riesgo"],
    ["5", "sin_riesgo"],
    ["5.01", "bajo"],
    ["14", "bajo"],
    ["14.01", "medio"],
    ["35", "medio"],
    ["35.01", "alto"],
    ["80", "alto"],
    ["80.01", "inviable"],
    ["85.7142", "inviable"],
    ["100", "inviable"],
  ])("IRCA %s → %s", (irca, nivel) => {
    expect(nivelRiesgoIrca(irca)).toBe(nivel);
  });
});

describe("ircaMensual (Res. 2115 Art. 14)", () => {
  it("promedia las muestras del mes y redondea a 2 decimales", () => {
    expect(ircaMensual(["85.7142", "85.7142"])).toBe("85.71");
    expect(ircaMensual(["0", "85.7142"])).toBe("42.86");
    expect(ircaMensual(["0", "0", "0"])).toBe("0");
  });

  it("ignora las muestras sin IRCA y devuelve null si no queda ninguna", () => {
    expect(ircaMensual(["10", null, undefined, ""])).toBe("10");
    expect(ircaMensual([])).toBeNull();
    expect(ircaMensual([null])).toBeNull();
  });
});
