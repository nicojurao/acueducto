import { describe, it, expect } from "vitest";
import { evaluarSeguridad } from "./mapeo";
import { filaAPredio } from "./conexion";

const base = { leidos: 4342, enFluvi: 4341, cambios: 3, nuevos: 1, origen: "automatica" as const };

describe("evaluarSeguridad (cuándo NO aplicar una sincronización)", () => {
  it("una corrida normal con pocos cambios es segura", () => {
    expect(evaluarSeguridad(base)).toBeNull();
  });

  it("Integrasoft sin predios (base vacía o caída a medias): no se aplica nada, ni manual", () => {
    expect(evaluarSeguridad({ ...base, leidos: 0 })).toContain("no devolvió ningún predio");
    expect(evaluarSeguridad({ ...base, leidos: 0, origen: "manual" })).toContain("no devolvió ningún predio");
  });

  it("Integrasoft devuelve muy pocos predios (menos del 80 % de los de Fluvi): no se aplica", () => {
    expect(evaluarSeguridad({ ...base, leidos: 1000 })).toContain("devolvió solo 1000");
    expect(evaluarSeguridad({ ...base, leidos: 1000, origen: "manual" })).toContain("devolvió solo 1000");
    expect(evaluarSeguridad({ ...base, leidos: 3500 })).toBeNull(); // 80,6 %
  });

  it("una automática con demasiados cambios espera revisión humana (tope: el 10 % o 200)", () => {
    // 10 % de 4341 = 434
    expect(evaluarSeguridad({ ...base, cambios: 434, nuevos: 0 })).toBeNull();
    expect(evaluarSeguridad({ ...base, cambios: 435, nuevos: 0 })).toContain("demasiados cambios");
    expect(evaluarSeguridad({ ...base, cambios: 400, nuevos: 40 })).toContain("demasiados cambios");
  });

  it("en una base chica el tope es 200", () => {
    expect(evaluarSeguridad({ leidos: 500, enFluvi: 500, cambios: 200, nuevos: 0, origen: "automatica" })).toBeNull();
    expect(evaluarSeguridad({ leidos: 500, enFluvi: 500, cambios: 201, nuevos: 0, origen: "automatica" })).toContain("demasiados cambios");
  });

  it("una manual (ya revisada con «Simular») puede aplicar muchos cambios", () => {
    expect(evaluarSeguridad({ ...base, cambios: 1600, nuevos: 2, origen: "manual" })).toBeNull();
  });

  it("si Fluvi está vacío (instalación nueva) la primera carga es posible", () => {
    expect(evaluarSeguridad({ leidos: 4342, enFluvi: 0, cambios: 0, nuevos: 4342, origen: "manual" })).toBeNull();
  });
});

describe("filaAPredio (lo que llega de SQL Server)", () => {
  it("los nulos pasan a texto vacío y los bit a booleanos", () => {
    expect(
      filaAPredio({ nuid: "10", nombre: null, identificacion: null, direccionCatastral: null, direccionComercial: null, barrio: null, codEstrato: null, activo: null, servAcueducto: null, servAlcantarillado: null, codigoAlterno: null, fechaCreacion: null })
    ).toEqual({ nuid: "10", nombre: "", identificacion: "", direccionCatastral: "", direccionComercial: "", barrio: "", codEstrato: "", activo: false, servAcueducto: false, servAlcantarillado: false, codigoAlterno: "", fechaCreacion: null });
  });

  it("conserva los valores presentes", () => {
    const p = filaAPredio({ nuid: "5", nombre: "ANA", identificacion: "1", direccionCatastral: "CL 1", direccionComercial: "CALLE 1", barrio: "X", codEstrato: "2", activo: true, servAcueducto: true, servAlcantarillado: false, codigoAlterno: "0108", fechaCreacion: "2025-07-29" });
    expect(p).toMatchObject({ nuid: "5", activo: true, servAcueducto: true, servAlcantarillado: false, codigoAlterno: "0108", fechaCreacion: "2025-07-29" });
  });

  it("una fecha de creación que no es «AAAA-MM-DD» se descarta (el suscriptor queda como «ya existía»)", () => {
    const base = { nuid: "5", nombre: "ANA", identificacion: "1", direccionCatastral: "", direccionComercial: "", barrio: "", codEstrato: "", activo: true, servAcueducto: true, servAlcantarillado: true, codigoAlterno: "" };
    expect(filaAPredio({ ...base, fechaCreacion: "29/07/2025" }).fechaCreacion).toBeNull();
    expect(filaAPredio({ ...base, fechaCreacion: "" }).fechaCreacion).toBeNull();
  });
});
