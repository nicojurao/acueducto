// Separación de un nombre completo en primer/segundo nombre y primer/segundo apellido. Es heurística
// (el nombre viene en un solo campo): solo se separa cuando hay 2, 3 o 4 palabras y no parece una
// entidad. Se usa en scripts/split-nombres.ts y en la sincronización con Integrasoft cuando cambia un nombre.

const PALABRAS_ENTIDAD = [
  "LTDA",
  "S.A",
  "SA ",
  "INSTITUTO",
  "HOSPITAL",
  "CORPORACION",
  "CORPOAMAZONIA",
  "FUNDACION",
  "ACUEDUCTO",
  "COLEGIO",
  "IGLESIA",
  "JUNTA",
  "ALCALDIA",
  "EMPRESA",
  "COOPERATIVA",
  "ASOCIACION",
  "COMUNIDAD",
  "CENTRO",
  "ESTACION",
  "ANTENA",
  "ACNUR",
  "POLICIA",
  "EJERCITO",
  "NOTARIA",
  "NACIONAL",
  "DEPARTAMENTAL",
  "MUNICIPAL",
];

export function esEntidad(nombre: string): boolean {
  const n = nombre.toUpperCase();
  return PALABRAS_ENTIDAD.some((p) => n.includes(p));
}

export function limpiar(nombre: string): string {
  return nombre
    .replace(/\([^)]*\)/g, " ") // quita sufijos entre paréntesis: "(Piso 2)", "(cotitular 2)"
    .replace(/-\s*[A-ZÁÉÍÓÚÑ\s]+$/i, " ") // quita sufijos tipo "-TERCER PISO"
    .replace(/\s+/g, " ")
    .trim();
}

export function separar(nombreLimpio: string): [string, string, string, string] | null {
  const tokens = nombreLimpio.split(" ").filter(Boolean);
  if (tokens.length === 4) return [tokens[0], tokens[1], tokens[2], tokens[3]];
  if (tokens.length === 3) return [tokens[0], "", tokens[1], tokens[2]];
  if (tokens.length === 2) return [tokens[0], "", tokens[1], ""];
  return null;
}

export interface NombreSeparado {
  primerNombre: string | null;
  segundoNombre: string | null;
  primerApellido: string | null;
  segundoApellido: string | null;
}

// null en los cuatro campos si es una entidad o no se puede separar con seguridad.
export function separarNombre(nombre: string): NombreSeparado {
  const vacio: NombreSeparado = { primerNombre: null, segundoNombre: null, primerApellido: null, segundoApellido: null };
  if (esEntidad(nombre)) return vacio;
  const partes = separar(limpiar(nombre));
  if (!partes) return vacio;
  const [primerNombre, segundoNombre, primerApellido, segundoApellido] = partes;
  return {
    primerNombre: primerNombre || null,
    segundoNombre: segundoNombre || null,
    primerApellido: primerApellido || null,
    segundoApellido: segundoApellido || null,
  };
}
