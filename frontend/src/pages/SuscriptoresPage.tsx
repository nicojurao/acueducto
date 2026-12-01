import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Search,
  Users,
  Upload,
  ChevronLeft,
  ChevronRight,
  X,
  SlidersHorizontal,
  MapPin,
  Plus,
  Trash2,
  Pencil,
  Download,
} from "lucide-react";
import {
  api,
  Suscriptor,
  Barrio,
  Estrato,
  Tercero,
  ESTADO_FACTURACION_LABELS,
  ESTADO_FACTURACION_COLORS,
  ESTADO_PREDIO_LABELS,
  ESTADO_PREDIO_COLORS,
  cargarEstratos,
} from "../api/client";
import SuscriptorDetailModal from "../components/SuscriptorDetailModal";
import NuevoSuscriptorModal from "../components/NuevoSuscriptorModal";
import ImportExcelModal from "../components/ImportExcelModal";
import ListCard from "../components/ListCard";
import { useConfirm, useErrorHandler } from "../components/ConfirmModal";
import { useEsMovil } from "../lib/useEsMovil";
import { SkeletonTabla, SkeletonLista } from "../components/Skeleton";
import BusquedaInput from "../components/BusquedaInput";
import { useFilasAutoajustadas } from "../lib/useFilasAutoajustadas";
import ThOrdenable, { Orden, alternarOrden } from "../components/ThOrdenable";
import { useAuth } from "../contexts/AuthContext";
import { inputClass } from "../lib/ui";
import EmptyState from "../components/EmptyState";
import { leerSnapshot, listarSuscriptoresOffline, listarTercerosOffline } from "../lib/offlineSnapshot";

const TAMANOS_PAGINA = [5, 10, 25, 50, 100];

const TABS = [
  { id: "listado", label: "Listado" },
  { id: "terceros", label: "Terceros" },
  { id: "barrios", label: "Barrios y estratos" },
] as const;
type TabId = (typeof TABS)[number]["id"];

export default function SuscriptoresPage() {
  const [tab, setTab] = useState<TabId>("listado");
  const { usuario } = useAuth();
  // "Barrios y estratos" es un catálogo administrativo, no un dato de consulta — solo se
  // muestra a quien puede editar suscriptores, igual que el resto de acciones de escritura de
  // esta pantalla (no tiene permiso propio, se apoya en "suscriptores_avanzado").
  const tabsVisibles = TABS.filter(
    (t) => t.id !== "barrios" || usuario?.permisos?.includes("suscriptores_avanzado")
  );

  return (
    <div>
      <h1 className="mb-3 flex items-center gap-2 text-xl font-bold sm:mb-5 sm:text-2xl">
        <Users className="h-6 w-6 text-brand-500" />
        Suscriptores
      </h1>

      <div className="mb-4 flex gap-2 border-b border-slate-200 dark:border-slate-800 sm:mb-6">
        {tabsVisibles.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${
              tab === t.id
                ? "border-brand-500 text-brand-600"
                : "border-transparent text-slate-700 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "listado" && <ListadoTab />}
      {tab === "terceros" && <TercerosTab />}
      {tab === "barrios" && usuario?.permisos?.includes("suscriptores_avanzado") && <BarriosEstratosTab />}
    </div>
  );
}

function ListadoTab() {
  const [searchParams] = useSearchParams();
  const esMovil = useEsMovil();
  const { usuario } = useAuth();
  const puedeEditar = usuario?.permisos?.includes("suscriptores_avanzado") ?? false;
  const [suscriptores, setSuscriptores] = useState<Suscriptor[]>([]);
  const [total, setTotal] = useState(0);
  const [pagina, setPagina] = useState(1);
  const { contenedorRef, filas: filasAuto } = useFilasAutoajustadas(esMovil ? 132 : 44, { minimo: esMovil ? 3 : 6 });
  // Derivado en vez de sincronizado con un efecto aparte: con un useState+useEffect propios,
  // el primer render usaba un default fijo (10) mientras el hook todavía no había medido la
  // pantalla, y el efecto de sincronización recién corregía el valor un instante después — eso
  // disparaba el fetch de la tabla DOS veces (una con el default, otra con el valor ya ajustado).
  // Al derivarlo directo de filasAuto, el efecto de carga ve el valor final desde la primera vez.
  const [porPaginaManual, setPorPaginaManual] = useState<number | null>(null);
  const porPagina = porPaginaManual ?? filasAuto;
  const [filtro, setFiltro] = useState("");
  const [filtroDebounced, setFiltroDebounced] = useState(filtro);
  // El query param (?estado=..., al llegar desde el Dashboard) le gana al filtro recordado.
  const [estadoFiltro, setEstadoFiltro] = useState("");
  const [barrioFiltro, setBarrioFiltro] = useState("");
  const [estratoFiltro, setEstratoFiltro] = useState("");
  const [estadoPredioFiltro, setEstadoPredioFiltro] = useState("");
  const [conCotitularFiltro, setConCotitularFiltro] = useState("");
  useEffect(() => {
    const e = searchParams.get("estado");
    if (e) setEstadoFiltro(e);
    const b = searchParams.get("barrio");
    if (b) setBarrioFiltro(b);
    const es = searchParams.get("estrato");
    if (es) setEstratoFiltro(es);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);
  const [barrios, setBarrios] = useState<{ id: number; nombre: string }[]>([]);
  const [estratos, setEstratos] = useState<Estrato[]>([]);
  const [filtrosAbiertos, setFiltrosAbiertos] = useState(false);
  const [importAbierto, setImportAbierto] = useState(false);
  const [nuevoAbierto, setNuevoAbierto] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [detalleId, setDetalleId] = useState<number | null>(null);
  const [seleccionados, setSeleccionados] = useState<Set<number>>(new Set());
  const [orden, setOrden] = useState<Orden>({ campo: "codigo", dir: "asc" });
  // Cuándo se generó el snapshot que se está mostrando — solo tiene valor cuando el fetch al
  // servidor falló y se usó el "Modo de salida" (IndexedDB) como respaldo, ver cargar().
  const [datosDesdeSnapshot, setDatosDesdeSnapshot] = useState<string | null>(null);

  function alternarSeleccion(id: number) {
    setSeleccionados((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function alternarSeleccionTodos() {
    setSeleccionados((prev) =>
      prev.size === suscriptores.length ? new Set() : new Set(suscriptores.map((s) => s.id))
    );
  }

  useEffect(() => {
    api.suscriptores.barrios().then(setBarrios);
    api.estratos.list().then(setEstratos);
  }, []);

  // Llegar acá con ?suscriptorId=123 (ej. desde "Medidores" al abrir uno instalado) abre de una
  // vez la ficha de ese suscriptor, sin esperar a que aparezca en la tabla paginada/filtrada.
  useEffect(() => {
    const sid = searchParams.get("suscriptorId");
    if (sid) setDetalleId(Number(sid));
  }, [searchParams]);

  useEffect(() => {
    const t = setTimeout(() => setFiltroDebounced(filtro), 300);
    return () => clearTimeout(t);
  }, [filtro]);

  useEffect(() => {
    setPagina(1);
  }, [filtroDebounced, estadoFiltro, barrioFiltro, estratoFiltro, estadoPredioFiltro, conCotitularFiltro, porPagina]);

  // Cuando cambian varios filtros seguido (ej. llegar desde el Dashboard con ?estado=X dispara
  // un fetch sin filtro y, apenas después, otro ya filtrado), las respuestas pueden llegar
  // DESORDENADAS: la más lenta (normalmente la que trae más resultados, sin filtrar) puede
  // resolver después que la más rápida y pisar la vista con datos viejos. peticionIdRef guarda
  // cuál es la petición más reciente; si una respuesta llega y ya no es la última pedida, se
  // descarta en silencio en vez de aplicarse.
  const peticionIdRef = useRef(0);
  async function cargar() {
    const idPeticion = ++peticionIdRef.current;
    setCargando(true);
    const filtros = {
      q: filtroDebounced,
      estadoFacturacion: estadoFiltro,
      barrioId: barrioFiltro ? Number(barrioFiltro) : undefined,
      estratoId: estratoFiltro ? Number(estratoFiltro) : undefined,
      estadoPredio: estadoPredioFiltro,
      conCotitular: conCotitularFiltro === "1",
      sort: orden.campo,
      dir: orden.dir,
    };
    try {
      const resultado = await api.suscriptores.listPaginado(pagina, porPagina, filtros);
      if (idPeticion !== peticionIdRef.current) return; // llegó una petición más nueva primero
      setSuscriptores(resultado.data);
      setTotal(resultado.total);
      setSeleccionados(new Set());
      setDatosDesdeSnapshot(null);
      setCargando(false);
    } catch {
      // Sin conexión: si se activó "Modo de salida" antes de salir, se reconstruye el listado
      // (con los mismos filtros/orden/paginación) desde el snapshot completo en IndexedDB en vez
      // de dejar la tabla cargando para siempre.
      const snapshot = await leerSnapshot();
      if (idPeticion !== peticionIdRef.current) return;
      if (snapshot) {
        const resultado = listarSuscriptoresOffline(snapshot, { pagina, porPagina, ...filtros });
        setSuscriptores(resultado.data);
        setTotal(resultado.total);
        setDatosDesdeSnapshot(snapshot.generadoEn);
      } else {
        setSuscriptores([]);
        setTotal(0);
      }
      setSeleccionados(new Set());
      setCargando(false);
    }
  }

  useEffect(() => {
    cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pagina, porPagina, filtroDebounced, estadoFiltro, barrioFiltro, estratoFiltro, estadoPredioFiltro, conCotitularFiltro, orden]);

  function limpiarFiltros() {
    setFiltro("");
    setEstadoFiltro("");
    setBarrioFiltro("");
    setEstratoFiltro("");
    setEstadoPredioFiltro("");
    setConCotitularFiltro("");
  }

  const hayFiltrosActivos =
    filtro !== "" ||
    estadoFiltro !== "" ||
    barrioFiltro !== "" ||
    estratoFiltro !== "" ||
    estadoPredioFiltro !== "" ||
    conCotitularFiltro !== "";
  const totalPaginas = Math.max(1, Math.ceil(total / porPagina));

  return (
    <div>
      {datosDesdeSnapshot && (
        <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-400">
          Sin conexión — mostrando datos del "Modo de salida" del{" "}
          {new Date(datosDesdeSnapshot).toLocaleString("es-CO", {
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          })}
          .
        </div>
      )}
      {puedeEditar && (
        <div className="mb-3 flex flex-wrap items-center gap-2 sm:mb-4">
          <button
            onClick={() => setNuevoAbierto(true)}
            className="btn-accion flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-500"
          >
            <Plus className="h-4 w-4" />
            Nuevo suscriptor
          </button>
          <button
            onClick={() => setImportAbierto((v) => !v)}
            className="flex items-center gap-1.5 rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Upload className="h-4 w-4" />
            Importar / exportar Excel
          </button>
          {seleccionados.size > 0 && (
            <button
              onClick={() => api.suscriptores.export([...seleccionados])}
              className="flex items-center gap-1.5 rounded-lg border border-brand-200 px-4 py-2 text-sm font-medium text-brand-700 hover:bg-brand-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Download className="h-4 w-4" />
              Exportar seleccionados ({seleccionados.size})
            </button>
          )}
        </div>
      )}

      {importAbierto && (
        <ImportExcelModal
          titulo="Importar suscriptores desde Excel"
          descripcion="Para cargar muchos suscriptores de una vez (uno a uno, usa «Nuevo suscriptor»). La clave es siempre el NUID: si ya existe, se actualizan los campos que vengan llenos en la fila; si no existe, se crea. Cada fila con IDENTIFICACION también se asocia a un Tercero: si ya hay uno con esa cédula/NIT se enlaza (dos NUID de la misma persona quedan bajo el mismo Tercero), si no existe se crea uno nuevo — pero si el suscriptor ya tenía un Tercero asignado, ese vínculo no se toca. Antes de importar, el archivo se valida (barrios y estratos contra el catálogo, NUID repetido, etc.)."
          nombreReporte="suscriptores_con_observaciones.xlsx"
          onExportarPlantilla={() => api.suscriptores.export()}
          onValidar={(file) => api.suscriptores.validarImport(file)}
          onImportar={(file) => api.suscriptores.import(file)}
          onCerrar={() => setImportAbierto(false)}
          onImportado={() => cargar()}
        />
      )}

      <div className="mb-3 flex flex-col gap-3 sm:mb-4">
        <div className="flex items-center gap-2">
          <BusquedaInput
            placeholder="Buscar por nombre, NUID o ruta..."
            value={filtro}
            onChange={setFiltro}
            className="w-full max-w-sm"
          />
          <button
            onClick={() => setFiltrosAbiertos((v) => !v)}
            className="flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 md:hidden"
          >
            <SlidersHorizontal className="h-4 w-4" />
            Filtros
            {hayFiltrosActivos && <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />}
          </button>
        </div>
        <div className={`${filtrosAbiertos ? "flex" : "hidden"} flex-wrap items-center gap-3 md:flex`}>
          <select value={estadoFiltro} onChange={(e) => setEstadoFiltro(e.target.value)} className={inputClass}>
            <option value="">Todos los estados</option>
            {Object.entries(ESTADO_FACTURACION_LABELS).map(([valor, label]) => (
              <option key={valor} value={valor}>
                {label}
              </option>
            ))}
          </select>
          <select value={barrioFiltro} onChange={(e) => setBarrioFiltro(e.target.value)} className={inputClass}>
            <option value="">Todos los barrios</option>
            {barrios.map((b) => (
              <option key={b.id} value={b.id}>
                {b.nombre}
              </option>
            ))}
          </select>
          <select value={estratoFiltro} onChange={(e) => setEstratoFiltro(e.target.value)} className={inputClass}>
            <option value="">Todos los estratos</option>
            {estratos.map((e) => (
              <option key={e.id} value={e.id}>
                {e.codigo} — {e.etiqueta}
              </option>
            ))}
          </select>
          <select
            value={estadoPredioFiltro}
            onChange={(e) => setEstadoPredioFiltro(e.target.value)}
            className={inputClass}
          >
            <option value="">Predio: todos</option>
            {Object.entries(ESTADO_PREDIO_LABELS).map(([valor, label]) => (
              <option key={valor} value={valor}>
                {label}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={conCotitularFiltro === "1"}
              onChange={(e) => setConCotitularFiltro(e.target.checked ? "1" : "")}
              className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500 dark:border-slate-700"
            />
            Con cotitular
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
            Mostrar
            <select
              value={porPagina}
              onChange={(e) => setPorPaginaManual(Number(e.target.value))}
              className={inputClass}
            >
              {/* El valor calculado automáticamente al cargar (para llenar la pantalla justo)
                  no suele coincidir con los tamaños fijos — se agrega como opción propia para
                  que el selector lo muestre correctamente en vez de quedar en blanco. */}
              {[...new Set([porPagina, ...TAMANOS_PAGINA])]
                .sort((a, b) => a - b)
                .map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
            </select>
          </label>
          {hayFiltrosActivos && (
            <button
              onClick={limpiarFiltros}
              className="flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
              Limpiar filtros
            </button>
          )}
        </div>
      </div>

      <div ref={contenedorRef} />
      {cargando && suscriptores.length === 0 ? (
        <>
          <div className="hidden md:block">
            <SkeletonTabla columnas={7} filas={porPagina} />
          </div>
          <div className="md:hidden">
            <SkeletonLista filas={Math.min(porPagina, 5)} />
          </div>
        </>
      ) : (
        <>
          {/* Al cambiar de página o filtro con datos ya en pantalla, se atenúa la tabla en vez de
              reemplazarla por el skeleton — evita el parpadeo de "pantalla en blanco" repetido. */}
          <div
            className={`transition-opacity duration-150 ${cargando ? "pointer-events-none opacity-40" : "opacity-100"}`}
          >
          <div className="hidden md:block overflow-x-auto rounded-xl border border-brand-200 bg-white shadow-sm animate-content-in dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-brand-100 bg-brand-50 text-left text-brand-800 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
                  {puedeEditar && (
                    <th className="w-8 px-3 py-2 sm:px-4 sm:py-3">
                      <input
                        type="checkbox"
                        checked={suscriptores.length > 0 && seleccionados.size === suscriptores.length}
                        onChange={alternarSeleccionTodos}
                        className="h-4 w-4 rounded border-slate-300"
                      />
                    </th>
                  )}
                  <ThOrdenable campo="codigo" orden={orden} onOrdenar={(c) => setOrden(alternarOrden(orden, c))}>NUID</ThOrdenable>
                  <ThOrdenable campo="nombre" orden={orden} onOrdenar={(c) => setOrden(alternarOrden(orden, c))}>Nombre</ThOrdenable>
                  <ThOrdenable campo="ruta" orden={orden} onOrdenar={(c) => setOrden(alternarOrden(orden, c))}>Ruta</ThOrdenable>
                  <ThOrdenable campo="barrio" orden={orden} onOrdenar={(c) => setOrden(alternarOrden(orden, c))} className="hidden px-4 py-3 font-medium md:table-cell">Barrio</ThOrdenable>
                  <ThOrdenable campo="estrato" orden={orden} onOrdenar={(c) => setOrden(alternarOrden(orden, c))} className="hidden px-4 py-3 font-medium md:table-cell">Estrato</ThOrdenable>
                  <ThOrdenable campo="estadoPredio" orden={orden} onOrdenar={(c) => setOrden(alternarOrden(orden, c))} className="hidden px-4 py-3 font-medium md:table-cell">Predio</ThOrdenable>
                  <ThOrdenable campo="estadoFacturacion" orden={orden} onOrdenar={(c) => setOrden(alternarOrden(orden, c))}>Estado</ThOrdenable>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {suscriptores.map((s) => (
                  <tr
                    key={s.id}
                    onClick={() => setDetalleId(s.id)}
                    className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    {puedeEditar && (
                      <td className="px-3 py-1.5 sm:px-4 sm:py-2.5" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={seleccionados.has(s.id)}
                          onChange={() => alternarSeleccion(s.id)}
                          className="h-4 w-4 rounded border-slate-300"
                        />
                      </td>
                    )}
                    <td className="px-3 py-1.5 sm:px-4 sm:py-2.5">{s.codigo}</td>
                    <td className="px-3 py-1.5 sm:px-4 sm:py-2.5">{s.nombre}</td>
                    <td className="px-3 py-1.5 sm:px-4 sm:py-2.5">{s.ruta ?? "-"}</td>
                    <td className="hidden px-4 py-2.5 md:table-cell">{s.barrioCat?.nombre ?? "-"}</td>
                    <td className="hidden px-4 py-2.5 md:table-cell">
                      {s.estratoCat ? `${s.estratoCat.codigo} — ${s.estratoCat.etiqueta}` : "-"}
                    </td>
                    <td className="hidden px-4 py-2.5 md:table-cell">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${ESTADO_PREDIO_COLORS[s.estadoPredio]}`}>
                        {ESTADO_PREDIO_LABELS[s.estadoPredio]}
                      </span>
                    </td>
                    <td className="px-3 py-1.5 sm:px-4 sm:py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                          ESTADO_FACTURACION_COLORS[s.estadoFacturacion]
                        }`}
                      >
                        {ESTADO_FACTURACION_LABELS[s.estadoFacturacion]}
                      </span>
                    </td>
                  </tr>
                ))}
                {suscriptores.length === 0 && (
                  <tr>
                    <td colSpan={puedeEditar ? 8 : 7} className="px-4 py-6">
                      <EmptyState mensaje="Sin resultados." />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="space-y-2 md:hidden">
            {suscriptores.map((s) => (
              <ListCard key={s.id}>
                <div className="flex items-start gap-2">
                  {puedeEditar && (
                    <input
                      type="checkbox"
                      checked={seleccionados.has(s.id)}
                      onChange={() => alternarSeleccion(s.id)}
                      className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => setDetalleId(s.id)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800 dark:text-slate-100">{s.codigo}</span>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${
                          ESTADO_FACTURACION_COLORS[s.estadoFacturacion]
                        }`}
                      >
                        {ESTADO_FACTURACION_LABELS[s.estadoFacturacion]}
                      </span>
                    </div>
                    <div className="truncate text-sm text-slate-700 dark:text-slate-300">{s.nombre}</div>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <span className="text-xs text-slate-600 dark:text-slate-400">
                        {s.barrioCat?.nombre ?? "-"} · Ruta {s.ruta ?? "-"}
                      </span>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${ESTADO_PREDIO_COLORS[s.estadoPredio]}`}>
                        {ESTADO_PREDIO_LABELS[s.estadoPredio]}
                      </span>
                    </div>
                  </button>
                </div>
              </ListCard>
            ))}
            {suscriptores.length === 0 && <EmptyState mensaje="Sin resultados." />}
          </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 sm:mt-4">
            <span className="text-xs text-slate-700 dark:text-slate-400">
              {total === 0
                ? "0 resultados"
                : `${(pagina - 1) * porPagina + 1}–${Math.min(pagina * porPagina, total)} de ${total}`}
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setPagina((p) => Math.max(1, p - 1))}
                disabled={pagina <= 1}
                className="flex items-center gap-1 rounded-lg border border-brand-200 px-3 py-1.5 text-xs font-medium text-brand-700 hover:bg-brand-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Anterior
              </button>
              <span className="text-xs text-slate-700 dark:text-slate-400">
                Página {pagina} de {totalPaginas}
              </span>
              <button
                onClick={() => setPagina((p) => Math.min(totalPaginas, p + 1))}
                disabled={pagina >= totalPaginas}
                className="flex items-center gap-1 rounded-lg border border-brand-200 px-3 py-1.5 text-xs font-medium text-brand-700 hover:bg-brand-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Siguiente
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </>
      )}

      {nuevoAbierto && (
        <NuevoSuscriptorModal
          onCerrar={() => setNuevoAbierto(false)}
          onCreado={(s) => {
            // Se abre de una vez la ficha del predio recién creado (para asignarle medidor, ubicarlo, etc.).
            setNuevoAbierto(false);
            setDetalleId(s.id);
            cargar();
          }}
        />
      )}

      {detalleId !== null && (
        <SuscriptorDetailModal
          suscriptorId={detalleId}
          onClose={() => {
            setDetalleId(null);
            cargar();
          }}
        />
      )}
    </div>
  );
}

// Terceros: la PERSONA titular (datos personales para facturación / futura facturación
// electrónica). Un tercero puede tener varios suscriptores (predios); acá se completan y
// corrigen sus datos y se ve qué predios tiene asociados.
function TercerosTab() {
  const { usuario } = useAuth();
  const puedeEditar = usuario?.permisos?.includes("suscriptores_avanzado") ?? false;
  const [terceros, setTerceros] = useState<Tercero[]>([]);
  const [total, setTotal] = useState(0);
  const [pagina, setPagina] = useState(1);
  const [filtro, setFiltro] = useState("");
  const [filtroDebounced, setFiltroDebounced] = useState("");
  const [cargando, setCargando] = useState(true);
  const [editando, setEditando] = useState<Tercero | null>(null);
  const [creando, setCreando] = useState(false);
  const [datosDesdeSnapshot, setDatosDesdeSnapshot] = useState<string | null>(null);
  const porPagina = 10;

  useEffect(() => {
    const t = setTimeout(() => setFiltroDebounced(filtro), 300);
    return () => clearTimeout(t);
  }, [filtro]);
  useEffect(() => {
    setPagina(1);
  }, [filtroDebounced]);

  async function cargarTerceros() {
    setCargando(true);
    try {
      const r = await api.terceros.listPaginado(pagina, porPagina, { q: filtroDebounced || undefined });
      setTerceros(r.data);
      setTotal(r.total);
      setDatosDesdeSnapshot(null);
    } catch {
      // Sin conexión: se reconstruye desde el snapshot del "Modo de salida" (IndexedDB) si existe.
      const snapshot = await leerSnapshot();
      if (snapshot) {
        const r = listarTercerosOffline(snapshot, { pagina, porPagina, q: filtroDebounced || undefined });
        setTerceros(r.data);
        setTotal(r.total);
        setDatosDesdeSnapshot(snapshot.generadoEn);
      } else {
        setTerceros([]);
        setTotal(0);
      }
    }
    setCargando(false);
  }
  useEffect(() => {
    cargarTerceros();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pagina, filtroDebounced]);

  const totalPaginas = Math.max(1, Math.ceil(total / porPagina));

  return (
    <div>
      {datosDesdeSnapshot && (
        <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-400">
          Sin conexión — mostrando datos del "Modo de salida" del{" "}
          {new Date(datosDesdeSnapshot).toLocaleString("es-CO", {
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          })}
          .
        </div>
      )}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <BusquedaInput placeholder="Buscar por nombre, documento o email..." value={filtro} onChange={setFiltro} className="w-full max-w-sm" />
        {puedeEditar && (
          <button
            onClick={() => setCreando(true)}
            className="btn-accion flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-500"
          >
            <Plus className="h-4 w-4" />
            Nuevo tercero
          </button>
        )}
      </div>

      {cargando && terceros.length === 0 ? (
        <SkeletonTabla columnas={6} filas={porPagina} />
      ) : (
        <div className={`transition-opacity duration-150 ${cargando ? "pointer-events-none opacity-40" : "opacity-100"}`}>
          <div className="overflow-x-auto rounded-xl border border-brand-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-brand-100 bg-brand-50 text-left text-brand-800 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
                  <th className="px-3 py-2 font-medium">Documento</th>
                  <th className="px-3 py-2 font-medium">Nombre</th>
                  <th className="px-3 py-2 font-medium">Email</th>
                  <th className="px-3 py-2 font-medium">Teléfono</th>
                  <th className="px-3 py-2 font-medium text-right">Suscriptores</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {terceros.map((t) => (
                  <tr
                    key={t.id}
                    onClick={() => setEditando(t)}
                    className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-3 py-2">
                      {t.numeroDocumento?.startsWith("PEND-") ? (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700 dark:bg-amber-500/15 dark:text-amber-400">
                          Pendiente
                        </span>
                      ) : (
                        `${t.tipoDocumento} ${t.numeroDocumento ?? "—"}`
                      )}
                    </td>
                    <td className="px-3 py-2">{t.nombre}</td>
                    <td className="px-3 py-2">{t.email ?? "—"}</td>
                    <td className="px-3 py-2">{t.telefono ?? "—"}</td>
                    <td className="px-3 py-2 text-right">{t.suscriptores?.length ?? 0}</td>
                  </tr>
                ))}
                {terceros.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-6">
                      <EmptyState mensaje="Sin resultados." />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex items-center justify-between gap-3">
            <span className="text-xs text-slate-700 dark:text-slate-400">
              {total === 0 ? "0 resultados" : `${(pagina - 1) * porPagina + 1}–${Math.min(pagina * porPagina, total)} de ${total}`}
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setPagina((p) => Math.max(1, p - 1))}
                disabled={pagina <= 1}
                className="flex items-center gap-1 rounded-lg border border-brand-200 px-3 py-1.5 text-xs font-medium text-brand-700 hover:bg-brand-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Anterior
              </button>
              <span className="text-xs text-slate-700 dark:text-slate-400">
                Página {pagina} de {totalPaginas}
              </span>
              <button
                onClick={() => setPagina((p) => Math.min(totalPaginas, p + 1))}
                disabled={pagina >= totalPaginas}
                className="flex items-center gap-1 rounded-lg border border-brand-200 px-3 py-1.5 text-xs font-medium text-brand-700 hover:bg-brand-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Siguiente
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {(editando || creando) && (
        <TerceroModal
          tercero={editando}
          puedeEditar={puedeEditar}
          onClose={() => {
            setEditando(null);
            setCreando(false);
          }}
          onGuardado={async () => {
            setEditando(null);
            setCreando(false);
            await cargarTerceros();
          }}
          onPredioCreado={() => void cargarTerceros()}
        />
      )}
    </div>
  );
}

function TerceroModal({
  tercero,
  puedeEditar,
  onClose,
  onGuardado,
  onPredioCreado,
}: {
  tercero: Tercero | null;
  puedeEditar: boolean;
  onClose: () => void;
  onGuardado: () => void;
  onPredioCreado?: () => void;
}) {
  const [guardando, setGuardando] = useState(false);
  const [predios, setPredios] = useState(tercero?.suscriptores ?? []);
  const [agregandoPredio, setAgregandoPredio] = useState(false);
  const { error, run } = useErrorHandler();
  const [form, setForm] = useState(() => ({
    tipoDocumento: tercero?.tipoDocumento ?? "CC",
    numeroDocumento: tercero?.numeroDocumento?.startsWith("PEND-") ? "" : (tercero?.numeroDocumento ?? ""),
    nombre: tercero?.nombre ?? "",
    email: tercero?.email ?? "",
    telefono: tercero?.telefono ?? "",
    direccion: tercero?.direccion ?? "",
  }));

  async function guardar() {
    setGuardando(true);
    try {
      await run(async () => {
        const data = {
          tipoDocumento: form.tipoDocumento as Tercero["tipoDocumento"],
          numeroDocumento: form.numeroDocumento || null,
          nombre: form.nombre,
          email: form.email || null,
          telefono: form.telefono || null,
          direccion: form.direccion || null,
        };
        if (tercero) await api.terceros.update(tercero.id, data);
        else await api.terceros.create(data);
        onGuardado();
      });
    } catch {
      // el error ya quedó visible en el modal
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/50 p-4 animate-fade-in" onClick={onClose}>
      <div
        className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-5 shadow-xl animate-scale-in dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold">{tercero ? "Tercero" : "Nuevo tercero"}</h2>
          <button onClick={onClose} className="text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:text-slate-300 dark:hover:text-slate-300">
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400">
            {error}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm">
            <span className="mb-1 block text-slate-600 dark:text-slate-300">Tipo de documento</span>
            <select
              value={form.tipoDocumento}
              onChange={(e) => setForm((f) => ({ ...f, tipoDocumento: e.target.value }))}
              disabled={!puedeEditar}
              className={`${inputClass} w-full`}
            >
              <option value="CC">CC — Cédula</option>
              <option value="NIT">NIT</option>
              <option value="CE">CE — Cédula extranjería</option>
              <option value="TI">TI — Tarjeta identidad</option>
              <option value="PP">PP — Pasaporte</option>
            </select>
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-slate-600 dark:text-slate-300">Número de documento</span>
            <input
              value={form.numeroDocumento}
              onChange={(e) => setForm((f) => ({ ...f, numeroDocumento: e.target.value }))}
              disabled={!puedeEditar}
              className={`${inputClass} w-full`}
            />
          </label>
          <label className="col-span-2 block text-sm">
            <span className="mb-1 block text-slate-600 dark:text-slate-300">Nombre / razón social</span>
            <input
              value={form.nombre}
              onChange={(e) => setForm((f) => ({ ...f, nombre: e.target.value }))}
              disabled={!puedeEditar}
              className={`${inputClass} w-full`}
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-slate-600 dark:text-slate-300">Email</span>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
              disabled={!puedeEditar}
              className={`${inputClass} w-full`}
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-slate-600 dark:text-slate-300">Teléfono</span>
            <input
              value={form.telefono}
              onChange={(e) => setForm((f) => ({ ...f, telefono: e.target.value }))}
              disabled={!puedeEditar}
              className={`${inputClass} w-full`}
            />
          </label>
          <label className="col-span-2 block text-sm">
            <span className="mb-1 block text-slate-600 dark:text-slate-300">Dirección de notificación</span>
            <input
              value={form.direccion}
              onChange={(e) => setForm((f) => ({ ...f, direccion: e.target.value }))}
              disabled={!puedeEditar}
              className={`${inputClass} w-full`}
            />
          </label>
        </div>

        {tercero && (predios.length > 0 || puedeEditar) && (
          <div className="mt-4">
            <div className="mb-1 flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">Suscriptores (predios) de este tercero</span>
              {puedeEditar && (
                <button
                  onClick={() => setAgregandoPredio(true)}
                  className="flex shrink-0 items-center gap-1 text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Agregar predio
                </button>
              )}
            </div>
            {predios.length > 0 ? (
              <div className="divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200 text-sm dark:divide-slate-800 dark:border-slate-800">
                {predios.map((s) => (
                  <div key={s.id} className="flex items-center justify-between px-3 py-1.5">
                    <span>
                      {s.codigo} · {s.nombre}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">Ruta {s.ruta ?? "—"}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">Todavía no tiene predios.</p>
            )}
          </div>
        )}

        {agregandoPredio && tercero && (
          <NuevoSuscriptorModal
            titular={tercero}
            onCerrar={() => setAgregandoPredio(false)}
            onCreado={async () => {
              setAgregandoPredio(false);
              onPredioCreado?.();
              try {
                const actualizado = await api.terceros.get(tercero.id);
                setPredios(actualizado.suscriptores ?? []);
              } catch {
                // la lista de afuera ya se recargó; esta se verá al reabrir el tercero
              }
            }}
          />
        )}

        {puedeEditar && (
          <div className="mt-4 flex justify-end gap-2">
            <button
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
            >
              Cancelar
            </button>
            <button
              onClick={guardar}
              disabled={guardando || !form.nombre}
              className="btn-accion rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-500 disabled:opacity-50"
            >
              {guardando ? "Guardando…" : "Guardar"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function BarriosEstratosTab() {
  const { usuario } = useAuth();
  const puedeEditar = usuario?.permisos?.includes("suscriptores_avanzado") ?? false;
  const [barrios, setBarrios] = useState<Barrio[]>([]);
  const [estratos, setEstratos] = useState<Estrato[]>([]);
  const [cargando, setCargando] = useState(true);
  const [nuevoBarrio, setNuevoBarrio] = useState("");
  const [nuevoBarrioZona, setNuevoBarrioZona] = useState<Barrio["zona"]>("urbano");
  const [creando, setCreando] = useState(false);
  const [nuevoEstratoCodigo, setNuevoEstratoCodigo] = useState("");
  const [nuevoEstratoEtiqueta, setNuevoEstratoEtiqueta] = useState("");
  const [nuevoEstratoCodigoIgac, setNuevoEstratoCodigoIgac] = useState("");
  const [creandoEstrato, setCreandoEstrato] = useState(false);
  const [editandoBarrioId, setEditandoBarrioId] = useState<number | null>(null);
  const [editBarrioNombre, setEditBarrioNombre] = useState("");
  const [editBarrioZona, setEditBarrioZona] = useState<Barrio["zona"]>("urbano");
  const [editandoEstratoId, setEditandoEstratoId] = useState<number | null>(null);
  const [editEstratoCodigo, setEditEstratoCodigo] = useState("");
  const [editEstratoEtiqueta, setEditEstratoEtiqueta] = useState("");
  const [editEstratoCodigoIgac, setEditEstratoCodigoIgac] = useState("");
  const { error, run } = useErrorHandler();
  const { error: errorEstrato, run: runEstrato } = useErrorHandler();
  const { pedirConfirmacion, modal } = useConfirm();

  async function cargar() {
    setCargando(true);
    try {
      const [b, e] = await Promise.all([api.barrios.list(), api.estratos.list()]);
      setBarrios(b);
      setEstratos(e);
    } catch {
      // Sin conexión: catálogo de solo lectura desde el snapshot (editarlo sin conexión no tiene
      // sentido de todas formas, no hay dónde guardarlo).
      const snapshot = await leerSnapshot();
      if (snapshot) {
        setBarrios(snapshot.barrios);
        setEstratos(snapshot.estratos);
      }
    }
    setCargando(false);
  }

  useEffect(() => {
    cargar();
  }, []);

  async function crearBarrio(e: React.FormEvent) {
    e.preventDefault();
    if (!nuevoBarrio.trim()) return;
    setCreando(true);
    await run(async () => {
      await api.barrios.create(nuevoBarrio.trim(), nuevoBarrioZona);
      setNuevoBarrio("");
      setNuevoBarrioZona("urbano");
      await cargar();
    });
    setCreando(false);
  }

  async function crearEstrato(e: React.FormEvent) {
    e.preventDefault();
    if (!nuevoEstratoCodigo.trim() || !nuevoEstratoEtiqueta.trim()) return;
    setCreandoEstrato(true);
    await runEstrato(async () => {
      await api.estratos.create(nuevoEstratoCodigo.trim(), nuevoEstratoEtiqueta.trim(), nuevoEstratoCodigoIgac.trim() || undefined);
      setNuevoEstratoCodigo("");
      setNuevoEstratoEtiqueta("");
      setNuevoEstratoCodigoIgac("");
      await cargarEstratos();
      await cargar();
    });
    setCreandoEstrato(false);
  }

  function eliminarEstrato(e: Estrato) {
    pedirConfirmacion(`¿Eliminar el estrato "${e.codigo} — ${e.etiqueta}"?`, () =>
      runEstrato(async () => {
        await api.estratos.remove(e.id);
        await cargarEstratos();
        await cargar();
      })
    );
  }

  function eliminarBarrio(b: Barrio) {
    pedirConfirmacion(`¿Eliminar el barrio "${b.nombre}"?`, () =>
      run(async () => {
        await api.barrios.remove(b.id);
        await cargar();
      })
    );
  }

  function iniciarEdicionBarrio(b: Barrio) {
    setEditandoBarrioId(b.id);
    setEditBarrioNombre(b.nombre);
    setEditBarrioZona(b.zona);
  }

  async function guardarEdicionBarrio(e: React.FormEvent) {
    e.preventDefault();
    if (editandoBarrioId === null || !editBarrioNombre.trim()) return;
    await run(async () => {
      await api.barrios.update(editandoBarrioId, editBarrioNombre.trim(), editBarrioZona);
      setEditandoBarrioId(null);
      await cargar();
    });
  }

  function iniciarEdicionEstrato(e: Estrato) {
    setEditandoEstratoId(e.id);
    setEditEstratoCodigo(e.codigo);
    setEditEstratoEtiqueta(e.etiqueta);
    setEditEstratoCodigoIgac(e.codigoIgac ?? "");
  }

  async function guardarEdicionEstrato(e: React.FormEvent) {
    e.preventDefault();
    if (editandoEstratoId === null || !editEstratoCodigo.trim() || !editEstratoEtiqueta.trim()) return;
    await runEstrato(async () => {
      await api.estratos.update(
        editandoEstratoId,
        editEstratoCodigo.trim(),
        editEstratoEtiqueta.trim(),
        editEstratoCodigoIgac.trim() || undefined
      );
      setEditandoEstratoId(null);
      await cargarEstratos();
      await cargar();
    });
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      {modal}

      <div>
        <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
          <MapPin className="h-4 w-4 text-brand-500" />
          Barrios
        </h3>

        {error && (
          <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400">
            {error}
          </div>
        )}

        {puedeEditar && (
          <form onSubmit={crearBarrio} className="mb-3 flex gap-2">
            <input
              placeholder="Nombre del barrio nuevo"
              value={nuevoBarrio}
              onChange={(e) => setNuevoBarrio(e.target.value)}
              className={`${inputClass} flex-1`}
            />
            <select
              value={nuevoBarrioZona}
              onChange={(e) => setNuevoBarrioZona(e.target.value as Barrio["zona"])}
              className={`${inputClass} w-28 shrink-0`}
              title="Zona (la CRA 825 trata distinto el área rural)"
            >
              <option value="urbano">Urbano</option>
              <option value="rural">Rural</option>
            </select>
            <button
              type="submit"
              disabled={creando}
              className="flex shrink-0 items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-500 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              Crear
            </button>
          </form>
        )}

        {cargando ? (
          <p className="text-sm text-slate-700 dark:text-slate-400">Cargando...</p>
        ) : (
          <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-brand-200 bg-white shadow-sm animate-content-in dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
            {barrios.map((b) =>
              editandoBarrioId === b.id ? (
                <form key={b.id} onSubmit={guardarEdicionBarrio} className="flex items-center gap-2 px-4 py-2 text-sm">
                  <input
                    autoFocus
                    value={editBarrioNombre}
                    onChange={(e) => setEditBarrioNombre(e.target.value)}
                    className={`${inputClass} flex-1 py-1.5`}
                  />
                  <select
                    value={editBarrioZona}
                    onChange={(e) => setEditBarrioZona(e.target.value as Barrio["zona"])}
                    className={`${inputClass} w-24 shrink-0 py-1.5`}
                  >
                    <option value="urbano">Urbano</option>
                    <option value="rural">Rural</option>
                  </select>
                  <button type="submit" className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-500">
                    Guardar
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditandoBarrioId(null)}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Cancelar
                  </button>
                </form>
              ) : (
              <div key={b.id} className="flex items-center justify-between px-4 py-2.5 text-sm">
                <div>
                  <div className="font-medium text-slate-800 dark:text-slate-100">{b.nombre}</div>
                  <div className="text-xs text-slate-600 dark:text-slate-400">
                    {b.suscriptores} {b.suscriptores === 1 ? "suscriptor" : "suscriptores"}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium capitalize text-slate-700 dark:bg-slate-800 dark:text-slate-400">
                    {b.zona}
                  </span>
                  {puedeEditar && (
                    <>
                      <button
                        onClick={() => iniciarEdicionBarrio(b)}
                        title="Editar barrio"
                        className="text-slate-600 dark:text-slate-400 hover:text-brand-600"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => eliminarBarrio(b)}
                        disabled={b.suscriptores > 0}
                        title={b.suscriptores > 0 ? "No se puede eliminar: tiene suscriptores asignados" : "Eliminar barrio"}
                        className="text-slate-600 dark:text-slate-400 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-30"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
              )
            )}
            {barrios.length === 0 && <EmptyState mensaje="Aún no hay barrios registrados." />}
          </div>
        )}
      </div>

      <div>
        <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
          Estratos
        </h3>
        <p className="mb-3 text-xs text-slate-700 dark:text-slate-400">
          Cualquier valor que venga en el Excel de suscriptores y no coincida con uno de estos (por código o por
          etiqueta) se rechaza al importar en vez de guardarse tal cual.
        </p>

        {errorEstrato && (
          <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400">
            {errorEstrato}
          </div>
        )}

        {puedeEditar && (
          <form onSubmit={crearEstrato} className="mb-3 flex gap-2">
            <input
              placeholder="Código (ej. 5)"
              value={nuevoEstratoCodigo}
              onChange={(e) => setNuevoEstratoCodigo(e.target.value)}
              className={`${inputClass} w-28`}
            />
            <input
              placeholder="Etiqueta (ej. Medio - Alto)"
              value={nuevoEstratoEtiqueta}
              onChange={(e) => setNuevoEstratoEtiqueta(e.target.value)}
              className={`${inputClass} flex-1`}
            />
            <input
              placeholder="Cód. IGAC (opcional)"
              value={nuevoEstratoCodigoIgac}
              onChange={(e) => setNuevoEstratoCodigoIgac(e.target.value)}
              className={`${inputClass} w-32`}
            />
            <button
              type="submit"
              disabled={creandoEstrato}
              className="flex shrink-0 items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-500 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              Crear
            </button>
          </form>
        )}

        {cargando ? (
          <p className="text-sm text-slate-700 dark:text-slate-400">Cargando...</p>
        ) : (
          <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-brand-200 bg-white shadow-sm animate-content-in dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
            {estratos.map((e) =>
              editandoEstratoId === e.id ? (
                <form key={e.id} onSubmit={guardarEdicionEstrato} className="flex items-center gap-2 px-4 py-2 text-sm">
                  <input
                    autoFocus
                    placeholder="Código"
                    value={editEstratoCodigo}
                    onChange={(ev) => setEditEstratoCodigo(ev.target.value)}
                    className={`${inputClass} w-20 py-1.5`}
                  />
                  <input
                    placeholder="Etiqueta"
                    value={editEstratoEtiqueta}
                    onChange={(ev) => setEditEstratoEtiqueta(ev.target.value)}
                    className={`${inputClass} flex-1 py-1.5`}
                  />
                  <input
                    placeholder="Cód. IGAC"
                    value={editEstratoCodigoIgac}
                    onChange={(ev) => setEditEstratoCodigoIgac(ev.target.value)}
                    className={`${inputClass} w-28 py-1.5`}
                  />
                  <button type="submit" className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-500">
                    Guardar
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditandoEstratoId(null)}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Cancelar
                  </button>
                </form>
              ) : (
              <div key={e.id} className="flex items-center justify-between px-4 py-2.5 text-sm">
                <div>
                  <div className="font-medium text-slate-800 dark:text-slate-100">{e.etiqueta}</div>
                  <div className="text-xs text-slate-600 dark:text-slate-400">
                    {e.suscriptores} {e.suscriptores === 1 ? "suscriptor" : "suscriptores"}
                    {e.codigoIgac ? ` · IGAC ${e.codigoIgac}` : ""}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-400">
                    {e.codigo}
                  </span>
                  {puedeEditar && (
                    <>
                      <button
                        onClick={() => iniciarEdicionEstrato(e)}
                        title="Editar estrato"
                        className="text-slate-600 dark:text-slate-400 hover:text-brand-600"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => eliminarEstrato(e)}
                        disabled={e.suscriptores > 0}
                        title={e.suscriptores > 0 ? "No se puede eliminar: tiene suscriptores asignados" : "Eliminar estrato"}
                        className="text-slate-600 dark:text-slate-400 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-30"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
              )
            )}
            {estratos.length === 0 && <EmptyState mensaje="Aún no hay estratos registrados." />}
          </div>
        )}
      </div>
    </div>
  );
}
