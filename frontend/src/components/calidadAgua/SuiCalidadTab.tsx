import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, FileDown, FileText, Loader2, Pencil, XCircle } from "lucide-react";
import { api, DashboardCalidadAgua, MuestraAgua, PuntoMuestreo, ValidacionSui } from "../../api/client";
import { useToast } from "../../contexts/ToastContext";
import { inputClass } from "../../lib/ui";
import { fmtFecha } from "../../lib/fecha";
import { MESES, fmtNum, nombreCortoPunto } from "../../lib/calidadAguaNiveles";
import EmptyState from "../EmptyState";
import { SkeletonLista } from "../Skeleton";
import MuestraAguaModal from "./MuestraAguaModal";

const fechaHora = (iso: string) => new Date(iso).toLocaleString("es-CO", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

// Mes que normalmente se reporta: el anterior al actual.
function mesAnterior(): { anio: number; mes: number } {
  const hoy = new Date();
  const m = hoy.getMonth(); // 0-11 → mes anterior en base 1 es m (0 = diciembre del año pasado)
  return m === 0 ? { anio: hoy.getFullYear() - 1, mes: 12 } : { anio: hoy.getFullYear(), mes: m };
}

// Generación del archivo "Calidad agua características básicas - Rango 2" del SUI. Antes de generar se
// muestra qué falta (los problemas que bloquean) y qué está fuera de norma (informativo: se reporta igual).
export default function SuiCalidadTab({
  puedeGenerar,
  inicial,
  onGenerado,
}: {
  puedeGenerar: boolean;
  inicial: { anio: number; mes: number } | null;
  onGenerado: () => void;
}) {
  const { mostrar, mostrarError } = useToast();
  const base = inicial ?? mesAnterior();
  const [anio, setAnio] = useState(base.anio);
  const [mes, setMes] = useState(base.mes);
  const [validacion, setValidacion] = useState<ValidacionSui | null>(null);
  const [anual, setAnual] = useState<DashboardCalidadAgua | null>(null);
  const [cargando, setCargando] = useState(true);
  const [generando, setGenerando] = useState(false);
  const [puntos, setPuntos] = useState<PuntoMuestreo[]>([]);
  const [corrigiendo, setCorrigiendo] = useState<MuestraAgua | null>(null);
  const peticion = useRef(0);

  // si el padre manda otro mes (desde el dashboard), se sigue
  useEffect(() => {
    if (inicial) {
      setAnio(inicial.anio);
      setMes(inicial.mes);
    }
  }, [inicial?.anio, inicial?.mes]);

  useEffect(() => {
    api.calidadAgua.puntos().then(setPuntos).catch(() => {});
  }, []);

  function cargar() {
    const id = ++peticion.current;
    setCargando(true);
    Promise.all([api.calidadAgua.suiValidacion(anio, mes), api.calidadAgua.dashboard({ anio })])
      .then(([v, d]) => {
        if (id !== peticion.current) return;
        setValidacion(v);
        setAnual(d);
      })
      .catch((err) => id === peticion.current && mostrarError(err, "revisar el mes"))
      .finally(() => id === peticion.current && setCargando(false));
  }
  useEffect(cargar, [anio, mes]);

  async function generar() {
    if (!validacion) return;
    setGenerando(true);
    try {
      await api.calidadAgua.suiGenerar(anio, mes, validacion.nombreArchivo);
      mostrar(`Archivo de ${MESES[mes - 1]} ${anio} generado`, "exito");
      cargar();
      onGenerado();
    } catch (err) {
      mostrarError(err, "generar el archivo del SUI");
    } finally {
      setGenerando(false);
    }
  }

  async function corregir(id: number) {
    try {
      setCorrigiendo(await api.calidadAgua.muestra(id));
    } catch (err) {
      mostrarError(err, "abrir la muestra");
    }
  }

  const anios = Array.from({ length: 7 }, (_, i) => new Date().getFullYear() - i);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Año" value={anio} onChange={(e) => setAnio(Number(e.target.value))} className={inputClass}>
          {anios.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
        <select aria-label="Mes" value={mes} onChange={(e) => setMes(Number(e.target.value))} className={inputClass}>
          {MESES.map((m, i) => (
            <option key={m} value={i + 1}>
              {m}
            </option>
          ))}
        </select>
        {cargando && <Loader2 className="h-4 w-4 animate-spin text-slate-500" aria-label="Actualizando" />}
      </div>

      {!validacion ? (
        <SkeletonLista />
      ) : (
        <div className={`space-y-4 transition-opacity ${cargando ? "opacity-60" : ""}`}>
          <section className="rounded-xl border border-brand-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-medium uppercase tracking-wide text-slate-600 dark:text-slate-400">Archivo a reportar</div>
                <div className="mt-1 flex items-center gap-2 break-all font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <FileText className="h-4 w-4 shrink-0 text-brand-500" />
                  {validacion.nombreArchivo}
                </div>
                <div className="mt-1 text-sm text-slate-700 dark:text-slate-300">
                  {validacion.muestras.length} {validacion.muestras.length === 1 ? "muestra confirmada" : "muestras confirmadas"} en {MESES[mes - 1]} {anio}
                </div>
              </div>
              {puedeGenerar && (
                <button
                  type="button"
                  onClick={generar}
                  disabled={!validacion.listo || generando}
                  className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-500 disabled:opacity-50"
                >
                  {generando ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />}
                  Generar y descargar CSV
                </button>
              )}
            </div>

            {validacion.muestras.length === 0 ? (
              <p className="mt-3 text-sm text-slate-700 dark:text-slate-300">No hay muestras confirmadas en este mes: no hay nada que reportar.</p>
            ) : validacion.errores.length === 0 ? (
              <p className="mt-3 flex items-center gap-2 text-sm font-medium text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4" />
                Datos completos: el archivo se puede generar.
              </p>
            ) : (
              <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 dark:border-red-500/30 dark:bg-red-500/10">
                <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-red-800 dark:text-red-200">
                  <XCircle className="h-4 w-4" />
                  Faltan datos obligatorios — corrígelos para poder generar el archivo
                </p>
                <ul className="space-y-1 text-sm text-red-900 dark:text-red-100">
                  {validacion.errores.map((e, i) => {
                    const muestra = validacion.muestras.find((m) => m.codigoMuestra === e.codigoMuestra);
                    return (
                      <li key={i} className="flex flex-wrap items-center gap-x-2">
                        <span className="font-medium">Muestra {e.codigoMuestra}:</span> {e.mensaje}
                        {muestra && puedeGenerar && (
                          <button type="button" onClick={() => corregir(muestra.id)} className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium text-red-800 underline hover:bg-red-100 dark:text-red-200 dark:hover:bg-red-500/20">
                            <Pencil className="h-3 w-3" />
                            Corregir
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {validacion.borradoresDelMes > 0 && (
              <p className="mt-3 flex items-start gap-2 text-sm text-amber-800 dark:text-amber-300">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                Hay {validacion.borradoresDelMes} {validacion.borradoresDelMes === 1 ? "muestra en borrador" : "muestras en borrador"} de este mes que NO se incluyen: confírmalas primero si deben reportarse.
              </p>
            )}

            {validacion.advertencias.length > 0 && (
              <div className="mt-3">
                <p className="mb-1 flex items-center gap-2 text-sm font-semibold text-amber-800 dark:text-amber-300">
                  <AlertTriangle className="h-4 w-4" />
                  Valores fuera de la norma (Res. 2115) — se reportan igual
                </p>
                <ul className="space-y-0.5 text-sm text-slate-700 dark:text-slate-300">
                  {validacion.advertencias.map((a) => (
                    <li key={`${a.muestraId}-${a.parametro}`}>
                      Muestra {a.codigoMuestra} ({nombreCortoPunto(a.puntoNombre)}): {a.nombre} <strong>{fmtNum(a.valor)}</strong> — límite {a.limite.replace(/\./g, ",")}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {validacion.muestras.length > 0 && (
            <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-200">Filas del archivo ({validacion.muestras.length})</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
                      <th className="py-1.5 pr-3 font-medium">Fecha</th>
                      <th className="py-1.5 pr-3 font-medium">Hora</th>
                      <th className="py-1.5 pr-3 font-medium">Código</th>
                      <th className="py-1.5 font-medium">NSPM</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {validacion.muestras.map((m) => (
                      <tr key={m.id}>
                        <td className="py-1.5 pr-3">{fmtFecha(m.fechaToma, { day: "2-digit", month: "2-digit", year: "numeric" })}</td>
                        <td className="py-1.5 pr-3">{m.horaToma ?? <span className="text-amber-700 dark:text-amber-400">Falta</span>}</td>
                        <td className="py-1.5 pr-3">{m.codigoMuestra}</td>
                        <td className="py-1.5">{m.nspm}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {validacion.exportaciones.length > 0 && (
            <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-200">Veces que se generó este archivo</h3>
              <ul className="space-y-0.5 text-sm text-slate-700 dark:text-slate-300">
                {validacion.exportaciones.map((e) => (
                  <li key={e.id}>
                    {fechaHora(e.generadaEn)} — {e.generadaPor ?? "usuario eliminado"} ({e.filas} {e.filas === 1 ? "fila" : "filas"})
                  </li>
                ))}
              </ul>
            </section>
          )}

          {anual && (
            <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-200">Estado de los archivos de {anio}</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
                      <th className="py-1.5 pr-3 font-medium">Mes</th>
                      <th className="py-1.5 pr-3 text-right font-medium">Muestras</th>
                      <th className="py-1.5 pr-3 font-medium">Archivo del SUI</th>
                      <th className="py-1.5" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {anual.meses
                      .filter((m) => m.estado !== "futuro")
                      .map((m) => (
                        <tr key={m.mes} className={m.mes === mes ? "bg-brand-50/60 dark:bg-brand-500/10" : ""}>
                          <td className="py-1.5 pr-3">{MESES[m.mes - 1]}</td>
                          <td className="py-1.5 pr-3 text-right">{m.muestras}</td>
                          <td className="py-1.5 pr-3">
                            {m.muestras === 0 ? (
                              <span className="text-slate-500 dark:text-slate-400">Sin muestras</span>
                            ) : m.csvGenerado ? (
                              <span className="inline-flex items-center gap-1.5">
                                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                                Generado el {fmtFecha(m.csvGenerado, { day: "2-digit", month: "2-digit", year: "numeric" })}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 text-amber-800 dark:text-amber-300">
                                <AlertTriangle className="h-3.5 w-3.5" />
                                Pendiente
                              </span>
                            )}
                          </td>
                          <td className="py-1.5 text-right">
                            {m.muestras > 0 && m.mes !== mes && (
                              <button type="button" onClick={() => setMes(m.mes)} className="text-xs font-medium text-brand-600 hover:underline dark:text-brand-400">
                                Abrir
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}

      {corrigiendo && (
        <MuestraAguaModal
          muestra={corrigiendo}
          puntos={puntos}
          puedeEditar={puedeGenerar}
          onClose={() => setCorrigiendo(null)}
          onCambio={() => {
            cargar();
            onGenerado();
          }}
        />
      )}
      {!validacion && !cargando && <EmptyState mensaje="No se pudo revisar el mes." />}
    </div>
  );
}
