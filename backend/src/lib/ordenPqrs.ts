// Orden del listado de PQRS (GET /api/pqrs). Se ordena en memoria después de traerlas: con las
// decenas de PQR de este acueducto es más simple que el SQL equivalente (el orden por estado no es
// alfabético y los vacíos van siempre al final).
//
// Por defecto («estado» ascendente): primero las radicadas, luego en proceso, resueltas y cerradas;
// dentro de cada estado, la más reciente arriba. Cualquier otra columna se puede pedir en las dos
// direcciones, y los empates se resuelven siempre con la más reciente primero.

export const COLUMNAS_ORDEN_PQR = ["estado", "fecha", "radicado", "nombre", "documento"] as const;
export type ColumnaOrdenPqr = (typeof COLUMNAS_ORDEN_PQR)[number];
export type DireccionOrden = "asc" | "desc";

const RANGO_ESTADO: Record<string, number> = { radicada: 0, en_proceso: 1, resuelta: 2, cerrada: 3 };

interface PqrOrdenable {
  estado: string;
  createdAt: Date;
  numeroRadicado: string | null;
  nombre: string;
  documento: string | null;
}

// Lee ?orden=&dir= con valores por defecto: una columna desconocida vuelve al orden por estado, y
// sin dirección la fecha arranca en descendente (lo que se busca al ordenar por fecha es lo último).
export function leerOrdenPqrs(orden: unknown, dir: unknown): { columna: ColumnaOrdenPqr; direccion: DireccionOrden } {
  const columna = (COLUMNAS_ORDEN_PQR as readonly string[]).includes(String(orden)) ? (orden as ColumnaOrdenPqr) : "estado";
  const direccion: DireccionOrden = dir === "asc" || dir === "desc" ? dir : columna === "fecha" ? "desc" : "asc";
  return { columna, direccion };
}

function compararTexto(a: string | null, b: string | null): number {
  return (a ?? "").localeCompare(b ?? "", "es", { sensitivity: "base", numeric: true });
}

export function comparadorPqrs(columna: ColumnaOrdenPqr, direccion: DireccionOrden) {
  const signo = direccion === "desc" ? -1 : 1;
  return (a: PqrOrdenable, b: PqrOrdenable): number => {
    const recientePrimero = b.createdAt.getTime() - a.createdAt.getTime();
    if (columna === "radicado" || columna === "documento") {
      const va = columna === "radicado" ? a.numeroRadicado : a.documento;
      const vb = columna === "radicado" ? b.numeroRadicado : b.documento;
      // Sin dato al final en las dos direcciones: no son las que se buscan al ordenar por esa columna.
      if (!va !== !vb) return va ? -1 : 1;
      return compararTexto(va, vb) * signo || recientePrimero;
    }
    let r = 0;
    if (columna === "estado") r = (RANGO_ESTADO[a.estado] ?? 9) - (RANGO_ESTADO[b.estado] ?? 9);
    else if (columna === "fecha") r = a.createdAt.getTime() - b.createdAt.getTime();
    else r = compararTexto(a.nombre, b.nombre);
    return r * signo || recientePrimero;
  };
}
