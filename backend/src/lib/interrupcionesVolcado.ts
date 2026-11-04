// Lee el volcado SQL (phpMyAdmin / mysqldump) de la tabla `suspensiones` de la página anterior de
// suspensiones, para cargar ese histórico en Fluvi (ver scripts/cargar-interrupciones.ts). Solo toma
// esa tabla: el volcado también trae la tabla de usuarios de esa página, que NO se lee ni se carga.
export interface FilaVolcado {
  idLegado: number;
  codigoDane: string;
  nush: string;
  fecha: string; // AAAA-MM-DD
  tipo: number;
  afectados: number;
  horas: number;
}

const COLUMNAS = ["id_suspension", "codigo_dane", "nush", "fecha", "tipo", "afectados", "horas"] as const;

export function leerVolcadoSuspensiones(sql: string): FilaVolcado[] {
  const inicio = sql.search(/INSERT\s+INTO\s+`suspensiones`/i);
  if (inicio < 0) throw new Error("El archivo no trae un INSERT INTO `suspensiones`");
  const desdeInsert = sql.slice(inicio);
  const cabecera = desdeInsert.match(/INSERT\s+INTO\s+`suspensiones`\s*\(([^)]*)\)\s*VALUES/i);
  if (!cabecera) throw new Error("No se pudo leer la lista de columnas del INSERT de `suspensiones`");
  const columnas = cabecera[1].split(",").map((c) => c.replace(/[`\s]/g, ""));
  for (const c of COLUMNAS) {
    if (!columnas.includes(c)) throw new Error(`Al INSERT de \`suspensiones\` le falta la columna ${c}`);
  }

  // El bloque de valores termina en el primer ";" que cierra una tupla (las fechas no llevan ";").
  const cuerpo = desdeInsert.slice(cabecera[0].length);
  const fin = cuerpo.search(/\)\s*;/);
  const valores = fin < 0 ? cuerpo : cuerpo.slice(0, fin + 1);

  const filas: FilaVolcado[] = [];
  for (const tupla of valores.matchAll(/\(([^()]*)\)/g)) {
    const celdas = tupla[1].split(",").map((c) => c.trim().replace(/^'|'$/g, ""));
    if (celdas.length !== columnas.length) throw new Error(`Fila con ${celdas.length} valores en vez de ${columnas.length}: (${tupla[1]})`);
    const fila = Object.fromEntries(columnas.map((c, i) => [c, celdas[i]]));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fila.fecha)) throw new Error(`Fecha inválida en la fila (${tupla[1]})`);
    filas.push({
      idLegado: Number(fila.id_suspension),
      codigoDane: fila.codigo_dane,
      nush: fila.nush,
      fecha: fila.fecha,
      tipo: Number(fila.tipo),
      afectados: Number(fila.afectados),
      horas: Number(fila.horas),
    });
  }
  return filas;
}
