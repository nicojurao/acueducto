import { describe, it, expect } from "vitest";
import { validarNuevoSuscriptor } from "./nuevoSuscriptor";

function datos(body: Record<string, unknown>) {
  const r = validarNuevoSuscriptor(body);
  if ("error" in r) throw new Error(`se esperaba válido y dio: ${r.error}`);
  return r.datos;
}
function error(body: Record<string, unknown>) {
  const r = validarNuevoSuscriptor(body);
  return "error" in r ? r.error : null;
}

describe("validarNuevoSuscriptor", () => {
  it("acepta lo mínimo (NUID y nombre) con los servicios por defecto", () => {
    const d = datos({ codigo: " 25 ", nombre: "  Ana   María Pérez " });
    expect(d.codigo).toBe("25");
    expect(d.nombre).toBe("Ana María Pérez");
    expect(d.tipoDocumento).toBe("CC");
    expect(d.tieneAcueducto).toBe(true);
    expect(d.tieneAlcantarillado).toBe(true);
    expect(d.barrioId).toBeNull();
    expect(d.numeroDocumento).toBeNull();
  });

  it("exige NUID, y que no tenga espacios ni símbolos", () => {
    expect(error({ nombre: "Ana" })).toMatch(/Falta el NUID/);
    expect(error({ codigo: "12 34", nombre: "Ana" })).toMatch(/solo puede tener letras, números y guiones/);
    expect(error({ codigo: "A-12", nombre: "Ana" })).toBeNull();
  });

  it("exige el nombre salvo que el titular se pueda encontrar (documento o tercero elegido)", () => {
    expect(error({ codigo: "1" })).toMatch(/Falta el nombre del titular/);
    expect(datos({ codigo: "1", numeroDocumento: "1123456" }).nombre).toBe("");
    expect(datos({ codigo: "1", terceroId: "7" }).terceroId).toBe(7);
    expect(error({ codigo: "1", terceroId: "abc" })).toMatch(/titular elegido no es válido/);
  });

  it("quita puntos y espacios del documento para encontrar al mismo tercero", () => {
    expect(datos({ codigo: "1", nombre: "Ana", numeroDocumento: "1.123.456" }).numeroDocumento).toBe("1123456");
    expect(datos({ codigo: "1", nombre: "Empresa", tipoDocumento: "NIT", numeroDocumento: "900 123 456-7" }).numeroDocumento).toBe(
      "900123456-7"
    );
    expect(error({ codigo: "1", nombre: "Ana", numeroDocumento: "12" })).toMatch(/entre 3 y 20/);
    expect(error({ codigo: "1", nombre: "Ana", tipoDocumento: "XX" })).toMatch(/Tipo de documento inválido/);
  });

  it("revisa correo, Número Predial y que tenga al menos un servicio", () => {
    expect(error({ codigo: "1", nombre: "Ana", email: "ana@" })).toMatch(/correo/);
    expect(error({ codigo: "1", nombre: "Ana", numeroPredialNacional: "123" })).toMatch(/30 dígitos/);
    expect(datos({ codigo: "1", nombre: "Ana", numeroPredialNacional: "8600 1010 0000 0000 0000 0000 0000 00" }).numeroPredialNacional).toBe(
      "860010100000000000000000000000"
    );
    expect(error({ codigo: "1", nombre: "Ana", tieneAcueducto: false, tieneAlcantarillado: false })).toMatch(/al menos un servicio/);
    expect(datos({ codigo: "1", nombre: "Ana", tieneAlcantarillado: false }).tieneAlcantarillado).toBe(false);
  });

  it("barrio y estrato vacíos quedan sin asignar; un id raro es error", () => {
    expect(datos({ codigo: "1", nombre: "Ana", barrioId: "", estratoId: null }).barrioId).toBeNull();
    expect(datos({ codigo: "1", nombre: "Ana", barrioId: "3" }).barrioId).toBe(3);
    expect(error({ codigo: "1", nombre: "Ana", barrioId: "-2" })).toMatch(/barrio/);
  });
});
