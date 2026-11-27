import type { PqrResumen, PredioPqr } from "../api/client";

// Predios a los que se puede saltar desde una PQR (botón «Ver predio» del detalle y casita de la
// lista): el predio de la PQR si quedó ligada a uno; si no, los del tercero que la radicó (puede
// no tener ninguno).
export function prediosDePqr(p: Pick<PqrResumen, "suscriptor" | "tercero">): PredioPqr[] {
  if (p.suscriptor) return [p.suscriptor];
  return p.tercero?.suscriptores ?? [];
}

// Texto corto de un predio: «NUID 12345 — Calle 1 # 2-3 (Centro)».
export function describirPredio(p: PredioPqr): string {
  return `NUID ${p.codigo} — ${p.direccion ?? "sin dirección"}${p.barrioCat ? ` (${p.barrioCat.nombre})` : ""}`;
}

// La ficha del predio pide permiso de ver suscriptores (backend routes/comercial/suscriptores.ts):
// sin él, el botón no se muestra en vez de abrir una ficha vacía.
export function puedeVerPredios(permisos: string[] | undefined): boolean {
  return !!permisos?.some((p) => p === "suscriptores_ver" || p === "suscriptores_avanzado");
}
