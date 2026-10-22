// Asocia el punto que dice un informe con un punto del catálogo (NSPM). Dos caminos, en orden:
//  1. el código del punto en el INS («Código Punto: 3500»), que es exacto;
//  2. parecido de texto: palabras del nombre del punto, ponderando más las que lo distinguen de los demás.
// Si no se puede decidir (o hay empate) no se adivina: queda sin resolver y la pantalla de revisión lo pide.
import { norm } from "./texto.js";
import type { Confianza, PuntoCatalogo } from "./tipos.js";

export type ResolucionPunto = { puntoId: number | null; confianza: Confianza | null; motivo?: string };

const palabras = (s: string): Set<string> => {
  const set = new Set(norm(s).match(/[a-z0-9]{4,}/g) ?? []);
  // ICBF es el nombre corto de «Instituto Colombiano de Bienestar Familiar»: se reconocen ambos.
  if (set.has("icbf")) ["bienestar", "familiar"].forEach((p) => set.add(p));
  if (set.has("bienestar") && set.has("familiar")) set.add("icbf");
  return set;
};

export function resolverPunto(
  puntos: PuntoCatalogo[],
  datos: { codigoPuntoIns: number | null; puntoTexto: string | null }
): ResolucionPunto {
  if (datos.codigoPuntoIns !== null) {
    const exacto = puntos.find((p) => p.codigoPuntoIns === datos.codigoPuntoIns);
    if (exacto) return { puntoId: exacto.id, confianza: "alta" };
  }
  if (!datos.puntoTexto) {
    return { puntoId: null, confianza: null, motivo: "No se pudo identificar el punto de toma: selecciónelo" };
  }

  const delTexto = palabras(datos.puntoTexto);
  const candidatos = puntos.filter((p) => p.activo);
  const delPunto = candidatos.map((p) => palabras(p.nombre));
  // Una palabra que está en TODOS los puntos («grifo», «externo») no distingue a ninguno: pesa poco.
  const df = new Map<string, number>();
  for (const set of delPunto) for (const w of set) df.set(w, (df.get(w) ?? 0) + 1);

  const puntajes = candidatos
    .map((p, i) => ({ p, puntaje: [...delPunto[i]].filter((w) => delTexto.has(w)).reduce((a, w) => a + 1 / (df.get(w) ?? 1), 0) }))
    .sort((a, b) => b.puntaje - a.puntaje);

  const [mejor, segundo] = puntajes;
  if (!mejor || mejor.puntaje < 1 || (segundo && segundo.puntaje === mejor.puntaje)) {
    return { puntoId: null, confianza: null, motivo: "No se pudo identificar el punto de toma: selecciónelo" };
  }
  // Por nombre es una deducción: se marca para verificar (el código del INS sí es exacto).
  return { puntoId: mejor.p.id, confianza: "baja" };
}
