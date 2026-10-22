import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ChevronLeft, ChevronRight, ClipboardCheck, FlaskConical, Plus, Upload } from "lucide-react";
import { api, CargaPdf, MuestraAgua, PuntoMuestreo } from "../../api/client";
import { useToast } from "../../contexts/ToastContext";
import { inputClass } from "../../lib/ui";
import { fmtFecha } from "../../lib/fecha";
import { MESES, fmtNum, nombreCortoPunto } from "../../lib/calidadAguaNiveles";
import BusquedaInput from "../BusquedaInput";
import EmptyState from "../EmptyState";
import { SkeletonLista } from "../Skeleton";
import NivelBadge from "./NivelBadge";
import MuestraAguaModal from "./MuestraAguaModal";
import CargaPdfModal from "./CargaPdfModal";

const POR_PAGINA = 30;
const ORIGEN_CORTO: Record<string, string> = { texto_pdf: "PDF", ocr: "OCR", manual: "Manual", historico: "Histórico" };

export default function MuestrasCalidadTab({ puedeEditar, onCambio }: { puedeEditar: boolean; onCambio: () => void }) {
  const { mostrarError } = useToast();
  const anioActual = new Date().getFullYear();
  const [anio, setAnio] = useState<number | "">("");
  const [mes, setMes] = useState<number | "">("");
  const [puntoId, setPuntoId] = useState<number | "">("");
  const [estado, setEstado] = useState("");
  const [q, setQ] = useState("");
  const [pagina, setPagina] = useState(1);
  const [muestras, setMuestras] = useState<MuestraAgua[]>([]);
  const [total, setTotal] = useState(0);
  const [puntos, setPuntos] = useState<PuntoMuestreo[]>([]);
  const [cargando, setCargando] = useState(true);
  const [abierta, setAbierta] = useState<MuestraAgua | "nueva" | null>(null);
  const [cargas, setCargas] = useState<CargaPdf[]>([]);
  const [subiendo, setSubiendo] = useState(false);
  const [revisando, setRevisando] = useState<CargaPdf | null>(null);
  const peticion = useRef(0);

  // Todos los puntos (para el formulario: una muestra puede ser de cualquier año) y, aparte, los del año elegido en el filtro.
  const [puntosFiltro, setPuntosFiltro] = useState<PuntoMuestreo[]>([]);
  useEffect(() => {
    api.calidadAgua.puntos().then(setPuntos).catch((err) => mostrarError(err, "cargar los puntos de muestreo"));
  }, []);
  useEffect(() => {
    api.calidadAgua
      .puntos(anio || undefined)
      .then((l) => {
        setPuntosFiltro(l);
        // el punto elegido puede no existir en el año nuevo
        setPuntoId((actual) => (actual && !l.some((p) => p.id === actual) ? "" : actual));
      })
      .catch(() => setPuntosFiltro([]));
  }, [anio, puntos.length]);

  // PDF ya leídos que esperan que alguien revise lo extraído y lo confirme (no cuentan como muestras todavía).
  function cargarPendientes(): Promise<CargaPdf[]> {
    return api.calidadAgua
      .cargas()
      .then((l) => {
        setCargas(l);
        return l;
      })
      .catch((err) => {
        mostrarError(err, "cargar los PDF pendientes de revisión");
        return [] as CargaPdf[];
      });
  }
  useEffect(() => {
    cargarPendientes();
  }, []);

  async function revisarCarga(id: number) {
    const lista = await cargarPendientes();
    setRevisando(lista.find((c) => c.id === id) ?? null);
  }

  function cargar() {
    const id = ++peticion.current;
    setCargando(true);
    api.calidadAgua
      .muestras({
        anio: anio || undefined,
        mes: anio && mes ? mes : undefined,
        puntoId: puntoId || undefined,
        estado: estado || undefined,
        q: q.trim() || undefined,
        page: pagina,
        limit: POR_PAGINA,
      })
      .then((r) => {
        if (id !== peticion.current) return; // respuesta de un filtro anterior
        setMuestras(r.data);
        setTotal(r.total);
      })
      .catch((err) => id === peticion.current && mostrarError(err, "cargar las muestras"))
      .finally(() => id === peticion.current && setCargando(false));
  }

  useEffect(() => setPagina(1), [anio, mes, puntoId, estado, q]);
  useEffect(() => {
    const espera = setTimeout(cargar, q ? 300 : 0);
    return () => clearTimeout(espera);
  }, [anio, mes, puntoId, estado, q, pagina]);

  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const fueraDeNorma = (m: MuestraAgua, parametro: string) => m.noConformidades.some((n) => n.parametro === parametro);
  const valor = (m: MuestraAgua, parametro: "ph" | "cloroResidual" | "turbiedad", texto: string | null) => (
    <span className={fueraDeNorma(m, parametro) ? "font-semibold text-amber-700 dark:text-amber-400" : ""} title={fueraDeNorma(m, parametro) ? "Fuera de norma" : undefined}>
      {fmtNum(texto)}
    </span>
  );

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <BusquedaInput placeholder="Buscar por código o radicado..." value={q} onChange={setQ} className="w-full max-w-xs" />
        <select aria-label="Año" value={anio} onChange={(e) => setAnio(e.target.value ? Number(e.target.value) : "")} className={inputClass}>
          <option value="">Todos los años</option>
          {Array.from({ length: 7 }, (_, i) => anioActual - i).map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
        <select aria-label="Mes" value={mes} onChange={(e) => setMes(e.target.value ? Number(e.target.value) : "")} disabled={!anio} className={inputClass}>
          <option value="">Todo el año</option>
          {MESES.map((m, i) => (
            <option key={m} value={i + 1}>
              {m}
            </option>
          ))}
        </select>
        <select aria-label="Punto de muestreo" value={puntoId} onChange={(e) => setPuntoId(e.target.value ? Number(e.target.value) : "")} className={`${inputClass} max-w-[14rem]`}>
          <option value="">Todos los puntos</option>
          {puntosFiltro.map((p) => (
            <option key={p.id} value={p.id}>
              {nombreCortoPunto(p.nombre)} ({p.nspm})
            </option>
          ))}
        </select>
        <select aria-label="Estado" value={estado} onChange={(e) => setEstado(e.target.value)} className={inputClass}>
          <option value="">Cualquier estado</option>
          <option value="confirmada">Confirmadas</option>
          <option value="borrador">Borradores</option>
        </select>
        {puedeEditar && (
          <div className="ml-auto flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSubiendo(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-brand-600 px-3 py-2 text-sm font-medium text-brand-700 hover:bg-brand-50 dark:border-brand-400 dark:text-brand-300 dark:hover:bg-slate-800"
            >
              <Upload className="h-4 w-4" />
              Cargar PDF
            </button>
            <button
              type="button"
              onClick={() => setAbierta("nueva")}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-500"
            >
              <Plus className="h-4 w-4" />
              Nueva muestra
            </button>
          </div>
        )}
      </div>

      {cargas.length > 0 && (
        <section className="mb-4 rounded-xl border border-yellow-300 bg-yellow-50 p-4 dark:border-yellow-500/40 dark:bg-yellow-500/10">
          <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-yellow-900 dark:text-yellow-100">
            <ClipboardCheck className="h-4 w-4" />
            Por revisar ({cargas.length})
          </h3>
          <p className="mb-2 text-xs text-yellow-900/80 dark:text-yellow-100/80">PDF ya leídos. No cuentan como muestras (ni en el dashboard ni en el archivo del SUI) hasta que alguien revise lo extraído y lo confirme.</p>
          <ul className="divide-y divide-yellow-200 dark:divide-yellow-500/20">
            {cargas.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-sm text-slate-800 dark:text-slate-100">
                <span className="min-w-0 flex-1 truncate font-medium">{c.nombreOriginal}</span>
                <span className="text-xs text-slate-600 dark:text-slate-300">
                  {c.extraccion.formato ? `Formato ${c.extraccion.formato}` : "Formato no reconocido"} · {c.extraccion.metodo === "texto_pdf" ? "Texto del PDF" : c.extraccion.metodo === "ocr" ? "OCR" : "A mano"}
                  {c.codigoMuestra ? ` · Muestra ${c.codigoMuestra}` : ""}
                </span>
                {puedeEditar && (
                  <button type="button" onClick={() => setRevisando(c)} className="rounded-lg bg-brand-600 px-3 py-1 text-xs font-medium text-white hover:bg-brand-500">
                    Revisar
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {cargando && muestras.length === 0 ? (
        <SkeletonLista />
      ) : muestras.length === 0 ? (
        <EmptyState mensaje="No hay muestras con estos filtros." icon={FlaskConical} />
      ) : (
        <div className={`overflow-x-auto rounded-xl border border-brand-200 bg-white shadow-sm transition-opacity dark:border-slate-800 dark:bg-slate-900 ${cargando ? "opacity-60" : ""}`}>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-brand-100 bg-brand-50 text-left text-brand-800 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
                <th className="px-3 py-2.5 font-medium">Fecha</th>
                <th className="px-3 py-2.5 font-medium">Hora</th>
                <th className="px-3 py-2.5 font-medium">Punto</th>
                <th className="px-3 py-2.5 font-medium">Código</th>
                <th className="px-3 py-2.5 text-right font-medium">pH</th>
                <th className="px-3 py-2.5 text-right font-medium">Cloro</th>
                <th className="px-3 py-2.5 text-right font-medium">Turb.</th>
                <th className="px-3 py-2.5 text-right font-medium">IRCA</th>
                <th className="px-3 py-2.5 font-medium">Nivel</th>
                <th className="px-3 py-2.5 font-medium">Origen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {muestras.map((m) => (
                <tr
                  key={m.id}
                  tabIndex={0}
                  onClick={() => setAbierta(m)}
                  onKeyDown={(e) => e.key === "Enter" && setAbierta(m)}
                  className="cursor-pointer hover:bg-slate-50 focus:bg-slate-50 focus:outline-none dark:hover:bg-slate-800/40 dark:focus:bg-slate-800/40"
                >
                  <td className="whitespace-nowrap px-3 py-2.5">{fmtFecha(m.fechaToma, { day: "2-digit", month: "2-digit", year: "numeric" })}</td>
                  <td className="whitespace-nowrap px-3 py-2.5">
                    {m.horaToma ?? (
                      <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400" title="La hora de toma es obligatoria para el archivo del SUI">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        Falta
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    {nombreCortoPunto(m.punto.nombre)} <span className="text-slate-500 dark:text-slate-400">({m.punto.nspm})</span>
                  </td>
                  <td className="px-3 py-2.5">
                    {m.codigoMuestra}
                    {m.estado === "borrador" && (
                      <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:bg-amber-500/10 dark:text-amber-400">Borrador</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right">{valor(m, "ph", m.ph)}</td>
                  <td className="px-3 py-2.5 text-right">{valor(m, "cloroResidual", m.cloroResidual)}</td>
                  <td className="px-3 py-2.5 text-right">{valor(m, "turbiedad", m.turbiedad)}</td>
                  <td className="px-3 py-2.5 text-right font-medium">{fmtNum(m.irca)}</td>
                  <td className="px-3 py-2.5">{m.nivelRiesgo && <NivelBadge estado={m.nivelRiesgo} />}</td>
                  <td className="px-3 py-2.5 text-slate-600 dark:text-slate-400">{ORIGEN_CORTO[m.origenDatos] ?? m.origenDatos}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {total > POR_PAGINA && (
        <div className="mt-3 flex items-center justify-between text-sm text-slate-600 dark:text-slate-400">
          <span>
            {total} {total === 1 ? "muestra" : "muestras"}
          </span>
          <div className="flex items-center gap-2">
            <button type="button" disabled={pagina <= 1} onClick={() => setPagina((p) => p - 1)} className="rounded-lg border border-slate-300 p-1.5 disabled:opacity-40 dark:border-slate-700" aria-label="Página anterior">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span>
              Página {pagina} de {paginas}
            </span>
            <button type="button" disabled={pagina >= paginas} onClick={() => setPagina((p) => p + 1)} className="rounded-lg border border-slate-300 p-1.5 disabled:opacity-40 dark:border-slate-700" aria-label="Página siguiente">
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {subiendo && (
        <CargaPdfModal
          onClose={() => {
            setSubiendo(false);
            cargarPendientes();
          }}
          onRevisar={(id) => {
            setSubiendo(false);
            revisarCarga(id);
          }}
        />
      )}

      {revisando && (
        <MuestraAguaModal
          muestra={null}
          carga={revisando}
          puntos={puntos}
          puedeEditar={puedeEditar}
          onClose={() => setRevisando(null)}
          onPuntoCreado={(p) => setPuntos((l) => [...l, p])}
          onCambio={() => {
            cargar();
            cargarPendientes();
            onCambio();
          }}
        />
      )}

      {abierta && (
        <MuestraAguaModal
          muestra={abierta === "nueva" ? null : abierta}
          puntos={puntos}
          puedeEditar={puedeEditar}
          onClose={() => setAbierta(null)}
          onPuntoCreado={(p) => setPuntos((l) => [...l, p])}
          onCambio={() => {
            cargar();
            onCambio();
          }}
        />
      )}
    </div>
  );
}
