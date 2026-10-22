import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CalendarX2, CheckCircle2, FileDown, FileSpreadsheet, FileWarning, FlaskConical, Loader2 } from "lucide-react";
import { api, type DashboardCalidadAgua as DatosDashboard } from "../../api/client";
import { useToast } from "../../contexts/ToastContext";
import { inputClass } from "../../lib/ui";
import { fmtFecha } from "../../lib/fecha";
import { MESES, MESES_CORTOS, etiquetaEstado, fmtFechaLocal, fmtNum, nombreCortoPunto } from "../../lib/calidadAguaNiveles";
import KpiCard from "../KpiCard";
import EmptyState from "../EmptyState";
import { SkeletonLista } from "../Skeleton";
import IrcaMensualChart from "./IrcaMensualChart";
import SerieParametroChart, { TablaSerie } from "./SerieParametroChart";
import TarjetaGrafica from "./TarjetaGrafica";
import NivelBadge from "./NivelBadge";

// Dashboard de calidad de agua. UNA fila de filtros arriba (año, mes, punto) que escopa todo lo de abajo.
// Las tarjetas y la gráfica mensual son siempre del AÑO (y del punto elegido); el mes acota las tablas y las
// series. Mientras se recarga, el contenido anterior se queda a menor opacidad (sin parpadeo de skeleton).
export default function DashboardCalidadAgua({ onGenerarCsv }: { onGenerarCsv: (anio: number, mes: number) => void }) {
  const { mostrarError } = useToast();
  const [anio, setAnio] = useState<number | undefined>(undefined);
  const [mes, setMes] = useState<number | null>(null);
  const [puntoId, setPuntoId] = useState<number | null>(null);
  const [datos, setDatos] = useState<DatosDashboard | null>(null);
  const [cargando, setCargando] = useState(true);
  const [exportando, setExportando] = useState<string | null>(null);
  const peticion = useRef(0);
  const primeraCarga = useRef(true);

  useEffect(() => {
    const id = ++peticion.current;
    setCargando(true);
    api.calidadAgua
      .dashboard({ anio, mes: mes ?? undefined, puntoId: puntoId ?? undefined })
      .then((d) => {
        if (id !== peticion.current) return; // llegó una respuesta de un filtro anterior
        // Primera carga: si el año en curso aún no tiene muestras, se muestra el último año con datos.
        if (primeraCarga.current && anio === undefined && d.tarjetas.muestrasAnio === 0 && d.ultimoAnioConDatos && d.ultimoAnioConDatos !== d.anio) {
          primeraCarga.current = false;
          setAnio(d.ultimoAnioConDatos);
          return;
        }
        primeraCarga.current = false;
        setDatos(d);
        if (anio === undefined) setAnio(d.anio);
        // Los puntos cambian por año: si el punto elegido no tiene muestras en este año, se quita el filtro.
        if (puntoId !== null && !d.puntos.some((p) => p.id === puntoId)) setPuntoId(null);
      })
      .catch((err) => id === peticion.current && mostrarError(err, "cargar el dashboard de calidad de agua"))
      .finally(() => id === peticion.current && setCargando(false));
  }, [anio, mes, puntoId]);

  async function descargar(formato: "pdf" | "excel") {
    if (!datos) return;
    setExportando(formato);
    try {
      await api.calidadAgua.descargarInforme(formato, { anio: datos.anio, mes: mes ?? undefined, puntoId: puntoId ?? undefined });
    } catch (err) {
      mostrarError(err, "descargar el informe");
    } finally {
      setExportando(null);
    }
  }

  if (!datos) return cargando ? <SkeletonLista /> : <EmptyState mensaje="No se pudo cargar el dashboard." icon={FlaskConical} />;

  const t = datos.tarjetas;
  const periodo = mes ? `${MESES[mes - 1]} ${datos.anio}` : String(datos.anio);

  return (
    <div className={`space-y-4 transition-opacity ${cargando ? "opacity-60" : ""}`} aria-busy={cargando}>
      {/* Filtros: una sola fila, escopan todo lo de abajo */}
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Año" value={datos.anio} onChange={(e) => setAnio(Number(e.target.value))} className={inputClass}>
          {datos.aniosDisponibles.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
        <select aria-label="Mes" value={mes ?? ""} onChange={(e) => setMes(e.target.value ? Number(e.target.value) : null)} className={inputClass}>
          <option value="">Todo el año</option>
          {MESES.map((m, i) => (
            <option key={m} value={i + 1}>
              {m}
            </option>
          ))}
        </select>
        <select aria-label="Punto de muestreo" value={puntoId ?? ""} onChange={(e) => setPuntoId(e.target.value ? Number(e.target.value) : null)} className={`${inputClass} max-w-[16rem]`}>
          <option value="">Todos los puntos</option>
          {datos.puntos.map((p) => (
            <option key={p.id} value={p.id}>
              {nombreCortoPunto(p.nombre)} ({p.nspm})
            </option>
          ))}
        </select>
        {cargando && <Loader2 className="h-4 w-4 animate-spin text-slate-500" aria-label="Actualizando" />}
        <div className="ml-auto flex flex-wrap gap-2">
          {(["pdf", "excel"] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => descargar(f)}
              disabled={exportando !== null || t.muestrasAnio === 0}
              title={`Descargar el informe ${mes ? "mensual" : "anual"} de ${periodo}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {exportando === f ? <Loader2 className="h-4 w-4 animate-spin" /> : f === "pdf" ? <FileDown className="h-4 w-4" /> : <FileSpreadsheet className="h-4 w-4" />}
              Informe {mes ? "mensual" : "anual"} ({f === "pdf" ? "PDF" : "Excel"})
            </button>
          ))}
        </div>
      </div>

      {datos.borradoresPendientes > 0 && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
          <FileWarning className="mt-0.5 h-4 w-4 shrink-0" />
          Hay {datos.borradoresPendientes} {datos.borradoresPendientes === 1 ? "muestra en borrador" : "muestras en borrador"} pendientes de revisión: no cuentan en estos números hasta que se confirmen.
        </div>
      )}

      {t.muestrasAnio === 0 ? (
        <EmptyState mensaje={`No hay muestras confirmadas en ${datos.anio}${puntoId ? " para este punto" : ""}.`} icon={FlaskConical} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
            <KpiCard label={`Muestras de ${datos.anio}`} value={String(t.muestrasAnio)} icon={FlaskConical} />
            <KpiCard
              label="IRCA promedio anual"
              value={fmtNum(t.ircaPromedioAnual)}
              hint="Promedio de los IRCA mensuales"
            />
            <KpiCard label="Meses sin riesgo" value={String(t.mesesSinRiesgo)} hint="IRCA mensual de 0 a 5" icon={CheckCircle2} variant={t.mesesSinRiesgo > 0 ? "up" : "default"} />
            <KpiCard label="Meses en riesgo" value={String(t.mesesEnRiesgo)} hint="IRCA mensual mayor a 5" icon={AlertTriangle} variant={t.mesesEnRiesgo > 0 ? "alert" : "default"} />
          </div>

          {/* Meses con IRCA > 5, destacados, con el parámetro que lo causó */}
          <section
            className={`rounded-xl border-l-4 bg-white p-4 shadow-sm dark:bg-slate-900 ${
              datos.mesesEnRiesgo.length > 0 ? "border-red-500" : "border-emerald-500"
            }`}
          >
            <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
              {datos.mesesEnRiesgo.length > 0 ? <AlertTriangle className="h-4 w-4 text-red-500" /> : <CheckCircle2 className="h-4 w-4 text-emerald-600" />}
              Meses con IRCA mayor a 5
            </h3>
            {datos.mesesEnRiesgo.length === 0 ? (
              <p className="text-sm text-slate-700 dark:text-slate-300">Ningún mes de {datos.anio} superó un IRCA de 5.</p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {datos.mesesEnRiesgo.map((m) => (
                  <li key={m.mes} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-sm">
                    <span className="w-24 font-medium text-slate-900 dark:text-slate-100">{MESES[m.mes - 1]}</span>
                    <span className="w-16 font-semibold text-slate-900 dark:text-slate-100">{fmtNum(m.ircaMensual)}</span>
                    <NivelBadge estado={m.estado} />
                    <span className="min-w-0 flex-1 text-slate-700 dark:text-slate-300">
                      {m.causas.length > 0
                        ? `Causa: ${m.causas.map((c) => `${c.nombre} (${c.muestras} ${c.muestras === 1 ? "muestra" : "muestras"})`).join(", ")}`
                        : "Causa no identificada con los parámetros registrados"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <TarjetaGrafica
            titulo={`IRCA mensual — ${datos.anio}`}
            subtitulo="Suma de los IRCA de las muestras del mes ÷ número de muestras del mes (Res. 2115 de 2007, Art. 14); nivel de riesgo según el Art. 15."
            grafica={<IrcaMensualChart meses={datos.meses} mesSeleccionado={mes} onSeleccionarMes={setMes} />}
            tabla={
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
                    <th className="py-1.5 pr-3 font-medium">Mes</th>
                    <th className="py-1.5 pr-3 text-right font-medium">Muestras</th>
                    <th className="py-1.5 pr-3 text-right font-medium">IRCA mensual</th>
                    <th className="py-1.5 pr-3 font-medium">Nivel de riesgo</th>
                    <th className="py-1.5 font-medium">CSV del SUI</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {datos.meses.map((m) => (
                    <tr key={m.mes}>
                      <td className="py-1.5 pr-3">{MESES[m.mes - 1]}</td>
                      <td className="py-1.5 pr-3 text-right">{m.muestras}</td>
                      <td className="py-1.5 pr-3 text-right font-medium">{fmtNum(m.ircaMensual)}</td>
                      <td className="py-1.5 pr-3">{etiquetaEstado(m.estado)}</td>
                      <td className="py-1.5">{m.muestras === 0 ? "—" : m.csvGenerado ? `Generado el ${fmtFechaLocal(m.csvGenerado)}` : "Pendiente"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            }
          />

          {/* Indicadores de meses con faltantes */}
          <section className="grid gap-3 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
                <CalendarX2 className="h-4 w-4 text-slate-500" />
                Meses sin muestras
              </h3>
              {datos.mesesSinMuestras.length === 0 ? (
                <p className="text-sm text-slate-700 dark:text-slate-300">Todos los meses transcurridos tienen muestras.</p>
              ) : (
                <ul className="flex flex-wrap gap-1.5">
                  {datos.mesesSinMuestras.map((m) => (
                    <li key={m} className="rounded-full border border-slate-200 px-2.5 py-0.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300">
                      {MESES[m - 1]}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
                <FileWarning className="h-4 w-4 text-slate-500" />
                Meses con muestras sin CSV del SUI
              </h3>
              {datos.mesesSinCsv.length === 0 ? (
                <p className="text-sm text-slate-700 dark:text-slate-300">Todos los meses con muestras ya tienen su archivo generado.</p>
              ) : (
                <ul className="flex flex-wrap gap-1.5">
                  {datos.mesesSinCsv.map((m) => (
                    <li key={m}>
                      <button
                        type="button"
                        onClick={() => onGenerarCsv(datos.anio, m)}
                        title={`Ir a generar el archivo de ${MESES[m - 1]}`}
                        className="rounded-full border border-slate-200 px-2.5 py-0.5 text-xs font-medium text-slate-700 hover:border-brand-500 hover:text-brand-600 dark:border-slate-700 dark:text-slate-300"
                      >
                        {MESES_CORTOS[m - 1]}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
            <TarjetaGrafica
              titulo={`pH por punto${mes ? ` — ${MESES[mes - 1]}` : ""}`}
              subtitulo="Rango aceptable según la Res. 2115 de 2007"
              grafica={
                datos.seriesPh.length === 0 ? (
                  <EmptyState mensaje="Sin datos de pH en este periodo." />
                ) : (
                  <SerieParametroChart series={datos.seriesPh} puntos={datos.puntos} banda={datos.limites.ph} unidad="" nombreParametro="pH" />
                )
              }
              tabla={<TablaSerie series={datos.seriesPh} unidad="" />}
            />
            <TarjetaGrafica
              titulo={`Cloro residual libre por punto${mes ? ` — ${MESES[mes - 1]}` : ""}`}
              subtitulo="Rango aceptable según la Res. 2115 de 2007"
              grafica={
                datos.seriesCloro.length === 0 ? (
                  <EmptyState mensaje="Sin datos de cloro en este periodo." />
                ) : (
                  <SerieParametroChart series={datos.seriesCloro} puntos={datos.puntos} banda={datos.limites.cloroResidual} unidad="mg/L" nombreParametro="cloro residual libre" />
                )
              }
              tabla={<TablaSerie series={datos.seriesCloro} unidad="mg/L" />}
            />
          </div>

          <section className="rounded-xl border border-brand-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <h3 className="px-4 pt-4 text-sm font-semibold text-slate-700 dark:text-slate-200">
              No conformidades — {periodo}
              <span className="ml-2 font-normal text-slate-500 dark:text-slate-400">({datos.noConformidades.length})</span>
            </h3>
            {datos.noConformidades.length === 0 ? (
              <p className="px-4 pb-4 pt-2 text-sm text-slate-700 dark:text-slate-300">Todos los parámetros evaluados están dentro de la norma en este periodo.</p>
            ) : (
              <div className="overflow-x-auto p-4 pt-2">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
                      <th className="py-1.5 pr-3 font-medium">Fecha</th>
                      <th className="py-1.5 pr-3 font-medium">Muestra</th>
                      <th className="py-1.5 pr-3 font-medium">Punto</th>
                      <th className="py-1.5 pr-3 font-medium">Parámetro</th>
                      <th className="py-1.5 pr-3 text-right font-medium">Valor</th>
                      <th className="py-1.5 font-medium">Límite (Res. 2115)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {datos.noConformidades.map((n) => (
                      <tr key={`${n.muestraId}-${n.parametro}`}>
                        <td className="whitespace-nowrap py-1.5 pr-3">{fmtFecha(n.fechaToma, { day: "2-digit", month: "2-digit", year: "numeric" })}</td>
                        <td className="py-1.5 pr-3">{n.codigoMuestra}</td>
                        <td className="py-1.5 pr-3">
                          {nombreCortoPunto(n.puntoNombre)} <span className="text-slate-500 dark:text-slate-400">({n.nspm})</span>
                        </td>
                        <td className="py-1.5 pr-3">{n.nombre}</td>
                        <td className="py-1.5 pr-3 text-right font-semibold">{fmtNum(n.valor)}</td>
                        <td className="py-1.5">{n.limite.replace(/\./g, ",")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
