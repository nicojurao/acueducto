import { useEffect, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { api, ConfigCalidadAgua, PuntoMuestreo } from "../../api/client";
import { useToast } from "../../contexts/ToastContext";
import { useConfirm } from "../ConfirmModal";
import { inputClass } from "../../lib/ui";
import EmptyState from "../EmptyState";
import { SkeletonLista } from "../Skeleton";
import PuntoModal from "./PuntoModal";
import { fmtFecha } from "../../lib/fecha";

const CAMPOS_CONFIG: { clave: keyof ConfigCalidadAgua; etiqueta: string; ayuda: string }[] = [
  { clave: "codigoLaboratorio", etiqueta: "Código del laboratorio", ayuda: "Columna «CODIGO DEL LABORATORIO» (31 = Laboratorio de Salud Pública del Putumayo)" },
  { clave: "tipoMuestra", etiqueta: "Tipo de muestra", ayuda: "Columna «TIPO DE MUESTRA»" },
  { clave: "clasificacionMuestra", etiqueta: "Clasificación de la muestra", ayuda: "Columna «CLASIFICACION DE LA MUESTRA»" },
  { clave: "tecnicaColiformes", etiqueta: "Técnica de coliformes totales", ayuda: "Se reporta solo cuando hay resultado de coliformes" },
  { clave: "tecnicaEcoli", etiqueta: "Técnica de E. coli", ayuda: "Se reporta solo cuando hay resultado de E. coli" },
];

export default function PuntosConfigCalidadTab({ puedeEditar }: { puedeEditar: boolean }) {
  const { mostrar, mostrarError } = useToast();
  const { pedirConfirmacion, modal } = useConfirm();
  const [puntos, setPuntos] = useState<PuntoMuestreo[] | null>(null);
  const [config, setConfig] = useState<Record<string, string> | null>(null);
  const [editando, setEditando] = useState<PuntoMuestreo | "nuevo" | null>(null);
  const [guardandoConfig, setGuardandoConfig] = useState(false);
  // Los puntos cambian por año: se pueden ver los de un año puntual (por defecto, todo el catálogo).
  const [anioFiltro, setAnioFiltro] = useState<number | "">("");

  function cargarPuntos() {
    api.calidadAgua.puntos(anioFiltro || undefined).then(setPuntos).catch((err) => mostrarError(err, "cargar los puntos de muestreo"));
  }
  useEffect(cargarPuntos, [anioFiltro]);
  useEffect(() => {
    api.calidadAgua
      .config()
      .then((c) => setConfig(Object.fromEntries(CAMPOS_CONFIG.map((f) => [f.clave, String(c[f.clave])]))))
      .catch((err) => mostrarError(err, "cargar la configuración"));
  }, []);

  async function guardarConfig(e: React.FormEvent) {
    e.preventDefault();
    if (!config) return;
    setGuardandoConfig(true);
    try {
      await api.calidadAgua.guardarConfig(Object.fromEntries(CAMPOS_CONFIG.map((f) => [f.clave, Number(config[f.clave])])));
      mostrar("Configuración guardada", "exito");
    } catch (err) {
      mostrarError(err, "guardar la configuración");
    } finally {
      setGuardandoConfig(false);
    }
  }

  function eliminar(p: PuntoMuestreo) {
    pedirConfirmacion(`¿Eliminar el punto ${p.nspm}?`, async () => {
      await api.calidadAgua.eliminarPunto(p.id);
      cargarPuntos();
    });
  }

  return (
    <div className="space-y-6">
      <section>
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">Puntos de muestreo</h2>
            <select aria-label="Año" value={anioFiltro} onChange={(e) => setAnioFiltro(e.target.value ? Number(e.target.value) : "")} className={`${inputClass} py-1 text-xs`}>
              <option value="">Todos los años</option>
              {Array.from({ length: 8 }, (_, i) => new Date().getFullYear() + 1 - i).map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>
          {puedeEditar && (
            <button type="button" onClick={() => setEditando("nuevo")} className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-500">
              <Plus className="h-4 w-4" />
              Nuevo punto
            </button>
          )}
        </div>
        {!puntos ? (
          <SkeletonLista />
        ) : puntos.length === 0 ? (
          <EmptyState mensaje="Aún no hay puntos de muestreo." />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-brand-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-brand-100 bg-brand-50 text-left text-brand-800 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
                  <th className="px-3 py-2.5 font-medium">NSPM</th>
                  <th className="px-3 py-2.5 font-medium">Nombre / ubicación</th>
                  <th className="px-3 py-2.5 font-medium">Código INS</th>
                  <th className="px-3 py-2.5 font-medium">Vigencia</th>
                  <th className="px-3 py-2.5 text-right font-medium">Muestras</th>
                  <th className="px-3 py-2.5 font-medium">Estado</th>
                  {puedeEditar && <th className="px-3 py-2.5" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {puntos.map((p) => (
                  <tr key={p.id} className={p.activo ? "" : "opacity-60"}>
                    <td className="whitespace-nowrap px-3 py-2.5 font-medium">{p.nspm}</td>
                    <td className="px-3 py-2.5">{p.nombre}</td>
                    <td className="px-3 py-2.5">{p.codigoPuntoIns ?? <span className="text-slate-500 dark:text-slate-400">—</span>}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-xs text-slate-700 dark:text-slate-300">
                      {p.vigenteDesde || p.vigenteHasta ? (
                        <>
                          {p.vigenteDesde ? `Desde ${fmtFecha(p.vigenteDesde, { day: "2-digit", month: "2-digit", year: "numeric" })}` : "Desde siempre"}
                          <br />
                          {p.vigenteHasta ? `Hasta ${fmtFecha(p.vigenteHasta, { day: "2-digit", month: "2-digit", year: "numeric" })}` : "Sigue vigente"}
                        </>
                      ) : (
                        <span className="text-slate-500 dark:text-slate-400">Sin límites</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right">{p._count?.muestras ?? 0}</td>
                    <td className="px-3 py-2.5">{p.activo ? "Activo" : "Inactivo"}</td>
                    {puedeEditar && (
                      <td className="whitespace-nowrap px-3 py-2.5 text-right">
                        <button type="button" onClick={() => setEditando(p)} className="mr-2 inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-brand-600 dark:text-slate-400">
                          <Pencil className="h-3.5 w-3.5" />
                          Editar
                        </button>
                        {(p._count?.muestras ?? 0) === 0 && (
                          <button type="button" onClick={() => eliminar(p)} className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-red-600 dark:text-slate-400">
                            <Trash2 className="h-3.5 w-3.5" />
                            Eliminar
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">Un punto con muestras no se puede eliminar: se desactiva para que no aparezca al registrar muestras nuevas.</p>
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-200">Códigos fijos del archivo del SUI</h2>
        {!config ? (
          <SkeletonLista />
        ) : (
          <form onSubmit={guardarConfig} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {CAMPOS_CONFIG.map((f) => (
                <label key={f.clave} className="flex flex-col gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                  {f.etiqueta}
                  <input
                    value={config[f.clave]}
                    onChange={(e) => setConfig({ ...config, [f.clave]: e.target.value })}
                    inputMode="numeric"
                    required
                    disabled={!puedeEditar}
                    className={inputClass}
                  />
                  <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">{f.ayuda}</span>
                </label>
              ))}
            </div>
            {puedeEditar && (
              <div className="mt-4 flex justify-end">
                <button type="submit" disabled={guardandoConfig} className="rounded-full bg-brand-600 px-6 py-2 text-sm font-medium text-white shadow-sm hover:bg-brand-500 disabled:opacity-50">
                  {guardandoConfig ? "Guardando..." : "Guardar"}
                </button>
              </div>
            )}
          </form>
        )}
      </section>

      {editando && <PuntoModal punto={editando === "nuevo" ? null : editando} onClose={() => setEditando(null)} onGuardado={cargarPuntos} />}
      {modal}
    </div>
  );
}
