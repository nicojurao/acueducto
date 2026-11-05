import { useEffect, useRef, useState } from "react";
import { Activity, ArrowLeft, CalendarRange, ChevronLeft, ChevronRight, Clock, Download, Pencil, Plus, Siren, Trash2 } from "lucide-react";
import { api, InterrupcionServicio, ResumenAnual } from "../api/client";
import { useAuth } from "../contexts/AuthContext";
import { useToast } from "../contexts/ToastContext";
import { useConfirm } from "../components/ConfirmModal";
import { inputClass } from "../lib/ui";
import { fmtFecha } from "../lib/fecha";
import { NOMBRES_MES, TIPOS_INTERRUPCION, fmtHoras, nombreTipoInterrupcion, rangoDeMes, rangoDelAnio } from "../lib/interrupciones";
import KpiCard from "../components/KpiCard";
import EmptyState from "../components/EmptyState";
import { SkeletonLista } from "../components/Skeleton";
import InterrupcionModal from "../components/interrupciones/InterrupcionModal";
import TarjetaMes from "../components/interrupciones/TarjetaMes";

const POR_PAGINA = 30;

// Qué se está viendo: el año con una tarjeta por mes (inicio), la lista de un mes, o la lista de un rango de
// fechas que la persona elige. La lista solo aparece en los dos últimos casos.
type Vista = { tipo: "anio" } | { tipo: "mes"; mes: number } | { tipo: "rango" };

// Suspensiones (cortes de agua) del servicio de acueducto que se reportan al SUI: se registran con su fecha,
// tipo, barrios afectados y horas, y de acá sale el archivo .csv que se sube al SUI. NO es la suspensión de un
// suscriptor por mora (esa vive en /suspensiones).
export default function InterrupcionesPage() {
  const { usuario } = useAuth();
  const { mostrarError } = useToast();
  const { pedirConfirmacion, modal } = useConfirm();
  const puedeEditar = usuario?.permisos?.includes("interrupciones_avanzado") ?? false;
  const anioActual = new Date().getFullYear();
  const mesActual = new Date().getMonth() + 1;

  const [anio, setAnio] = useState(anioActual);
  const [vista, setVista] = useState<Vista>({ tipo: "anio" });
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [tipo, setTipo] = useState<number | "">("");
  const [pagina, setPagina] = useState(1);

  const [resumen, setResumen] = useState<ResumenAnual | null>(null);
  const [cargandoResumen, setCargandoResumen] = useState(true);
  const [filas, setFilas] = useState<InterrupcionServicio[]>([]);
  const [total, setTotal] = useState(0);
  const [horas, setHoras] = useState(0);
  const [cargando, setCargando] = useState(false);
  const [abierta, setAbierta] = useState<InterrupcionServicio | "nueva" | null>(null);
  const [descargando, setDescargando] = useState<string | null>(null);
  const peticionLista = useRef(0);
  const peticionResumen = useRef(0);

  const enLista = vista.tipo !== "anio";
  const mesElegido = vista.tipo === "mes" ? vista.mes : 0;
  const rango =
    vista.tipo === "mes" ? rangoDeMes(anio, vista.mes) : vista.tipo === "rango" ? { desde, hasta } : rangoDelAnio(anio);

  function cargarResumen() {
    const id = ++peticionResumen.current;
    setCargandoResumen(true);
    api.interrupciones
      .resumenAnual(anio)
      .then((r) => id === peticionResumen.current && setResumen(r))
      .catch((err) => id === peticionResumen.current && mostrarError(err, "cargar el resumen del año"))
      .finally(() => id === peticionResumen.current && setCargandoResumen(false));
  }

  function cargarLista() {
    if (vista.tipo === "anio") return;
    const id = ++peticionLista.current;
    setCargando(true);
    api.interrupciones
      .listar({ desde: rango.desde || undefined, hasta: rango.hasta || undefined, tipo: tipo || undefined }, pagina, POR_PAGINA)
      .then((r) => {
        if (id !== peticionLista.current) return; // respuesta de un filtro anterior
        setFilas(r.data);
        setTotal(r.total);
        setHoras(r.resumen.horas);
      })
      .catch((err) => id === peticionLista.current && mostrarError(err, "cargar las suspensiones"))
      .finally(() => id === peticionLista.current && setCargando(false));
  }

  useEffect(cargarResumen, [anio]);
  useEffect(() => setPagina(1), [vista.tipo, mesElegido, anio, desde, hasta, tipo]);
  useEffect(cargarLista, [vista.tipo, mesElegido, anio, desde, hasta, tipo, pagina]);

  // Después de crear, editar o borrar: las tarjetas del año y, si se está viendo, la lista.
  function recargar() {
    cargarResumen();
    cargarLista();
  }

  async function descargar(clave: string, filtros: { desde?: string; hasta?: string }) {
    setDescargando(clave);
    try {
      await api.interrupciones.exportarCsv(filtros);
    } catch (err) {
      mostrarError(err, "descargar el archivo del SUI");
    } finally {
      setDescargando(null);
    }
  }

  function borrar(i: InterrupcionServicio) {
    pedirConfirmacion(
      `¿Borrar la suspensión del ${fmtFecha(i.fecha, { day: "2-digit", month: "2-digit", year: "numeric" })} (${i.afectados.toLocaleString("es-CO")} afectados, ${fmtHoras(i.horas)} h)? Ya no saldrá en el archivo del SUI.`,
      async () => {
        await api.interrupciones.borrar(i.id);
        recargar();
      },
      { textoConfirmar: "Borrar", textoExito: "Suspensión borrada", variante: "peligro" }
    );
  }

  // Al cambiar de vista se vacía la lista para no mostrar, mientras carga, las filas de la vista anterior.
  function cambiarVista(nueva: Vista) {
    setFilas([]);
    setTotal(0);
    setHoras(0);
    setTipo("");
    setVista(nueva);
  }

  const abrirMes = (mes: number) => cambiarVista({ tipo: "mes", mes });
  const volver = () => cambiarVista({ tipo: "anio" });

  function abrirRango() {
    const r = rangoDelAnio(anio);
    setDesde(r.desde);
    setHasta(r.hasta);
    cambiarVista({ tipo: "rango" });
  }

  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const promedio = total > 0 ? horas / total : 0;
  const maximoMes = Math.max(0, ...(resumen?.meses.map((m) => m.suspensiones) ?? [0]));
  const aniosDisponibles = resumen?.anios ?? [anio];

  const tituloLista = vista.tipo === "mes" ? `${NOMBRES_MES[vista.mes - 1]} de ${anio}` : "Rango personalizado";

  const textoBarrios = (i: InterrupcionServicio) => {
    if (i.barrios.length === 0) return i.importada ? "Importada (sin detalle de barrios)" : "—";
    return i.barrios.length <= 3 ? i.barrios.map((b) => b.nombre).join(", ") : `${i.barrios.length} barrios`;
  };
  const titleBarrios = (i: InterrupcionServicio) => i.barrios.map((b) => `${b.nombre} (${b.suscriptores.toLocaleString("es-CO")})`).join("\n") || undefined;

  const acciones = (i: InterrupcionServicio) =>
    puedeEditar && (
      <div className="flex items-center justify-end gap-1">
        <button type="button" onClick={() => setAbierta(i)} aria-label="Editar" className="rounded-full p-2 text-slate-500 hover:bg-slate-100 hover:text-brand-700 dark:text-slate-400 dark:hover:bg-slate-800">
          <Pencil className="h-4 w-4" />
        </button>
        <button type="button" onClick={() => borrar(i)} aria-label="Borrar" className="rounded-full p-2 text-slate-500 hover:bg-red-50 hover:text-red-600 dark:text-slate-400 dark:hover:bg-red-500/10">
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    );

  // El botón de descargar sigue lo que se está viendo: el año, el mes o el rango.
  const sinDatosQueBajar = enLista ? total === 0 : (resumen?.total.suspensiones ?? 0) === 0;
  const etiquetaDescarga = vista.tipo === "anio" ? `Descargar CSV ${anio}` : vista.tipo === "mes" ? `Descargar CSV de ${NOMBRES_MES[vista.mes - 1].toLowerCase()}` : "Descargar CSV del rango";

  return (
    <div className="p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Siren className="h-5 w-5 text-brand-600 dark:text-brand-400" />
            <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">Suspensiones del servicio</h1>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Cortes de agua por barrio que se reportan al SUI. De acá sale el archivo .csv.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => descargar("actual", rango)}
            disabled={descargando !== null || sinDatosQueBajar}
            className="inline-flex items-center gap-1.5 rounded-lg border border-brand-600 px-3 py-2 text-sm font-medium text-brand-700 hover:bg-brand-50 disabled:opacity-50 dark:border-brand-400 dark:text-brand-300 dark:hover:bg-slate-800"
          >
            <Download className="h-4 w-4" />
            {descargando === "actual" ? "Generando..." : etiquetaDescarga}
          </button>
          {puedeEditar && (
            <button type="button" onClick={() => setAbierta("nueva")} className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-500">
              <Plus className="h-4 w-4" />
              Registrar suspensión
            </button>
          )}
        </div>
      </div>

      {!enLista ? (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
              Año
              <select value={anio} onChange={(e) => setAnio(Number(e.target.value))} className={inputClass} aria-label="Año">
                {aniosDisponibles.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={abrirRango}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <CalendarRange className="h-4 w-4" />
              Rango personalizado
            </button>
            {resumen && (
              <p className="text-sm text-slate-600 dark:text-slate-400">
                <strong className="text-slate-900 dark:text-slate-100">{resumen.total.suspensiones.toLocaleString("es-CO")}</strong>{" "}
                {resumen.total.suspensiones === 1 ? "suspensión" : "suspensiones"} en {resumen.anio}
                {resumen.total.suspensiones > 0 && <> · {fmtHoras(resumen.total.horas)} h sin servicio</>}
              </p>
            )}
          </div>

          {cargandoResumen && !resumen ? (
            <SkeletonLista />
          ) : (
            <div className={`grid grid-cols-2 gap-2 transition-opacity sm:grid-cols-3 sm:gap-3 lg:grid-cols-4 ${cargandoResumen ? "opacity-60" : ""}`}>
              {(resumen?.meses ?? []).map((m) => (
                <TarjetaMes
                  key={m.mes}
                  nombre={NOMBRES_MES[m.mes - 1]}
                  suspensiones={m.suspensiones}
                  horas={m.horas}
                  maximo={maximoMes}
                  esActual={anio === anioActual && m.mes === mesActual}
                  descargando={descargando === `mes-${m.mes}`}
                  onAbrir={() => abrirMes(m.mes)}
                  onDescargar={() => descargar(`mes-${m.mes}`, rangoDeMes(anio, m.mes))}
                />
              ))}
            </div>
          )}
          <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">Abre un mes para ver sus suspensiones. El icono de cada tarjeta baja el CSV del SUI de ese mes.</p>
        </>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={volver}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ArrowLeft className="h-4 w-4" />
              {anio}
            </button>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{tituloLista}</h2>
          </div>

          <div className="mb-4 grid grid-cols-3 gap-2 sm:gap-3">
            <KpiCard label="Total" value={total.toLocaleString("es-CO")} icon={Siren} hint="suspensiones" />
            <KpiCard label="Horas" value={fmtHoras(horas)} icon={Clock} hint="sin servicio" />
            <KpiCard label="Promedio" value={`${fmtHoras(promedio)} h`} icon={Activity} hint="por suspensión" />
          </div>

          <div className="mb-3 flex flex-wrap items-end gap-2">
            {vista.tipo === "rango" && (
              <>
                <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                  Desde
                  <input type="date" value={desde} max={hasta || undefined} onChange={(e) => setDesde(e.target.value)} className={inputClass} />
                </label>
                <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                  Hasta
                  <input type="date" value={hasta} min={desde || undefined} onChange={(e) => setHasta(e.target.value)} className={inputClass} />
                </label>
              </>
            )}
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 dark:text-slate-300">
              Tipo
              <select value={tipo} onChange={(e) => setTipo(e.target.value ? Number(e.target.value) : "")} className={`${inputClass} max-w-[16rem]`}>
                <option value="">Todos los tipos</option>
                {TIPOS_INTERRUPCION.map((t) => (
                  <option key={t.codigo} value={t.codigo}>
                    {t.codigo}. {t.corto}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {vista.tipo === "rango" && (
            <p className="mb-3 text-[11px] text-slate-500 dark:text-slate-400">El CSV del SUI se genera con este rango de fechas (si dejas las fechas vacías, baja todo el histórico).</p>
          )}

          {cargando && filas.length === 0 ? (
            <SkeletonLista />
          ) : filas.length === 0 ? (
            <EmptyState mensaje="No hay suspensiones con estos filtros." icon={Siren} />
          ) : (
            <div className={`transition-opacity ${cargando ? "opacity-60" : ""}`}>
              {/* Celular: una tarjeta por suspensión */}
              <ul className="space-y-2 sm:hidden">
                {filas.map((i) => (
                  <li key={i.id} className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{fmtFecha(i.fecha, { day: "2-digit", month: "2-digit", year: "numeric" })}</div>
                        <div className="text-xs text-slate-600 dark:text-slate-400">
                          {i.tipo}. {nombreTipoInterrupcion(i.tipo)}
                        </div>
                      </div>
                      {acciones(i)}
                    </div>
                    <div className="mt-1 break-words text-xs text-slate-600 dark:text-slate-400">{textoBarrios(i)}</div>
                    <div className="mt-2 flex gap-4 text-sm">
                      <span>
                        <strong>{i.afectados.toLocaleString("es-CO")}</strong> <span className="text-xs text-slate-500">afectados</span>
                      </span>
                      <span>
                        <strong>{fmtHoras(i.horas)}</strong> <span className="text-xs text-slate-500">horas</span>
                      </span>
                    </div>
                  </li>
                ))}
              </ul>

              {/* Pantalla grande: tabla */}
              <div className="hidden overflow-x-auto rounded-xl border border-brand-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:block">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-brand-100 bg-brand-50 text-left text-brand-800 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
                      <th className="px-3 py-2.5 font-medium">Fecha</th>
                      <th className="px-3 py-2.5 font-medium">Tipo</th>
                      <th className="px-3 py-2.5 font-medium">Barrios</th>
                      <th className="px-3 py-2.5 text-right font-medium">Afectados</th>
                      <th className="px-3 py-2.5 text-right font-medium">Horas</th>
                      {puedeEditar && <th className="px-3 py-2.5" />}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filas.map((i) => (
                      <tr key={i.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="whitespace-nowrap px-3 py-2.5">{fmtFecha(i.fecha, { day: "2-digit", month: "2-digit", year: "numeric" })}</td>
                        <td className="px-3 py-2.5">
                          <span className="text-slate-500 dark:text-slate-400">{i.tipo}.</span> {nombreTipoInterrupcion(i.tipo)}
                        </td>
                        <td className="max-w-xs px-3 py-2.5 text-slate-600 dark:text-slate-400" title={titleBarrios(i)}>
                          <span className="line-clamp-2">{textoBarrios(i)}</span>
                          {i.observaciones && !i.importada && <span className="block truncate text-xs text-slate-500">{i.observaciones}</span>}
                        </td>
                        <td className="px-3 py-2.5 text-right font-medium">{i.afectados.toLocaleString("es-CO")}</td>
                        <td className="px-3 py-2.5 text-right">{fmtHoras(i.horas)}</td>
                        {puedeEditar && <td className="px-3 py-1.5">{acciones(i)}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {total > POR_PAGINA && (
            <div className="mt-3 flex items-center justify-between text-sm text-slate-600 dark:text-slate-400">
              <span>
                {total} suspensiones · página {pagina} de {paginas}
              </span>
              <div className="flex items-center gap-2">
                <button type="button" disabled={pagina <= 1} onClick={() => setPagina((p) => p - 1)} className="rounded-lg border border-slate-300 p-1.5 disabled:opacity-40 dark:border-slate-700" aria-label="Página anterior">
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button type="button" disabled={pagina >= paginas} onClick={() => setPagina((p) => p + 1)} className="rounded-lg border border-slate-300 p-1.5 disabled:opacity-40 dark:border-slate-700" aria-label="Página siguiente">
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {abierta && (
        <InterrupcionModal
          interrupcion={abierta === "nueva" ? null : abierta}
          onClose={() => setAbierta(null)}
          onGuardada={() => {
            setAbierta(null);
            recargar();
          }}
        />
      )}
      {modal}
    </div>
  );
}
