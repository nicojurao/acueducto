import { describe, it, expect } from "vitest";
import { normalizarBusqueda, palabrasDeBusqueda, coincideConTodas } from "./busquedaTexto";

const NOMBRE = "MARÍA FERNANDA GÓMEZ PÉREZ";
const busca = (texto: string, campos: Array<string | null | undefined> = [NOMBRE, "1234", "R05-12"]) =>
  coincideConTodas(campos, palabrasDeBusqueda(texto));

describe("normalizarBusqueda", () => {
  it("quita tildes y pasa a minúsculas", () => {
    expect(normalizarBusqueda("GÓMEZ Pérez ÁÉÍÓÚ ü")).toBe("gomez perez aeiou u");
  });
  it("la ñ se trata como n", () => {
    expect(normalizarBusqueda("PEÑA")).toBe("pena");
  });
});

describe("palabrasDeBusqueda", () => {
  it("separa por espacios, ignora los sobrantes y las comas", () => {
    expect(palabrasDeBusqueda("  Gómez,   María ;Pérez ")).toEqual(["gomez", "maria", "perez"]);
  });
  it("texto vacío o solo espacios no da palabras", () => {
    expect(palabrasDeBusqueda("")).toEqual([]);
    expect(palabrasDeBusqueda("   ")).toEqual([]);
  });
});

describe("coincideConTodas — nombres de 2 nombres y 2 apellidos", () => {
  it("en el orden del registro", () => {
    expect(busca("maria fernanda gomez perez")).toBe(true);
  });
  it("apellido primero y luego el nombre", () => {
    expect(busca("gomez maria")).toBe(true);
    expect(busca("perez fernanda")).toBe(true);
  });
  it("primer nombre y primer apellido", () => {
    expect(busca("maria gomez")).toBe(true);
  });
  it("segundo nombre y primer apellido", () => {
    expect(busca("fernanda gomez")).toBe(true);
  });
  it("todo desordenado", () => {
    expect(busca("perez maria gomez fernanda")).toBe(true);
  });
  it("formato «Apellido, Nombre»", () => {
    expect(busca("Gómez, María")).toBe(true);
  });
  it("con o sin tildes, en cualquiera de los dos lados", () => {
    expect(busca("MARIA GOMEZ")).toBe(true);
    expect(busca("maría gómez")).toBe(true);
    expect(coincideConTodas(["Maria Gomez"], palabrasDeBusqueda("MARÍA GÓMEZ"))).toBe(true);
  });
  it("la ñ se encuentra escribiendo n y viceversa", () => {
    expect(coincideConTodas(["JOSÉ PEÑA"], palabrasDeBusqueda("jose pena"))).toBe(true);
    expect(coincideConTodas(["JOSE PENA"], palabrasDeBusqueda("peña"))).toBe(true);
  });
  it("una palabra parcial también sirve (como antes)", () => {
    expect(busca("fern gom")).toBe(true);
  });
  it("si UNA palabra no está, no aparece", () => {
    expect(busca("maria rodriguez")).toBe(false);
    expect(busca("gomez zzz")).toBe(false);
  });
});

describe("coincideConTodas — otros campos", () => {
  it("encuentra por NUID o ruta, y mezclando con el nombre", () => {
    expect(busca("1234")).toBe(true);
    expect(busca("r05-12")).toBe(true);
    expect(busca("gomez 1234")).toBe(true);
  });
  it("campos vacíos o nulos no rompen", () => {
    expect(coincideConTodas([null, undefined, "", "PEDRO"], palabrasDeBusqueda("pedro"))).toBe(true);
    expect(coincideConTodas([null], palabrasDeBusqueda("pedro"))).toBe(false);
  });
  it("sin palabras no filtra nada", () => {
    expect(coincideConTodas([NOMBRE], [])).toBe(true);
  });
});
