import { useState } from "react";
import { Info, X } from "lucide-react";
import { api, PuntoMuestreo } from "../../api/client";
import { useToast } from "../../contexts/ToastContext";
import { useCierreAnimado } from "../../lib/useCierreAnimado";
import { inputClass } from "../../lib/ui";

// Alta y edición de un punto de muestreo. Se usa desde el catálogo (Puntos y configuración) y desde la revisión de un
// PDF, cuando el informe trae un punto que todavía no está en el catálogo (algo normal cuando cambia el año).
export default function PuntoModal({
  punto,
  inicial,
  onClose,
  onGuardado,
}: {
  punto: PuntoMuestreo | null;
  // para precargar al crear (ej. desde la revisión: nombre y código del INS leídos del PDF, vigencia desde el año de la muestra)
  inicial?: { nombre?: string; codigoPuntoIns?: number | null; vigenteDesde?: string };
  onClose: () => void;
  onGuardado: (p: PuntoMuestreo) => void;
}) {
  const { saliendo, cerrar } = useCierreAnimado(onClose);
  const { mostrar, mostrarError } = useToast();
  const [nspm, setNspm] = useState(punto ? String(punto.nspm) : "");
  const [nombre, setNombre] = useState(punto?.nombre ?? inicial?.nombre ?? "");
  const [codigoIns, setCodigoIns] = useState(punto?.codigoPuntoIns ? String(punto.codigoPuntoIns) : inicial?.codigoPuntoIns ? String(inicial.codigoPuntoIns) : "");
  const [desde, setDesde] = useState(punto ? punto.vigenteDesde?.slice(0, 10) ?? "" : inicial?.vigenteDesde ?? `${new Date().getFullYear()}-01-01`);
  const [hasta, setHasta] = useState(punto?.vigenteHasta?.slice(0, 10) ?? "");
  const [activo, setActivo] = useState(punto?.activo ?? true);
  const [guardando, setGuardando] = useState(false);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    setGuardando(true);
    try {
      const datos = {
        nspm: Number(nspm),
        nombre: nombre.trim(),
        codigoPuntoIns: codigoIns.trim() ? Number(codigoIns) : null,
        vigenteDesde: desde || null,
        vigenteHasta: hasta || null,
      };
      const guardado = punto ? await api.calidadAgua.actualizarPunto(punto.id, { ...datos, activo }) : await api.calidadAgua.crearPunto(datos);
      mostrar(punto ? "Punto actualizado" : "Punto creado", "exito");
      onGuardado(guardado);
      cerrar();
    } catch (err) {
      mostrarError(err, "guardar el punto de muestreo");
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
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{punto ? "Editar punto de muestreo" : "Nuevo punto de muestreo"}</h2>
          <button type="button" onClick={cerrar} aria-label="Cerrar" className="rounded-full p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="h-5 w-5" />
          </button>
        </header>
        <div className="space-y-4 overflow-y-auto border-y border-slate-200 px-6 py-5 dark:border-slate-800">
          <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
            NSPM (número del punto en el SUI) *
            <input value={nspm} onChange={(e) => setNspm(e.target.value)} required inputMode="numeric" className={inputClass} />
          </label>
          <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
            Nombre / ubicación *
            <textarea value={nombre} onChange={(e) => setNombre(e.target.value)} required rows={2} className={`${inputClass} resize-y`} />
          </label>
          <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
            Código del punto en el informe del INS
            <input value={codigoIns} onChange={(e) => setCodigoIns(e.target.value)} inputMode="numeric" className={inputClass} />
            <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">«Código Punto» del informe del INS (formato B); sirve para reconocer el punto automáticamente. Déjalo vacío si no lo conoces.</span>
          </label>
          <div className="grid grid-cols-2 gap-4">
            <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
              Se muestrea desde
              <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className={inputClass} />
            </label>
            <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
              Hasta (vacío = sigue vigente)
              <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} className={inputClass} />
            </label>
          </div>
          <p className="flex items-start gap-2 rounded-lg bg-brand-50 px-3 py-2 text-xs text-brand-900 dark:bg-brand-500/10 dark:text-brand-100">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Los puntos pueden cambiar de un año a otro. Si un punto <strong>se muda</strong>, no edites su ubicación (el histórico pasaría a mostrar el lugar nuevo):
              ciérrale la vigencia y crea otro punto con su propio NSPM. Las muestras viejas conservan el punto con que se tomaron.
            </span>
          </p>
          {punto && (
            <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
              <input type="checkbox" checked={activo} onChange={(e) => setActivo(e.target.checked)} className="h-4 w-4 rounded border-slate-300" />
              Activo (se ofrece por defecto al registrar muestras)
            </label>
          )}
        </div>
        <footer className="flex justify-end gap-2 px-6 py-4">
          <button type="button" onClick={cerrar} className="rounded-full px-5 py-2 text-sm font-medium text-brand-700 hover:bg-brand-50 dark:text-brand-300 dark:hover:bg-slate-800">
            Cancelar
          </button>
          <button type="submit" disabled={guardando} className="rounded-full bg-brand-600 px-6 py-2 text-sm font-medium text-white shadow-sm hover:bg-brand-500 disabled:opacity-50">
            {guardando ? "Guardando..." : "Guardar"}
          </button>
        </footer>
      </form>
    </div>
  );
}
