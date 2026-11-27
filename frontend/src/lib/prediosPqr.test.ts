import { describe, it, expect } from "vitest";
import { describirPredio, prediosDePqr, puedeVerPredios } from "./prediosPqr";

const predio = (id: number, codigo: string) => ({ id, codigo, direccion: "Calle 1", barrioCat: { nombre: "Centro" } });
const tercero = (suscriptores?: ReturnType<typeof predio>[]) => ({
  id: 1,
  tipoDocumento: "CC",
  numeroDocumento: "1",
  nombre: "Ana",
  email: null,
  telefono: null,
  suscriptores,
});

describe("prediosDePqr", () => {
  it("si la PQR está ligada a un predio, ese es el único (aunque el tercero tenga más)", () => {
    const p = { suscriptor: { ...predio(5, "500"), nombre: "Ana" }, tercero: tercero([predio(6, "600"), predio(7, "700")]) };
    expect(prediosDePqr(p).map((x) => x.id)).toEqual([5]);
  });

  it("sin predio, los del tercero", () => {
    expect(prediosDePqr({ suscriptor: null, tercero: tercero([predio(6, "600"), predio(7, "700")]) }).map((x) => x.id)).toEqual([6, 7]);
  });

  it("sin predio ni tercero (o tercero sin predios), ninguno", () => {
    expect(prediosDePqr({ suscriptor: null, tercero: null })).toEqual([]);
    expect(prediosDePqr({ suscriptor: null, tercero: tercero() })).toEqual([]);
  });
});

describe("describirPredio y puedeVerPredios", () => {
  it("describe el predio con NUID, dirección y barrio", () => {
    expect(describirPredio(predio(1, "123"))).toBe("NUID 123 — Calle 1 (Centro)");
    expect(describirPredio({ id: 1, codigo: "9", direccion: null, barrioCat: null })).toBe("NUID 9 — sin dirección");
  });

  it("solo con permiso de ver suscriptores", () => {
    expect(puedeVerPredios(["pqrs_ver"])).toBe(false);
    expect(puedeVerPredios(["pqrs_ver", "suscriptores_ver"])).toBe(true);
    expect(puedeVerPredios(["suscriptores_avanzado"])).toBe(true);
    expect(puedeVerPredios(undefined)).toBe(false);
  });
});
