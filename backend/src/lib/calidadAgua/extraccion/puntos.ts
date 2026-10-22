// Asocia el punto que dice un informe con un punto del catálogo (NSPM). Los puntos cambian de un año a otro (otros
// puntos, otros NSPM, a veces el mismo código del INS reasignado), así que se busca ENTRE LOS PUNTOS VIGENTES EN LA
// FECHA DE LA MUESTRA (no entre los «activos» de hoy: un informe de 2024 es de un punto de 2024). Dos caminos:
//  1. el código del punto en el INS («Código Punto: 3500»), que es exacto;
//  2. parecido de texto: palabras del nombre del punto, ponderando más las que lo distinguen de los demás.
// Si no se puede decidir (o hay empate) no se adivina: queda sin resolver y la pantalla de revisión lo pide.
import { norm } from "./texto.js";
import type { Confianza, PuntoCatalogo } from "./tipos.js";

export type ResolucionPunto = { puntoId: number | null; confianza: Confianza | null; motivo?: string };

// ¿El punto estaba vigente ese día? Sin fecha no hay restricción; null en un extremo = sin límite por ese lado.
export function vigenteEn(p: Pick<PuntoCatalogo, "vigenteDesde" | "vigenteHasta">, fecha: string | null): boolean {
  if (!fecha) return true;
  const f = new Date(`${fecha}T00:00:00.000Z`).getTime();
  if (Number.isNaN(f)) return true;
  if (p.vigenteDesde && p.vigenteDesde.getTime() > f) return false;
  if (p.vigenteHasta && p.vigenteHasta.getTime() < f) return false;
  return true;
}

const palabras = (s: string): Set<string> => {
  const set = new Set(norm(s).match(/[a-z0-9]{4,}/g) ?? []);
  // ICBF es el nombre corto de «Instituto Colombiano de Bienestar Familiar»: se reconocen ambos.
  if (set.has("icbf")) ["bienestar", "familiar"].forEach((p) => set.add(p));
  if (set.has("bienestar") && set.has("familiar")) set.add("icbf");
  return set;
};

const SIN_RESOLVER = "No se pudo identificar el punto de toma: selecciónelo";

export function resolverPunto(
  puntos: PuntoCatalogo[],
  datos: { codigoPuntoIns: number | null; puntoTexto: string | null; fecha?: string | null }
): ResolucionPunto {
  const fecha = datos.fecha ?? null;
  // Con fecha: los vigentes ese día, aunque hoy estén «inactivos». Sin fecha: los activos.
  const candidatos = fecha ? puntos.filter((p) => vigenteEn(p, fecha)) : puntos.filter((p) => p.activo);
  const sinPuntos = "No hay puntos vigentes en esa fecha: cree el punto (con su NSPM) o selecciónelo";

  let pool = candidatos;
  if (datos.codigoPuntoIns !== null) {
    const conCodigo = candidatos.filter((p) => p.codigoPuntoIns === datos.codigoPuntoIns);
    if (conCodigo.length === 1) return { puntoId: conCodigo[0].id, confianza: "alta" };
    if (conCodigo.length > 1) pool = conCodigo; // el mismo código en varios puntos vigentes: se desempata por nombre
    else {
      // El código existe, pero en un punto que ese día no estaba vigente: se sugiere, para verificar.
      const fuera = puntos.filter((p) => p.codigoPuntoIns === datos.codigoPuntoIns);
      if (fuera.length === 1) {
        return { puntoId: fuera[0].id, confianza: "baja", motivo: `El punto ${fuera[0].nspm} no estaba vigente en esa fecha: verifique el punto` };
      }
    }
  }

  if (!datos.puntoTexto) return { puntoId: null, confianza: null, motivo: pool.length === 0 ? sinPuntos : SIN_RESOLVER };

  const delTexto = palabras(datos.puntoTexto);
  const delPunto = pool.map((p) => palabras(p.nombre));
  // Una palabra que está en TODOS los puntos («grifo», «externo») no distingue a ninguno: pesa poco.
  const df = new Map<string, number>();
  for (const set of delPunto) for (const w of set) df.set(w, (df.get(w) ?? 0) + 1);

  const puntajes = pool
    .map((p, i) => ({ p, puntaje: [...delPunto[i]].filter((w) => delTexto.has(w)).reduce((a, w) => a + 1 / (df.get(w) ?? 1), 0) }))
    .sort((a, b) => b.puntaje - a.puntaje);

  const [mejor, segundo] = puntajes;
  if (!mejor || mejor.puntaje < 1 || (segundo && segundo.puntaje === mejor.puntaje)) {
    return { puntoId: null, confianza: null, motivo: pool.length === 0 ? sinPuntos : SIN_RESOLVER };
  }
  // Por nombre es una deducción: se marca para verificar (el código del INS sí es exacto).
  return { puntoId: mejor.p.id, confianza: "baja" };
}
