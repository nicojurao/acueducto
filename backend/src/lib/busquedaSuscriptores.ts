import { prisma } from "./prisma.js";
import { coincideConTodas } from "./busquedaTexto.js";

// Ids de los suscriptores cuyo nombre + NUID (+ ruta, si se pide) contienen TODAS las palabras, en
// cualquier orden y sin importar tildes ni mayúsculas (ver busquedaTexto.ts).
//
// Los filtros de Prisma (`contains`) no pueden hacer eso — exigen la frase pegada y distinguen las
// tildes — y ILIKE tampoco. Se resuelve con un select liviano de los campos buscables (unos miles
// de filas, ~20 ms) y quien llama filtra su propia consulta por estos ids. Lo usan la lista de
// suscriptores, las facturas y la cartera.
export async function idsSuscriptoresPorPalabras(
  palabras: string[],
  opciones: { conRuta?: boolean } = {}
): Promise<number[]> {
  const candidatos = await prisma.suscriptor.findMany({
    select: { id: true, nombre: true, codigo: true, ruta: true },
  });
  return candidatos
    .filter((s) => coincideConTodas(opciones.conRuta ? [s.nombre, s.codigo, s.ruta] : [s.nombre, s.codigo], palabras))
    .map((s) => s.id);
}
