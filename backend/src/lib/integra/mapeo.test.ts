import { describe, it, expect } from "vitest";
import {
  planificar,
  normalizarClave,
  diasDeCargaInicial,
  UMBRAL_CARGA_INICIAL,
  type PredioIntegra,
  type SuscriptorFluvi,
  type Catalogos,
} from "./mapeo";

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
  fechaCreacion: null,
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
  fechaAlta: null,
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

// Predios de relleno para simular una carga masiva: n predios creados el mismo día.
const cargaMasiva = (dia: string, n: number): PredioIntegra[] =>
  Array.from({ length: n }, (_, i) => predio({ nuid: `carga-${dia}-${i}`, fechaCreacion: dia }));

describe("diasDeCargaInicial", () => {
  it("el primer día con muchos predios es la carga inicial; los días chicos de después son altas reales", () => {
    const predios = [...cargaMasiva("2025-06-25", UMBRAL_CARGA_INICIAL), ...cargaMasiva("2025-07-29", 23), ...cargaMasiva("2026-04-23", 12)];
    expect([...diasDeCargaInicial(predios)]).toEqual(["2025-06-25"]);
  });

  it("si la carga duró varios días seguidos, todos cuentan", () => {
    const predios = [...cargaMasiva("2025-06-24", 800), ...cargaMasiva("2025-06-25", 4000), ...cargaMasiva("2025-07-29", 5)];
    expect([...diasDeCargaInicial(predios)].sort()).toEqual(["2025-06-24", "2025-06-25"]);
  });

  it("un conjunto grande de casas dado de alta más adelante NO es carga inicial (se corta en el primer día chico)", () => {
    const predios = [...cargaMasiva("2025-06-25", 4000), ...cargaMasiva("2025-07-10", 3), ...cargaMasiva("2026-02-02", 60)];
    expect([...diasDeCargaInicial(predios)]).toEqual(["2025-06-25"]);
  });

  it("sin ninguna carga masiva (todas las fechas son de altas reales) no hay carga inicial", () => {
    expect(diasDeCargaInicial([...cargaMasiva("2025-07-29", 23), ...cargaMasiva("2025-08-01", 4)]).size).toBe(0);
  });

  it("los predios sin fecha no cuentan", () => {
    expect(diasDeCargaInicial(cargaMasiva("2025-06-25", 10).map((p) => ({ ...p, fechaCreacion: null }))).size).toBe(0);
  });
});

describe("planificar — fecha de alta", () => {
  const carga = cargaMasiva("2025-06-25", UMBRAL_CARGA_INICIAL);

  it("un predio de la carga inicial queda sin fecha de alta («ya existía») y no genera cambios", () => {
    const plan = planificar([...carga, predio({ fechaCreacion: "2025-06-25" })], [suscriptor()], CAT);
    expect(plan.cambios).toHaveLength(0);
    expect(plan.sinCambios).toBe(1);
  });

  it("un alta real posterior a la carga llena la fecha, con un renglón en el historial", () => {
    const plan = planificar([...carga, predio({ fechaCreacion: "2025-07-29" })], [suscriptor()], CAT);
    expect(plan.cambios).toHaveLength(1);
    expect(plan.cambios[0].cambios).toEqual([{ campo: "Fecha de alta", antes: null, despues: "29/07/2025" }]);
    expect(plan.cambios[0].update).toEqual({ fechaAlta: new Date("2025-07-29T00:00:00.000Z") });
  });

  it("si la fecha ya es la misma no hay cambio", () => {
    const plan = planificar([...carga, predio({ fechaCreacion: "2025-07-29" })], [suscriptor({ fechaAlta: "2025-07-29" })], CAT);
    expect(plan.cambios).toHaveLength(0);
    expect(plan.sinCambios).toBe(1);
  });

  it("si Integrasoft cambia la fecha, Fluvi la sigue (Integrasoft manda)", () => {
    const plan = planificar([...carga, predio({ fechaCreacion: "2025-08-05" })], [suscriptor({ fechaAlta: "2025-07-29" })], CAT);
    expect(plan.cambios[0].cambios).toEqual([{ campo: "Fecha de alta", antes: "29/07/2025", despues: "05/08/2025" }]);
  });

  it("un predio que Integrasoft marca como de la carga inicial vuelve a «ya existía»", () => {
    const plan = planificar([...carga, predio({ fechaCreacion: "2025-06-25" })], [suscriptor({ fechaAlta: "2025-07-29" })], CAT);
    expect(plan.cambios[0].cambios).toEqual([{ campo: "Fecha de alta", antes: "29/07/2025", despues: null }]);
    expect(plan.cambios[0].update).toEqual({ fechaAlta: null });
  });

  it("un predio nuevo trae su fecha real; uno de la carga inicial, ninguna", () => {
    const plan = planificar([...carga, predio({ nuid: "9001", nombre: "NUEVO", fechaCreacion: "2026-12-07" }), predio({ nuid: "9002", nombre: "VIEJO", fechaCreacion: "2025-06-25" })], [], CAT);
    const porCodigo = new Map(plan.nuevos.map((n) => [n.codigo, n.datos.fechaAlta]));
    expect(porCodigo.get("9001")).toBe("2026-12-07");
    expect(porCodigo.get("9002")).toBeNull();
  });

  it("sin fecha en Integrasoft no se toca: queda como «ya existía»", () => {
    const plan = planificar([predio({ fechaCreacion: null })], [suscriptor()], CAT);
    expect(plan.cambios).toHaveLength(0);
  });
});
