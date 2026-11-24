import { describe, it, expect } from "vitest";
import { planificar, normalizarClave, type PredioIntegra, type SuscriptorFluvi, type Catalogos } from "./mapeo";

const CAT: Catalogos = {
  barrios: [
    { id: 1, nombre: "LA ESMERALDA" },
    { id: 2, nombre: "San Antonio" },
  ],
  estratos: [
    { id: 10, codigo: "1", etiqueta: "Bajo-bajo" },
    { id: 20, codigo: "2", etiqueta: "Bajo" },
    { id: 30, codigo: "3", etiqueta: "Medio-bajo" },
  ],
};

const predio = (o: Partial<PredioIntegra> = {}): PredioIntegra => ({
  nuid: "1001",
  nombre: "MARÍA FERNANDA GÓMEZ PÉREZ",
  identificacion: "40123456",
  direccionCatastral: "CL 5 # 10-20",
  direccionComercial: "CALLE 5 N 10-20",
  barrio: "La Esmeralda",
  codEstrato: "2",
  activo: true,
  servAcueducto: true,
  servAlcantarillado: true,
  codigoAlterno: "0108",
  ...o,
});

// Un suscriptor de Fluvi que coincide EXACTAMENTE con predio() (debe dar «sin cambios»).
const suscriptor = (o: Partial<SuscriptorFluvi> = {}): SuscriptorFluvi => ({
  id: 1,
  codigo: "1001",
  nombre: "MARÍA FERNANDA GÓMEZ PÉREZ",
  identificacion: "40123456",
  direccion: "CL 5 # 10-20",
  direccionComercial: "CALLE 5 N 10-20",
  ruta: "0108",
  barrioId: 1,
  estratoId: 20,
  estadoPredio: "activo",
  tieneAcueducto: true,
  tieneAlcantarillado: true,
  ...o,
});

describe("normalizarClave", () => {
  it("ignora tildes, mayúsculas y espacios de más", () => {
    expect(normalizarClave("  Los  Guaduáles ")).toBe("los guaduales");
  });
});

describe("planificar — suscriptor que ya está igual", () => {
  it("sin cambios cuando todo coincide (incluido el barrio con otra mayúscula/tilde)", () => {
    const plan = planificar([predio({ barrio: "la esmeralda" })], [suscriptor()], CAT);
    expect(plan.sinCambios).toBe(1);
    expect(plan.cambios).toHaveLength(0);
    expect(plan.nuevos).toHaveLength(0);
    expect(plan.problemas).toHaveLength(0);
  });

  it("los espacios al inicio/fin no cuentan como cambio", () => {
    const plan = planificar([predio({ nombre: "  MARÍA FERNANDA GÓMEZ PÉREZ ", codigoAlterno: "0108 " })], [suscriptor()], CAT);
    expect(plan.sinCambios).toBe(1);
  });
});

describe("planificar — qué se corrige", () => {
  it("la ruta sale del código alterno, con ceros a la izquierda y sin espacios (caso real: «108» vs «0108»)", () => {
    const plan = planificar([predio({ codigoAlterno: "0108 " })], [suscriptor({ ruta: "108" })], CAT);
    expect(plan.cambios).toHaveLength(1);
    expect(plan.cambios[0].cambios).toEqual([{ campo: "Ruta", antes: "108", despues: "0108" }]);
    expect(plan.cambios[0].update).toEqual({ ruta: "0108" });
  });

  it("si en Integrasoft no tiene acueducto (ni alcantarillado), aquí tampoco", () => {
    const plan = planificar([predio({ servAcueducto: false, servAlcantarillado: false })], [suscriptor()], CAT);
    expect(plan.cambios[0].cambios.map((c) => c.campo).sort()).toEqual(["Tiene acueducto", "Tiene alcantarillado"]);
    expect(plan.cambios[0].update).toEqual({ tieneAcueducto: false, tieneAlcantarillado: false });
  });

  it("estado del predio, estrato y barrio", () => {
    const plan = planificar(
      [predio({ activo: false, codEstrato: "3", barrio: "san antonio" })],
      [suscriptor()],
      CAT
    );
    const c = plan.cambios[0];
    expect(c.update).toEqual({ estadoPredio: "inactivo", estratoId: 30, barrioId: 2 });
    expect(c.cambios.find((x) => x.campo === "Estado del predio")).toEqual({ campo: "Estado del predio", antes: "Activo", despues: "Inactivo" });
    expect(c.cambios.find((x) => x.campo === "Estrato")).toEqual({ campo: "Estrato", antes: "2 — Bajo", despues: "3 — Medio-bajo" });
    expect(c.cambios.find((x) => x.campo === "Barrio")).toEqual({ campo: "Barrio", antes: "LA ESMERALDA", despues: "San Antonio" });
  });

  it("nombre, identificación y direcciones; marca que el nombre cambió (para recalcular los nombres separados)", () => {
    const plan = planificar(
      [predio({ nombre: "MARIA F GOMEZ PEREZ", identificacion: "999", direccionCatastral: "CL 6 # 1-1", direccionComercial: "" })],
      [suscriptor()],
      CAT
    );
    const c = plan.cambios[0];
    expect(c.nombreCambio).toBe(true);
    expect(c.update).toEqual({ nombre: "MARIA F GOMEZ PEREZ", identificacion: "999", direccion: "CL 6 # 1-1", direccionComercial: null });
    expect(c.nombre).toBe("MARÍA FERNANDA GÓMEZ PÉREZ"); // el reporte muestra el nombre que tenía
  });

  it("un valor que Integrasoft deja vacío queda vacío (null) en Fluvi", () => {
    const plan = planificar([predio({ identificacion: "", codigoAlterno: "", barrio: "", codEstrato: "" })], [suscriptor()], CAT);
    expect(plan.cambios[0].update).toEqual({ identificacion: null, ruta: null, barrioId: null, estratoId: null });
  });
});

describe("planificar — lo que NO se toca", () => {
  it("solo propone cambios en los campos sincronizables (nunca coordenadas, medidores, estadoFacturacion, suspendido...)", () => {
    const plan = planificar([predio({ nombre: "OTRO NOMBRE", activo: false })], [suscriptor()], CAT);
    const permitidos = ["nombre", "identificacion", "direccion", "direccionComercial", "ruta", "barrioId", "estratoId", "estadoPredio", "tieneAcueducto", "tieneAlcantarillado"];
    for (const k of Object.keys(plan.cambios[0].update)) expect(permitidos).toContain(k);
  });
});

describe("planificar — problemas con datos de Integrasoft", () => {
  it("un barrio que no existe en Fluvi se reporta y NO se cambia el barrio (lo demás sí)", () => {
    const plan = planificar([predio({ barrio: "BARRIO NUEVO", activo: false })], [suscriptor()], CAT);
    expect(plan.problemas).toEqual([{ nuid: "1001", mensaje: expect.stringContaining("BARRIO NUEVO") }]);
    expect(plan.cambios[0].update).toEqual({ estadoPredio: "inactivo" });
  });

  it("un estrato que no existe se reporta y no se cambia", () => {
    const plan = planificar([predio({ codEstrato: "9" })], [suscriptor()], CAT);
    expect(plan.problemas[0].mensaje).toContain("estrato");
    expect(plan.sinCambios).toBe(1);
  });

  it("predio sin NUID, sin nombre o con NUID repetido: se omite o se usa la primera fila, con aviso", () => {
    const plan = planificar(
      [predio({ nuid: "" }), predio({ nuid: "2002", nombre: "  " }), predio(), predio({ nombre: "DUPLICADO" })],
      [suscriptor()],
      CAT
    );
    expect(plan.problemas.map((p) => p.mensaje)).toEqual([
      expect.stringContaining("no tiene NUID"),
      expect.stringContaining("nombre de titular"),
      expect.stringContaining("repetido"),
    ]);
    expect(plan.problemas).toHaveLength(3);
    expect(plan.sinCambios).toBe(1); // se usó la primera fila del 1001
  });
});

describe("planificar — altas y bajas", () => {
  it("un predio que no está en Fluvi se crea con sus datos", () => {
    const plan = planificar([predio({ nuid: "5555", nombre: "PEDRO RAMÍREZ" })], [], CAT);
    expect(plan.nuevos).toHaveLength(1);
    expect(plan.nuevos[0].codigo).toBe("5555");
    expect(plan.nuevos[0].datos).toMatchObject({ nombre: "PEDRO RAMÍREZ", ruta: "0108", barrioId: 1, estratoId: 20, estadoPredio: "activo", tieneAcueducto: true });
  });

  it("un suscriptor que no está en Integrasoft NO se borra: queda en «solo en Fluvi»", () => {
    const plan = planificar([predio()], [suscriptor(), suscriptor({ id: 2, codigo: "7777", nombre: "SOLO AQUÍ" })], CAT);
    expect(plan.soloEnFluvi).toEqual([{ id: 2, codigo: "7777", nombre: "SOLO AQUÍ" }]);
    expect(plan.sinCambios).toBe(1);
  });

  it("un predio omitido por no tener nombre no cuenta como «solo en Fluvi» si ya existe aquí", () => {
    const plan = planificar([predio({ nombre: "" })], [suscriptor()], CAT);
    expect(plan.soloEnFluvi).toHaveLength(0);
  });
});
