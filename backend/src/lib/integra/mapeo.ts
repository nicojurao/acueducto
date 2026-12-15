// Mapeo y comparación de los predios de Integrasoft (ControlBlue) contra los suscriptores de Fluvi.
// Todo acá es PURO (sin base de datos ni red) para poder probarlo a fondo: la lectura de Integrasoft
// está en conexion.ts y la aplicación de los cambios en sincronizacion.ts.
//
// Regla de negocio (decisión del dueño, 2026-11-24): Integrasoft es la fuente de la verdad de los datos
// del suscriptor; Fluvi se deja igual que Integrasoft. NO se sincroniza lo que Fluvi maneja por su
// cuenta: coordenadas, medidores, lecturas, cotitulares, estado de facturación, suspensión por mora,
// consumo predeterminado ni los nombres separados (se recalculan solos si cambia el nombre).

import { fechaDeDia, fechaLegibleDia } from "../diaCalendario.js";

// Una fila de ACBUM_CONTROLB.dbo.T_PREDIOS (+ el nombre del barrio, de T_ASENTAMIENTOS).
export interface PredioIntegra {
  nuid: string; // NUID_PREDIOS — es el `codigo` del suscriptor en Fluvi
  nombre: string; // NOMTER_PREDIOS (titular)
  identificacion: string; // NOIDEN_PREDIOS
  direccionCatastral: string; // DIRECCIONCATASTRAL_PREDIOS
  direccionComercial: string; // DIRECCIONCOMERCIAL_PREDIOS
  barrio: string; // NOMBRE_ASENTAMIENTOS
  codEstrato: string; // CODESTRATO_PREDIOS
  activo: boolean; // ESTADO_PREDIOS
  servAcueducto: boolean; // SERVACUEDUCTO
  servAlcantarillado: boolean; // SERVALCANTARILLADO
  codigoAlterno: string; // CODIGOALTERNO_PREDIOS — la ruta
  fechaCreacion: string | null; // FECHACREA_PREDIOS, solo el día («AAAA-MM-DD»); null si Integrasoft no la tiene
}

// Lo que se compara de un suscriptor de Fluvi.
export interface SuscriptorFluvi {
  id: number;
  codigo: string;
  nombre: string;
  identificacion: string | null;
  direccion: string | null;
  direccionComercial: string | null;
  ruta: string | null;
  barrioId: number | null;
  estratoId: number | null;
  estadoPredio: string;
  tieneAcueducto: boolean;
  tieneAlcantarillado: boolean;
  fechaAlta: string | null; // «AAAA-MM-DD»; null = ya existía
}

export interface Catalogos {
  barrios: { id: number; nombre: string }[];
  estratos: { id: number; codigo: string; etiqueta: string }[];
}

// Cómo debería quedar el suscriptor en Fluvi según Integrasoft. barrioId/estratoId son `undefined`
// cuando el valor de Integrasoft no existe en el catálogo de Fluvi (no se toca y se reporta).
export interface DatosEsperados {
  nombre: string;
  identificacion: string | null;
  direccion: string | null;
  direccionComercial: string | null;
  ruta: string | null;
  barrioId: number | null | undefined;
  estratoId: number | null | undefined;
  estadoPredio: "activo" | "inactivo";
  tieneAcueducto: boolean;
  tieneAlcantarillado: boolean;
  // Día de alta real, o null si el predio viene de la carga inicial de Integrasoft (la fecha de esa carga
  // no es la de alta del suscriptor): ver diasDeCargaInicial().
  fechaAlta: string | null;
}

export interface CambioCampo {
  campo: string;
  antes: string | null;
  despues: string | null;
}

export interface Problema {
  nuid: string;
  mensaje: string;
}

export interface CambioSuscriptor {
  id: number;
  codigo: string;
  nombre: string; // el nombre que tenía en Fluvi (para mostrarlo en el reporte)
  cambios: CambioCampo[];
  // Datos listos para prisma.suscriptor.update (solo los campos que cambian).
  update: Record<string, string | number | boolean | Date | null>;
  nombreCambio: boolean;
}

export interface NuevoSuscriptor {
  codigo: string;
  datos: DatosEsperados;
}

export interface Plan {
  nuevos: NuevoSuscriptor[];
  cambios: CambioSuscriptor[];
  sinCambios: number;
  soloEnFluvi: { id: number; codigo: string; nombre: string }[];
  problemas: Problema[];
}

// "Gómez  PÉREZ " -> "gomez perez": para emparejar nombres de barrio sin importar tildes ni mayúsculas.
export function normalizarClave(s: string): string {
  return s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

// Un día con al menos tantos predios creados es una carga masiva (la migración desde otro software), no
// altas reales: en ACBUM, 4.167 predios el 25-jun-2025 y nunca más de 23 en un día después.
export const UMBRAL_CARGA_INICIAL = 50;

// Días de la carga inicial de Integrasoft: los primeros días del historial que tienen UMBRAL_CARGA_INICIAL
// predios o más (si la carga tardó varios días seguidos, todos). Se corta en el primer día más chico, así un
// conjunto de casas dado de alta de golpe más adelante SÍ cuenta como altas reales.
export function diasDeCargaInicial(predios: Pick<PredioIntegra, "fechaCreacion">[]): Set<string> {
  const porDia = new Map<string, number>();
  for (const p of predios) if (p.fechaCreacion) porDia.set(p.fechaCreacion, (porDia.get(p.fechaCreacion) ?? 0) + 1);
  const dias = [...porDia.keys()].sort();
  const carga = new Set<string>();
  for (const dia of dias) {
    if ((porDia.get(dia) ?? 0) < UMBRAL_CARGA_INICIAL) break;
    carga.add(dia);
  }
  return carga;
}

const t =(s: string | null | undefined): string => (s ?? "").trim();
const vacioANull = (s: string | null | undefined): string | null => (t(s) === "" ? null : t(s));

function legibleEstado(e: string): string {
  return e === "activo" ? "Activo" : e === "inactivo" ? "Inactivo" : e;
}
const siNo = (b: boolean) => (b ? "Sí" : "No");

// Convierte un predio de Integrasoft a "cómo debe quedar en Fluvi", resolviendo barrio y estrato contra
// los catálogos de Fluvi. Devuelve además los problemas encontrados (ej. un barrio que no existe).
export function datosEsperados(
  p: PredioIntegra,
  cat: { barrioPorClave: Map<string, number>; estratoPorCodigo: Map<string, number>; diasCargaInicial?: Set<string> }
): { datos: DatosEsperados; problemas: string[] } {
  const problemas: string[] = [];

  let barrioId: number | null | undefined;
  if (t(p.barrio) === "") barrioId = null;
  else {
    barrioId = cat.barrioPorClave.get(normalizarClave(p.barrio));
    if (barrioId === undefined) problemas.push(`El barrio «${t(p.barrio)}» no existe en el catálogo de Fluvi (no se cambió el barrio)`);
  }

  let estratoId: number | null | undefined;
  if (t(p.codEstrato) === "") estratoId = null;
  else {
    estratoId = cat.estratoPorCodigo.get(t(p.codEstrato));
    if (estratoId === undefined) problemas.push(`El estrato «${t(p.codEstrato)}» no existe en el catálogo de Fluvi (no se cambió el estrato)`);
  }

  return {
    datos: {
      nombre: t(p.nombre),
      identificacion: vacioANull(p.identificacion),
      direccion: vacioANull(p.direccionCatastral),
      direccionComercial: vacioANull(p.direccionComercial),
      ruta: vacioANull(p.codigoAlterno),
      barrioId,
      estratoId,
      estadoPredio: p.activo ? "activo" : "inactivo",
      tieneAcueducto: p.servAcueducto,
      tieneAlcantarillado: p.servAlcantarillado,
      fechaAlta: p.fechaCreacion && !cat.diasCargaInicial?.has(p.fechaCreacion) ? p.fechaCreacion : null,
    },
    problemas,
  };
}

// Compara un suscriptor de Fluvi con lo esperado y devuelve solo lo que cambia.
export function compararSuscriptor(
  actual: SuscriptorFluvi,
  esperado: DatosEsperados,
  nombres: { barrio: (id: number | null) => string | null; estrato: (id: number | null) => string | null }
): { cambios: CambioCampo[]; update: CambioSuscriptor["update"] } {
  const cambios: CambioCampo[] = [];
  const update: CambioSuscriptor["update"] = {};

  function texto(campo: string, clave: string, antes: string | null, despues: string | null) {
    if (t(antes) !== t(despues)) {
      cambios.push({ campo, antes: vacioANull(antes), despues: vacioANull(despues) });
      update[clave] = despues;
    }
  }

  texto("Nombre", "nombre", actual.nombre, esperado.nombre);
  texto("Identificación", "identificacion", actual.identificacion, esperado.identificacion);
  texto("Dirección", "direccion", actual.direccion, esperado.direccion);
  texto("Dirección comercial", "direccionComercial", actual.direccionComercial, esperado.direccionComercial);
  texto("Ruta", "ruta", actual.ruta, esperado.ruta);

  if (esperado.barrioId !== undefined && esperado.barrioId !== actual.barrioId) {
    cambios.push({ campo: "Barrio", antes: nombres.barrio(actual.barrioId), despues: nombres.barrio(esperado.barrioId) });
    update.barrioId = esperado.barrioId;
  }
  if (esperado.estratoId !== undefined && esperado.estratoId !== actual.estratoId) {
    cambios.push({ campo: "Estrato", antes: nombres.estrato(actual.estratoId), despues: nombres.estrato(esperado.estratoId) });
    update.estratoId = esperado.estratoId;
  }
  if (esperado.estadoPredio !== actual.estadoPredio) {
    cambios.push({ campo: "Estado del predio", antes: legibleEstado(actual.estadoPredio), despues: legibleEstado(esperado.estadoPredio) });
    update.estadoPredio = esperado.estadoPredio;
  }
  if (esperado.tieneAcueducto !== actual.tieneAcueducto) {
    cambios.push({ campo: "Tiene acueducto", antes: siNo(actual.tieneAcueducto), despues: siNo(esperado.tieneAcueducto) });
    update.tieneAcueducto = esperado.tieneAcueducto;
  }
  if (esperado.tieneAlcantarillado !== actual.tieneAlcantarillado) {
    cambios.push({ campo: "Tiene alcantarillado", antes: siNo(actual.tieneAlcantarillado), despues: siNo(esperado.tieneAlcantarillado) });
    update.tieneAlcantarillado = esperado.tieneAlcantarillado;
  }
  if (esperado.fechaAlta !== actual.fechaAlta) {
    cambios.push({ campo: "Fecha de alta", antes: fechaLegibleDia(actual.fechaAlta), despues: fechaLegibleDia(esperado.fechaAlta) });
    update.fechaAlta = esperado.fechaAlta ? fechaDeDia(esperado.fechaAlta) : null;
  }

  return { cambios, update };
}

// Plan completo de una sincronización: qué se crea, qué cambia, qué queda igual y qué solo está en Fluvi.
export function planificar(predios: PredioIntegra[], suscriptores: SuscriptorFluvi[], cat: Catalogos): Plan {
  const indices = {
    barrioPorClave: new Map(cat.barrios.map((b) => [normalizarClave(b.nombre), b.id])),
    estratoPorCodigo: new Map(cat.estratos.map((e) => [t(e.codigo), e.id])),
    diasCargaInicial: diasDeCargaInicial(predios),
  };
  const nombreBarrio = new Map(cat.barrios.map((b) => [b.id, b.nombre]));
  const etiquetaEstrato = new Map(cat.estratos.map((e) => [e.id, `${e.codigo} — ${e.etiqueta}`]));
  const nombres = {
    barrio: (id: number | null) => (id === null ? null : nombreBarrio.get(id) ?? null),
    estrato: (id: number | null) => (id === null ? null : etiquetaEstrato.get(id) ?? null),
  };

  const porCodigo = new Map(suscriptores.map((s) => [t(s.codigo), s]));
  const plan: Plan = { nuevos: [], cambios: [], sinCambios: 0, soloEnFluvi: [], problemas: [] };
  const vistos = new Set<string>();

  for (const p of predios) {
    const nuid = t(p.nuid);
    if (nuid === "") {
      plan.problemas.push({ nuid: "(sin NUID)", mensaje: "Un predio de Integrasoft no tiene NUID: se omitió" });
      continue;
    }
    if (vistos.has(nuid)) {
      plan.problemas.push({ nuid, mensaje: "NUID repetido en Integrasoft: se usó la primera fila" });
      continue;
    }
    vistos.add(nuid);
    if (t(p.nombre) === "") {
      plan.problemas.push({ nuid, mensaje: "El predio no tiene nombre de titular en Integrasoft: se omitió" });
      continue;
    }

    const { datos, problemas } = datosEsperados(p, indices);
    for (const mensaje of problemas) plan.problemas.push({ nuid, mensaje });

    const actual = porCodigo.get(nuid);
    if (!actual) {
      plan.nuevos.push({ codigo: nuid, datos });
      continue;
    }
    const { cambios, update } = compararSuscriptor(actual, datos, nombres);
    if (cambios.length === 0) plan.sinCambios++;
    else plan.cambios.push({ id: actual.id, codigo: actual.codigo, nombre: actual.nombre, cambios, update, nombreCambio: "nombre" in update });
  }

  for (const s of suscriptores) {
    if (!vistos.has(t(s.codigo))) plan.soloEnFluvi.push({ id: s.id, codigo: s.codigo, nombre: s.nombre });
  }
  return plan;
}

export type OrigenSincronizacion = "automatica" | "manual";

// Cuándo NO aplicar una sincronización aunque funcione técnicamente: protege a Fluvi de un Integrasoft
// con la base vacía, restaurada de un respaldo viejo o con un cambio masivo accidental. Devuelve el
// motivo, o null si es seguro seguir.
export function evaluarSeguridad(p: {
  leidos: number;
  enFluvi: number;
  cambios: number;
  nuevos: number;
  origen: OrigenSincronizacion;
}): string | null {
  if (p.leidos === 0) return "Integrasoft no devolvió ningún predio: no se aplicó nada.";
  if (p.enFluvi > 0 && p.leidos < p.enFluvi * 0.8) {
    return `Integrasoft devolvió solo ${p.leidos} predios y Fluvi tiene ${p.enFluvi}: no se aplicó nada (¿base vacía o restaurada de un respaldo viejo?).`;
  }
  // Las automáticas solo aplican cambios chicos; una corrida manual (ya revisada con «Simular») no tiene tope.
  const tope = Math.max(200, Math.round(p.enFluvi * 0.1));
  if (p.origen === "automatica" && p.cambios + p.nuevos > tope) {
    return `Hay demasiados cambios de una vez (${p.cambios + p.nuevos}, el tope automático es ${tope}): no se aplicó nada. Revísalos con «Simular» y aplícalos con «Sincronizar ahora».`;
  }
  return null;
}
