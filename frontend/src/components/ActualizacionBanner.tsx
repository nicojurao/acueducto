import { useEffect, useState, useSyncExternalStore } from "react";
import { RefreshCw } from "lucide-react";
import { aplicarActualizacion, obtenerAviso, suscribirAviso } from "../lib/actualizacion";
import { VERSION_APP } from "../lib/version";

// Segundos de la cuenta regresiva antes de actualizar sola, y cuánto se aplaza si el usuario pide esperar.
export const SEGUNDOS_CUENTA = 15;
export const ESPERA_POSPUESTA_MS = 5 * 60 * 1000;

// Aviso de "hay una versión nueva": cuenta regresiva y actualización automática (ver lib/actualizacion.ts).
// Va arriba al centro y por encima de los modales; los avisos (toasts) van abajo y no se pisan.
export default function ActualizacionBanner() {
  const aviso = useSyncExternalStore(suscribirAviso, obtenerAviso);
  const [restante, setRestante] = useState(SEGUNDOS_CUENTA);
  const [pospuesta, setPospuesta] = useState(false);
  const [actualizando, setActualizando] = useState(false);

  // Una versión (o una aún más nueva) acaba de detectarse: la cuenta empieza de cero.
  useEffect(() => {
    setRestante(SEGUNDOS_CUENTA);
    setPospuesta(false);
    setActualizando(false);
  }, [aviso?.id]);

  // Cuenta regresiva. Solo avanza con la pantalla a la vista: si la pestaña pasa a segundo plano (por
  // ejemplo se abrió la cámara para tomar la foto de una lectura) se detiene en vez de gastarse y
  // recargar la página justo cuando la persona vuelve.
  useEffect(() => {
    // Mientras la versión nueva todavía baja no hay cuenta: empieza cuando queda lista.
    if (!aviso || !aviso.lista || pospuesta || actualizando) return;
    const reloj = setInterval(() => {
      if (document.visibilityState === "visible") setRestante((s) => s - 1);
    }, 1000);
    return () => clearInterval(reloj);
  }, [aviso?.id, aviso?.lista, pospuesta, actualizando]);

  useEffect(() => {
    if (aviso?.lista && !pospuesta && !actualizando && restante <= 0) actualizarYa();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restante]);

  // "Esperar": se oculta el aviso y vuelve a empezar la cuenta pasado un rato.
  useEffect(() => {
    if (!pospuesta) return;
    const t = setTimeout(() => {
      setRestante(SEGUNDOS_CUENTA);
      setPospuesta(false);
    }, ESPERA_POSPUESTA_MS);
    return () => clearTimeout(t);
  }, [pospuesta]);

  function actualizarYa() {
    setActualizando(true);
    aplicarActualizacion();
  }

  if (!aviso || pospuesta) return null;

  const progreso = Math.max(0, Math.min(100, (restante / SEGUNDOS_CUENTA) * 100));

  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-[3100] flex justify-center px-3">
      <div
        role="status"
        className="pointer-events-auto w-full max-w-md overflow-hidden rounded-xl border border-brand-200 bg-white shadow-xl dark:border-brand-800 dark:bg-slate-900"
      >
        <div className="flex items-start gap-3 p-4">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand-700 dark:bg-brand-900 dark:text-brand-200">
            <RefreshCw size={18} className={actualizando || !aviso.lista ? "animate-spin" : ""} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {actualizando
                ? "Actualizando…"
                : aviso.versionNueva
                  ? `Hay una versión nueva (v${aviso.versionNueva})`
                  : "Hay una versión nueva"}
            </p>
            {!actualizando && !aviso.lista && (
              <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
                Descargándola… La app se actualizará sola en cuanto esté lista. Estás en la v{VERSION_APP}.
              </p>
            )}
            {!actualizando && aviso.lista && (
              <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
                La app se actualizará sola en <span aria-hidden="true" className="font-semibold tabular-nums">{Math.max(restante, 0)} s</span>
                <span className="sr-only">unos segundos</span>. Estás en la v{VERSION_APP}.
              </p>
            )}
            {!actualizando && aviso.lista && (
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  onClick={actualizarYa}
                  className="rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700"
                >
                  Actualizar ahora
                </button>
                <button
                  onClick={() => setPospuesta(true)}
                  className="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Esperar 5 min
                </button>
              </div>
            )}
          </div>
        </div>
        {!actualizando && aviso.lista && (
          <div className="h-1 bg-brand-100 dark:bg-slate-800">
            <div className="h-full bg-brand-500 transition-[width] duration-1000 ease-linear" style={{ width: `${progreso}%` }} />
          </div>
        )}
        {!actualizando && !aviso.lista && (
          <div className="h-1 overflow-hidden bg-brand-100 dark:bg-slate-800">
            <div className="h-full w-1/3 animate-[barra_1.1s_ease-in-out_infinite] rounded-full bg-brand-500" />
          </div>
        )}
      </div>
    </div>
  );
}
