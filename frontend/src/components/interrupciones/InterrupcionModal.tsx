import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { api, BarrioConConteo, InterrupcionServicio } from "../../api/client";
import { useToast } from "../../contexts/ToastContext";
import { useCierreAnimado } from "../../lib/useCierreAnimado";
import { inputClass } from "../../lib/ui";
import { TIPOS_INTERRUPCION, hoyLocal } from "../../lib/interrupciones";
import BusquedaInput from "../BusquedaInput";
import { normalizarBusqueda } from "../../lib/busquedaTexto";

const fmtNum = (n: number) => n.toLocaleString("es-CO");
// Para buscar barrios sin que importen las mayúsculas ni las tildes ("galan" encuentra "GALÁN").
const normalizar = normalizarBusqueda;

// Alta y edición de una suspensión del servicio. Los barrios elegidos dan el número de afectados (suma
// de sus suscriptores), que se puede corregir a mano cuando el corte no alcanzó a todo el barrio.
export default function InterrupcionModal({
  interrupcion,
  onClose,
  onGuardada,
}: {
  interrupcion: InterrupcionServicio | null;
  onClose: () => void;
  onGuardada: () => void;
}) {
  const { saliendo, cerrar } = useCierreAnimado(onClose);
  const { mostrar, mostrarError } = useToast();
  const [fecha, setFecha] = useState(interrupcion?.fecha ?? hoyLocal());
  const [tipo, setTipo] = useState(interrupcion?.tipo ?? 1);
  const [horas, setHoras] = useState(interrupcion ? String(interrupcion.horas) : "");
  const [observaciones, setObservaciones] = useState(interrupcion?.observaciones ?? "");
  const [barrios, setBarrios] = useState<BarrioConConteo[] | null>(null);
  const [sinBarrio, setSinBarrio] = useState(0);
  const [busqueda, setBusqueda] = useState("");
  const [elegidos, setElegidos] = useState<Set<number>>(() => new Set(interrupcion?.barrios.map((b) => b.id) ?? []));
  // true = la persona fijó el número de afectados; false = se calcula con los barrios elegidos
  const [manual, setManual] = useState(Boolean(interrupcion));
  const [afectadosManual, setAfectadosManual] = useState(interrupcion ? String(interrupcion.afectados) : "");
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    api.interrupciones
      .barrios()
      .then((r) => {
        setBarrios(r.barrios);
        setSinBarrio(r.sinBarrio);
      })
      .catch((err) => mostrarError(err, "cargar los barrios"));
  }, []);

  // Al editar, los barrios que ya tenía conservan el conteo de entonces (el reporte ya enviado no debe cambiar).
  const guardados = new Map((interrupcion?.barrios ?? []).map((b) => [b.id, b.suscriptores]));
  const conteo = (b: BarrioConConteo) => guardados.get(b.id) ?? b.suscriptores;
  const todos = barrios !== null && barrios.length > 0 && elegidos.size === barrios.length;
  const suma = (barrios ?? []).filter((b) => elegidos.has(b.id)).reduce((a, b) => a + conteo(b), 0) + (todos ? sinBarrio : 0);
  const afectados = manual ? afectadosManual : String(suma);

  function alternarBarrio(id: number) {
    setElegidos((actual) => {
      const nuevo = new Set(actual);
      if (nuevo.has(id)) nuevo.delete(id);
      else nuevo.add(id);
      return nuevo;
    });
  }

  // Sin búsqueda, los visibles son todos los barrios ("Todos los barrios"); con búsqueda, solo los que coinciden.
  // Los barrios ya elegidos que la búsqueda esconde se conservan.
  const filtrando = busqueda.trim() !== "";
  const visibles = filtrando ? (barrios ?? []).filter((b) => normalizar(b.nombre).includes(normalizar(busqueda.trim()))) : (barrios ?? []);
  const visiblesMarcados = visibles.length > 0 && visibles.every((b) => elegidos.has(b.id));

  function alternarVisibles() {
    setElegidos((actual) => {
      const nuevo = new Set(actual);
      for (const b of visibles) {
        if (visiblesMarcados) nuevo.delete(b.id);
        else nuevo.add(b.id);
      }
      return nuevo;
    });
  }

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    setGuardando(true);
    try {
      const datos = {
        fecha,
        tipo,
        horas: horas.trim(),
        afectados: Number(afectados),
        barrioIds: [...elegidos],
        observaciones: observaciones.trim() || undefined,
      };
      if (interrupcion) await api.interrupciones.actualizar(interrupcion.id, datos);
      else await api.interrupciones.crear(datos);
      mostrar(interrupcion ? "Suspensión actualizada" : "Suspensión registrada", "exito");
      onGuardada();
      cerrar();
    } catch (err) {
      mostrarError(err, "guardar la suspensión");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className={`fixed inset-0 z-[2300] flex items-center justify-center bg-black/50 p-4 ${saliendo ? "animate-fade-out" : "animate-fade-in"}`} onClick={cerrar}>
      <form
        onSubmit={guardar}
        onClick={(e) => e.stopPropagation()}
        className={`flex max-h-[90vh] w-full max-w-lg flex-col rounded-2xl bg-white shadow-2xl dark:bg-slate-900 ${saliendo ? "animate-scale-out" : "animate-scale-in"}`}
      >
        <header className="flex items-center justify-between px-6 pb-3 pt-5">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{interrupcion ? "Editar suspensión del servicio" : "Registrar suspensión del servicio"}</h2>
          <button type="button" onClick={cerrar} aria-label="Cerrar" className="rounded-full p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="space-y-4 overflow-y-auto border-y border-slate-200 px-6 py-5 dark:border-slate-800">
          <div className="grid grid-cols-2 gap-4">
            <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
              Fecha *
              <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} required className={inputClass} />
            </label>
            <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
              Horas sin servicio *
              <input value={horas} onChange={(e) => setHoras(e.target.value)} required inputMode="decimal" placeholder="Ej. 1.5, 6, 9.5" className={inputClass} />
            </label>
          </div>

          <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
            Tipo de suspensión *
            <select value={tipo} onChange={(e) => setTipo(Number(e.target.value))} className={inputClass}>
              {TIPOS_INTERRUPCION.map((t) => (
                <option key={t.codigo} value={t.codigo}>
                  {t.codigo}. {t.nombre}
                </option>
              ))}
            </select>
          </label>

          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">Barrios afectados *</legend>
            {/* Enter en el buscador no debe guardar el formulario */}
            <div onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} className="mb-2">
              <BusquedaInput value={busqueda} onChange={setBusqueda} placeholder="Buscar barrio..." />
            </div>
            <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-300 dark:border-slate-700">
              <label className="sticky top-0 flex cursor-pointer items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
                <input type="checkbox" checked={visiblesMarcados} onChange={alternarVisibles} disabled={!barrios || visibles.length === 0} className="h-4 w-4 rounded border-slate-300" />
                {filtrando ? `Marcar los ${visibles.length} resultados` : "Todos los barrios"}
                <span className="ml-auto text-xs font-normal text-slate-500 dark:text-slate-400">{elegidos.size} elegidos</span>
              </label>
              {!barrios ? (
                <p className="px-3 py-3 text-sm text-slate-500 dark:text-slate-400">Cargando barrios...</p>
              ) : visibles.length === 0 ? (
                <p className="px-3 py-3 text-sm text-slate-500 dark:text-slate-400">Ningún barrio coincide con «{busqueda.trim()}».</p>
              ) : (
                visibles.map((b) => (
                  <label key={b.id} className="flex cursor-pointer items-center gap-2 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800/60">
                    <input type="checkbox" checked={elegidos.has(b.id)} onChange={() => alternarBarrio(b.id)} className="h-4 w-4 rounded border-slate-300" />
                    <span className="min-w-0 flex-1 break-words">{b.nombre}</span>
                    <span className="shrink-0 text-xs text-slate-500 dark:text-slate-400">{fmtNum(conteo(b))}</span>
                  </label>
                ))
              )}
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">A la derecha, los suscriptores activos de cada barrio.</span>
          </fieldset>

          <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
            Suscriptores afectados *
            <input
              value={afectados}
              onChange={(e) => {
                setManual(true);
                setAfectadosManual(e.target.value.replace(/\D/g, ""));
              }}
              required
              inputMode="numeric"
              className={inputClass}
            />
            {manual && elegidos.size > 0 && Number(afectados) !== suma ? (
              <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                La suma de los barrios elegidos es {fmtNum(suma)}.{" "}
                <button type="button" onClick={() => setManual(false)} className="font-medium text-brand-600 hover:underline dark:text-brand-400">
                  Usar ese número
                </button>
              </span>
            ) : (
              <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                {manual ? "Número fijado a mano." : "Suma de los barrios elegidos."} Corrígelo si el corte no alcanzó a todo el barrio.
              </span>
            )}
          </label>

          <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
            Observaciones
            <textarea value={observaciones} onChange={(e) => setObservaciones(e.target.value)} rows={2} maxLength={1000} placeholder="Causa del corte, tramo de tubería, etc. (opcional)" className={`${inputClass} resize-y`} />
          </label>
        </div>

        <footer className="flex justify-end gap-2 px-6 py-4">
          <button type="button" onClick={cerrar} className="rounded-full px-5 py-2 text-sm font-medium text-brand-700 hover:bg-brand-50 dark:text-brand-300 dark:hover:bg-slate-800">
            Cancelar
          </button>
          <button type="submit" disabled={guardando || !barrios} className="rounded-full bg-brand-600 px-6 py-2 text-sm font-medium text-white shadow-sm hover:bg-brand-500 disabled:opacity-50">
            {guardando ? "Guardando..." : "Guardar"}
          </button>
        </footer>
      </form>
    </div>
  );
}
