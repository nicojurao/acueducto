import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Clock, Download, Pencil, Plus, Siren, Trash2, Activity } from "lucide-react";
import { api, InterrupcionServicio } from "../api/client";
import { useAuth } from "../contexts/AuthContext";
import { useToast } from "../contexts/ToastContext";
import { useConfirm } from "../components/ConfirmModal";
import { inputClass } from "../lib/ui";
import { fmtFecha } from "../lib/fecha";
import { TIPOS_INTERRUPCION, fmtHoras, nombreTipoInterrupcion, rangoDelAnio, rangoDelMes } from "../lib/interrupciones";
import KpiCard from "../components/KpiCard";
import EmptyState from "../components/EmptyState";
import { SkeletonLista } from "../components/Skeleton";
import InterrupcionModal from "../components/interrupciones/InterrupcionModal";

const POR_PAGINA = 30;

// Suspensiones (cortes de agua) del servicio de acueducto que se reportan al SUI: se registran con su fecha,
// tipo, barrios afectados y horas, y de acá sale el archivo .csv que se sube al SUI. NO es la suspensión de un
// suscriptor por mora (esa vive en /suspensiones).
export default function InterrupcionesPage() {
  const { usuario } = useAuth();
  const { mostrar, mostrarError } = useToast();
  const { pedirConfirmacion, modal } = useConfirm();
  const puedeEditar = usuario?.permisos?.includes("interrupciones_avanzado") ?? false;

  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [tipo, setTipo] = useState<number | "">("");
  const [pagina, setPagina] = useState(1);
  const [filas, setFilas] = useState<InterrupcionServicio[]>([]);
  const [total, setTotal] = useState(0);
  const [horas, setHoras] = useState(0);
  const [cargando, setCargando] = useState(true);
  const [abierta, setAbierta] = useState<InterrupcionServicio | "nueva" | null>(null);
  const [descargando, setDescargando] = useState(false);
  const peticion = useRef(0);

  function cargar() {
    const id = ++peticion.current;
    setCargando(true);
    api.interrupciones
      .listar({ desde: desde || undefined, hasta: hasta || undefined, tipo: tipo || undefined }, pagina, POR_PAGINA)
      .then((r) => {
        if (id !== peticion.current) return; // respuesta de un filtro anterior
        setFilas(r.data);
        setTotal(r.total);
        setHoras(r.resumen.horas);
      })
      .catch((err) => id === peticion.current && mostrarError(err, "cargar las suspensiones"))
      .finally(() => id === peticion.current && setCargando(false));
  }

  useEffect(() => setPagina(1), [desde, hasta, tipo]);
  useEffect(cargar, [desde, hasta, tipo, pagina]);

  async function descargar() {
    setDescargando(true);
    try {
      await api.interrupciones.exportarCsv({ desde: desde || undefined, hasta: hasta || undefined });
    } catch (err) {
      mostrarError(err, "descargar el archivo del SUI");
    } finally {
      setDescargando(false);
    }
  }

  function borrar(i: InterrupcionServicio) {
    pedirConfirmacion(
      `¿Borrar la suspensión del ${fmtFecha(i.fecha, { day: "2-digit", month: "2-digit", year: "numeric" })} (${i.afectados.toLocaleString("es-CO")} afectados, ${fmtHoras(i.horas)} h)? Ya no saldrá en el archivo del SUI.`,
      async () => {
        await api.interrupciones.borrar(i.id);
        cargar();
      },
      { textoConfirmar: "Borrar", textoExito: "Suspensión borrada", variante: "peligro" }
    );
  }

  function aplicarRango(r: { desde: string; hasta: string } | null) {
    setDesde(r?.desde ?? "");
    setHasta(r?.hasta ?? "");
  }

  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const promedio = total > 0 ? horas / total : 0;
  const sinFiltros = !desde && !hasta && !tipo;
  const chip = "rounded-full border border-slate-300 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800";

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
            onClick={descargar}
            disabled={descargando || total === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-brand-600 px-3 py-2 text-sm font-medium text-brand-700 hover:bg-brand-50 disabled:opacity-50 dark:border-brand-400 dark:text-brand-300 dark:hover:bg-slate-800"
          >
            <Download className="h-4 w-4" />
            {descargando ? "Generando..." : "Descargar CSV del SUI"}
          </button>
          {puedeEditar && (
            <button type="button" onClick={() => setAbierta("nueva")} className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-500">
              <Plus className="h-4 w-4" />
              Registrar suspensión
            </button>
          )}
        </div>
      </div>

      <div className="mb-4 grid grid-cols-3 gap-2 sm:gap-3">
        <KpiCard label="Total" value={total.toLocaleString("es-CO")} icon={Siren} hint={sinFiltros ? "suspensiones" : "con estos filtros"} />
        <KpiCard label="Horas" value={fmtHoras(horas)} icon={Clock} hint="sin servicio" />
        <KpiCard label="Promedio" value={`${fmtHoras(promedio)} h`} icon={Activity} hint="por suspensión" />
      </div>

      <div className="mb-3 flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 dark:text-slate-300">
          Desde
          <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className={inputClass} />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 dark:text-slate-300">
          Hasta
          <input type="date" value={hasta} min={desde || undefined} onChange={(e) => setHasta(e.target.value)} className={inputClass} />
        </label>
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
        <div className="flex flex-wrap gap-1.5 pb-0.5">
          <button type="button" className={chip} onClick={() => aplicarRango(rangoDelMes(0))}>
            Este mes
          </button>
          <button type="button" className={chip} onClick={() => aplicarRango(rangoDelMes(1))}>
            Mes pasado
          </button>
          <button type="button" className={chip} onClick={() => aplicarRango(rangoDelAnio())}>
            Este año
          </button>
          <button type="button" className={chip} onClick={() => { aplicarRango(null); setTipo(""); }} disabled={sinFiltros}>
            Quitar filtros
          </button>
        </div>
      </div>
      <p className="mb-3 text-[11px] text-slate-500 dark:text-slate-400">El archivo del SUI se genera con el mismo rango de fechas que ves aquí (sin fechas, baja todo el histórico).</p>

      {cargando && filas.length === 0 ? (
        <SkeletonLista />
      ) : filas.length === 0 ? (
        <EmptyState mensaje={sinFiltros ? "Todavía no hay suspensiones registradas." : "No hay suspensiones con estos filtros."} icon={Siren} />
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

      {abierta && (
        <InterrupcionModal
          interrupcion={abierta === "nueva" ? null : abierta}
          onClose={() => setAbierta(null)}
          onGuardada={() => {
            setAbierta(null);
            cargar();
          }}
        />
      )}
      {modal}
    </div>
  );
}
