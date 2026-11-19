// Versión de la app que está corriendo. Las dos constantes las inyecta Vite al compilar
// (ver `define` en vite.config.ts): la versión sale de frontend/package.json y la compilación es
// la fecha-hora en que se construyó. Fuera de un build (pruebas, `vite dev`) no existen y se usa
// un valor de reemplazo, por eso el `typeof`.
declare const __APP_VERSION__: string;
declare const __APP_COMPILACION__: string;

export const VERSION_APP: string = typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : "dev";
export const COMPILACION_APP: string = typeof __APP_COMPILACION__ !== "undefined" ? __APP_COMPILACION__ : "";

// "19/11/2026 17:42" en hora local, para el tooltip de la sidebar. Vacío si no hay fecha de compilación.
export function compilacionLegible(iso: string = COMPILACION_APP): string {
  if (!iso) return "";
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return "";
  return fecha.toLocaleString("es-CO", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
}
