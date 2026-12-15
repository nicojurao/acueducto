import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Building2, Clock, Download, Home, Info } from "lucide-react";
import { api, ContinuidadSui } from "../../api/client";
import { useAuth } from "../../contexts/AuthContext";
import { useToast } from "../../contexts/ToastContext";
import { inputClass } from "../../lib/ui";
import { fmtFecha } from "../../lib/fecha";
import { NOMBRES_MES, fmtHoras } from "../../lib/interrupciones";
import KpiCard from "../KpiCard";
import EmptyState from "../EmptyState";
import ExcelRangoContinuidad from "./ExcelRangoContinuidad";
import { SkeletonTabla } from "../Skeleton";

// Informe 51 del SUI: «Continuidad en la oferta del servicio de acueducto». Pide, por mes, cuántos suscriptores
// residenciales y no residenciales se abastecieron y cuántas horas se abasteció el servicio. Los suscriptores
// salen de Fluvi (estratos 1 a 6 = residenciales; comercial y oficial = no residenciales) y las horas son las del
// mes menos las que suman las suspensiones registradas en «Suspensiones del servicio».

function mesAnterior(): { anio: number; mes: number } {
  const hoy = new Date();
  return hoy.getMonth() === 0 ? { anio: hoy.getFullYear() - 1, mes: 12 } : { anio: hoy.getFullYear(), mes: hoy.getMonth() };
}

const cantidad = (n: number) => n.toLocaleString("es-CO");

// «2025-07-29» -> «julio de 2025»
const fechaMes = (dia: string) => {
  const [anio, mes] = dia.split("-").map(Number);
  return `${NOMBRES_MES[mes - 1].toLowerCase()} de ${anio}`;
};

const aviso = {
  ambar:
    "flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-200",
  rojo: "flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800 dark:border-red-700/50 dark:bg-red-900/20 dark:text-red-200",
  info: "flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-300",
};

export default function InformeContinuidad() {
  const { usuario } = useAuth();
  const { mostrarError } = useToast();
  const puedeVerSuspensiones = usuario?.permisos?.some((p) => p === "interrupciones_ver" || p === "interrupciones_avanzado") ?? false;
  const inicial = mesAnterior();
  const [anio, setAnio] = useState(inicial.anio);
  const [mes, setMes] = useState(inicial.mes);
  const [datos, setDatos] = useState<ContinuidadSui | null>(null);
  const [cargando, setCargando] = useState(true);
  const [descargando, setDescargando] = useState(false);
  const peticion = useRef(0);

  const hoy = new Date();
  const anios = Array.from({ length: 6 }, (_, i) => hoy.getFullYear() - i);

  // Cada cambio de mes/año pide el informe de nuevo; si llegan respuestas fuera de orden, solo vale la última.
  useEffect(() => {
    const id = ++peticion.current;
    setCargando(true);
    api.informesSui
      .continuidad(anio, mes)
      .then((d) => {
        if (id === peticion.current) setDatos(d);
      })
      .catch((err) => {
        if (id === peticion.current) mostrarError(err, "No se pudo calcular el informe");
      })
      .finally(() => {
        if (id === peticion.current) setCargando(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anio, mes]);

  async function descargar() {
    setDescargando(true);
    try {
      await api.informesSui.descargarContinuidad(anio, mes);
    } catch (err) {
      mostrarError(err, "No se pudo descargar el Excel");
    } finally {
      setDescargando(false);
    }
  }

  // Número de instancia del SUI de cada mes: se guarda solo mientras la pantalla está abierta, para no
  // arrastrar por error el número de un mes al archivo de otro.
  const [instancias, setInstancias] = useState<Record<string, string>>({});
  const [descargandoXml, setDescargandoXml] = useState(false);
  const claveMes = `${anio}-${mes}`;
  const instancia = instancias[claveMes] ?? "";

  async function descargarXml(e: React.FormEvent) {
    e.preventDefault();
    if (!instancia) return;
    setDescargandoXml(true);
    try {
      await api.informesSui.descargarContinuidadXml(anio, mes, instancia);
    } catch (err) {
      mostrarError(err, "No se pudo descargar el XML");
    } finally {
      setDescargandoXml(false);
    }
  }

  // Meses de distancia entre el elegido y el actual (1 = el mes pasado, el que normalmente se reporta).
  const mesesAtras = (hoy.getFullYear() * 12 + hoy.getMonth() + 1) - (anio * 12 + mes);
  const d = datos && datos.anio === anio && datos.mes === mes ? datos : null;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">51. Continuidad en la Oferta del Servicio de Acueducto</h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Suscriptores residenciales y no residenciales abastecidos, y horas del mes en que se abasteció el servicio.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select value={mes} onChange={(e) => setMes(Number(e.target.value))} className={inputClass} aria-label="Mes">
          {NOMBRES_MES.map((nombre, i) => (
            <option key={nombre} value={i + 1}>
              {nombre}
            </option>
          ))}
        </select>
        <select value={anio} onChange={(e) => setAnio(Number(e.target.value))} className={inputClass} aria-label="Año">
          {anios.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
        <button
          onClick={descargar}
          disabled={descargando || !d}
          className="btn-accion flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-500 disabled:opacity-50"
        >
          <Download className="h-4 w-4" />
          {descargando ? "Descargando…" : "Descargar Excel"}
        </button>
      </div>

      {!d ? (
        cargando ? (
          <SkeletonTabla filas={4} columnas={3} />
        ) : (
          <EmptyState mensaje="No se pudo calcular el informe de este mes." />
        )
      ) : (
        <div className={`space-y-4 transition-opacity duration-150 ${cargando ? "opacity-50" : "opacity-100"}`}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <KpiCard
              label="Residenciales abastecidos"
              value={cantidad(d.abastecidos.residenciales)}
              icon={Home}
              hint="suscriptores · estratos 1 a 6"
            />
            <KpiCard
              label="No residenciales abastecidos"
              value={cantidad(d.abastecidos.noResidenciales)}
              icon={Building2}
              hint="suscriptores · comerciales y oficiales"
            />
            <KpiCard
              label="Horas que se abasteció"
              value={fmtHoras(d.horasAbastecidas)}
              icon={Clock}
              hint={`${fmtHoras(d.horasMes)} h del mes − ${fmtHoras(d.horasSuspension)} h de suspensión`}
            />
          </div>

          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
            <form
              onSubmit={descargarXml}
              className="rounded-xl border border-brand-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">Archivo para cargar al SUI (XML)</h3>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                Escribe el número de instancia que da el SUI para {d.nombreMes.toLowerCase()} de {d.anio} (el <code>NumInstancia</code> del
                formulario). El archivo sale con las tres cifras de arriba.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <input
                  value={instancia}
                  onChange={(e) => {
                    const valor = e.target.value.replace(/\D/g, "").slice(0, 12);
                    setInstancias((previas) => ({ ...previas, [claveMes]: valor }));
                  }}
                  inputMode="numeric"
                  placeholder="Número de instancia"
                  aria-label="Número de instancia del SUI"
                  className={`${inputClass} w-52`}
                />
                <button
                  type="submit"
                  disabled={!instancia || descargandoXml}
                  className="btn-accion flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-500 disabled:opacity-50"
                >
                  <Download className="h-4 w-4" />
                  {descargandoXml ? "Descargando…" : "Descargar XML"}
                </button>
              </div>
            </form>
            <ExcelRangoContinuidad />
          </div>

          <div className="space-y-2">
            {d.excedido && (
              <div className={aviso.rojo}>
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Las suspensiones registradas suman más horas que las que tiene el mes. Revisa las fechas y las horas en «Suspensiones del
                  servicio»: aquí las horas abastecidas quedan en 0.
                </span>
              </div>
            )}
            {d.abastecidos.sinEstrato > 0 && (
              <div className={aviso.ambar}>
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  {cantidad(d.abastecidos.sinEstrato)} suscriptor{d.abastecidos.sinEstrato === 1 ? "" : "es"} abastecido
                  {d.abastecidos.sinEstrato === 1 ? "" : "s"} no tiene{d.abastecidos.sinEstrato === 1 ? "" : "n"} estrato asignado y no se
                  cuenta{d.abastecidos.sinEstrato === 1 ? "" : "n"} como residencial ni como no residencial. Asígnales el estrato en
                  Suscriptores para que entren en el informe.
                </span>
              </div>
            )}
            {!d.mesTerminado && (
              <div className={aviso.ambar}>
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  {d.nombreMes} todavía no termina: las horas son las del mes completo menos las suspensiones registradas hasta hoy.
                </span>
              </div>
            )}
            {d.fechas.sinHistorial && (
              <div className={aviso.ambar}>
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  {d.fechas.primeraAlta ? (
                    <>
                      Fluvi no tiene historial de suscriptores anterior a {fechaMes(d.fechas.primeraAlta)}: los suscriptores que ya existían al
                      cargar el sistema no traen su fecha de alta. Por eso {d.nombreMes.toLowerCase()} de {d.anio} se cuenta con esos{" "}
                      {cantidad(d.fechas.sinFechaAlta)} suscriptores, la misma cifra de todos los meses anteriores a esa fecha.
                    </>
                  ) : (
                    <>
                      Ningún suscriptor tiene fecha de alta registrada, así que la cifra es la misma en todos los meses. Los suscriptores que
                      se creen con «Nuevo suscriptor» quedan con su fecha de alta.
                    </>
                  )}
                </span>
              </div>
            )}
            {mesesAtras > 1 && d.mesTerminado && !d.fechas.sinHistorial && (
              <div className={aviso.ambar}>
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Un predio que se dio de baja después de {d.nombreMes.toLowerCase()} no aparece en esta cifra: Fluvi no guarda cuándo dejó de
                  ser abastecido cada predio. Para un mes que ya se reportó, puede no coincidir exactamente con lo que se reportó entonces. Las
                  horas sí son las de ese mes.
                </span>
              </div>
            )}
            <div className={aviso.info}>
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Se cuentan los suscriptores con predio activo, con servicio de acueducto y sin el servicio dado de baja (estado «inactivo /
                dañado») que ya eran suscriptores al terminar el mes, según su fecha de alta. Es el mismo criterio de los suscriptores afectados
                en «Suspensiones del servicio».
                {d.fechas.altasDelMes > 0 && (
                  <>
                    {" "}
                    En {d.nombreMes.toLowerCase()} {d.fechas.altasDelMes === 1 ? "se sumó" : "se sumaron"} {cantidad(d.fechas.altasDelMes)}{" "}
                    suscriptor{d.fechas.altasDelMes === 1 ? "" : "es"} nuevo{d.fechas.altasDelMes === 1 ? "" : "s"}.
                  </>
                )}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <section className="rounded-xl border border-brand-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <h3 className="mb-2 text-sm font-semibold text-slate-800 dark:text-slate-200">Suscriptores abastecidos por estrato</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
                      <th className="py-1.5 pr-3 font-medium">Estrato</th>
                      <th className="py-1.5 pr-3 font-medium">Se cuenta como</th>
                      <th className="py-1.5 text-right font-medium">Suscriptores</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {d.abastecidos.porEstrato.map((f) => (
                      <tr key={f.codigo} className={f.cantidad === 0 ? "text-slate-400 dark:text-slate-500" : ""}>
                        <td className="py-1.5 pr-3">
                          {f.codigo} · {f.etiqueta}
                        </td>
                        <td className="py-1.5 pr-3">{f.uso === "residencial" ? "Residencial" : "No residencial"}</td>
                        <td className="py-1.5 text-right tabular-nums">{cantidad(f.cantidad)}</td>
                      </tr>
                    ))}
                    {d.abastecidos.sinEstrato > 0 && (
                      <tr className="text-amber-700 dark:text-amber-400">
                        <td className="py-1.5 pr-3">Sin estrato</td>
                        <td className="py-1.5 pr-3">No se cuenta</td>
                        <td className="py-1.5 text-right tabular-nums">{cantidad(d.abastecidos.sinEstrato)}</td>
                      </tr>
                    )}
                  </tbody>
                  <tfoot className="border-t border-slate-200 font-semibold dark:border-slate-700">
                    <tr>
                      <td className="pt-2" colSpan={2}>
                        Residenciales
                      </td>
                      <td className="pt-2 text-right tabular-nums">{cantidad(d.abastecidos.residenciales)}</td>
                    </tr>
                    <tr>
                      <td colSpan={2}>No residenciales</td>
                      <td className="text-right tabular-nums">{cantidad(d.abastecidos.noResidenciales)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>

            <section className="rounded-xl border border-brand-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <h3 className="mb-2 text-sm font-semibold text-slate-800 dark:text-slate-200">Horas de {d.nombreMes.toLowerCase()}</h3>
              <table className="w-full text-sm">
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  <tr>
                    <td className="py-1.5 pr-3">Horas del mes ({d.horasMes / 24} días × 24)</td>
                    <td className="py-1.5 text-right tabular-nums">{fmtHoras(d.horasMes)}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 pr-3">
                      Suspensiones del servicio ({d.suspensiones.length})
                    </td>
                    <td className="py-1.5 text-right tabular-nums">− {fmtHoras(d.horasSuspension)}</td>
                  </tr>
                </tbody>
                <tfoot className="border-t border-slate-200 font-semibold dark:border-slate-700">
                  <tr>
                    <td className="pt-2">Horas que se abasteció</td>
                    <td className="pt-2 text-right tabular-nums">{fmtHoras(d.horasAbastecidas)}</td>
                  </tr>
                </tfoot>
              </table>
              <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                Cada suspensión se cuenta completa en el mes de su fecha, y las horas de varias suspensiones se suman aunque se hayan
                cruzado en el tiempo.
              </p>
            </section>
          </div>

          <section className="rounded-xl border border-brand-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">Suspensiones de {d.nombreMes.toLowerCase()}</h3>
              {puedeVerSuspensiones && (
                <Link to="/interrupciones" className="text-xs font-medium text-brand-600 hover:underline dark:text-brand-400">
                  Ir a Suspensiones del servicio
                </Link>
              )}
            </div>
            {d.suspensiones.length === 0 ? (
              <EmptyState mensaje="No hay suspensiones registradas este mes: el servicio se abasteció todas las horas." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
                      <th className="py-1.5 pr-3 font-medium">Fecha</th>
                      <th className="py-1.5 pr-3 font-medium">Tipo</th>
                      <th className="py-1.5 pr-3 text-right font-medium">Horas</th>
                      <th className="hidden py-1.5 font-medium sm:table-cell">Barrios</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {d.suspensiones.map((s) => {
                      const barrios = s.barrios.length ? s.barrios.join(", ") : "—";
                      return (
                        <tr key={s.id}>
                          <td className="py-1.5 pr-3 align-top sm:whitespace-nowrap">{fmtFecha(s.fecha)}</td>
                          <td className="py-1.5 pr-3 align-top">
                            {s.tipoNombre}
                            {/* En el celular los barrios van debajo del tipo para que la tabla no se salga de la pantalla. */}
                            <div className="text-xs text-slate-500 dark:text-slate-400 sm:hidden">{barrios}</div>
                          </td>
                          <td className="py-1.5 pr-3 text-right align-top tabular-nums">{fmtHoras(s.horas)}</td>
                          <td className="hidden py-1.5 align-top sm:table-cell">{barrios}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
