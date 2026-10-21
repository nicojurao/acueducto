import { useState } from "react";
import { AlertTriangle, Trash2, X } from "lucide-react";
import { api, MuestraAgua, MuestraAguaInput, PuntoMuestreo } from "../../api/client";
import { useToast } from "../../contexts/ToastContext";
import { useConfirm } from "../ConfirmModal";
import { useCierreAnimado } from "../../lib/useCierreAnimado";
import { inputClass } from "../../lib/ui";
import { avisoFueraDeNorma, nombreCortoPunto } from "../../lib/calidadAguaNiveles";

const ORIGEN_LABELS: Record<string, string> = {
  texto_pdf: "Texto del PDF",
  ocr: "OCR",
  manual: "Digitada a mano",
  historico: "Carga inicial del histórico",
};

type Form = Record<string, string>;

const CAMPOS_NUM = [
  "turbiedad", "ph", "cloroResidual", "alcalinidad", "conductividad", "coliformesTotales", "eColi", "irca",
  "colorAparente", "durezaTotal", "hierroTotal", "cloruros",
] as const;

function formDesde(m: MuestraAgua | null, puntos: PuntoMuestreo[]): Form {
  const f: Form = {
    fechaToma: m?.fechaToma.slice(0, 10) ?? "",
    horaToma: m?.horaToma ?? "",
    fechaRecepcion: m?.fechaRecepcion?.slice(0, 10) ?? "",
    codigoMuestra: m?.codigoMuestra ?? "",
    radicado: m?.radicado ?? "",
    puntoId: String(m?.puntoId ?? puntos.find((p) => p.activo)?.id ?? ""),
    tomadaPor: m?.tomadaPor ?? "",
  };
  for (const c of CAMPOS_NUM) f[c] = m?.[c] ?? "";
  return f;
}

// Lo que se digita como el laboratorio lo escribe se traduce: "<1" en coliformes/E. coli es 0 (así se
// reporta al SUI) y "No determinado" en turbiedad queda vacío (celda vacía en el archivo).
function limpiar(campo: string, valor: string): string | null {
  const v = valor.trim();
  if (v === "") return null;
  if ((campo === "coliformesTotales" || campo === "eColi") && /^<\s*1$/.test(v)) return "0";
  if (/^no\s+determinad/i.test(v)) return null;
  return v;
}

// Alta y edición manual de una muestra. También es la base de la pantalla de revisión de los PDF: lo que
// se extrae de un informe llega a este mismo formulario para que una persona lo confirme.
export default function MuestraAguaModal({
  muestra,
  puntos,
  puedeEditar,
  onClose,
  onCambio,
}: {
  muestra: MuestraAgua | null;
  puntos: PuntoMuestreo[];
  puedeEditar: boolean;
  onClose: () => void;
  onCambio: () => void;
}) {
  const { saliendo, cerrar } = useCierreAnimado(onClose);
  const { mostrar, mostrarError } = useToast();
  const { pedirConfirmacion, modal } = useConfirm();
  const [form, setForm] = useState<Form>(() => formDesde(muestra, puntos));
  const [guardando, setGuardando] = useState(false);
  const soloLectura = !puedeEditar;
  const set = (campo: string, valor: string) => setForm((f) => ({ ...f, [campo]: valor }));

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(form.horaToma) && form.horaToma !== "") {
      mostrar("La hora debe ser HH:MM de 24 horas (ej. 08:40)", "error");
      return;
    }
    const datos: MuestraAguaInput = {
      fechaToma: form.fechaToma,
      horaToma: form.horaToma || null,
      fechaRecepcion: form.fechaRecepcion || null,
      codigoMuestra: form.codigoMuestra.trim(),
      radicado: form.radicado.trim() || null,
      puntoId: Number(form.puntoId),
      tomadaPor: form.tomadaPor.trim() || null,
    };
    for (const c of CAMPOS_NUM) datos[c] = limpiar(c, form[c]);

    setGuardando(true);
    try {
      if (muestra) await api.calidadAgua.actualizarMuestra(muestra.id, datos);
      else await api.calidadAgua.crearMuestra(datos);
      mostrar(muestra ? "Muestra actualizada" : "Muestra registrada", "exito");
      onCambio();
      cerrar();
    } catch (err) {
      mostrarError(err, "guardar la muestra");
    } finally {
      setGuardando(false);
    }
  }

  function eliminar() {
    if (!muestra) return;
    pedirConfirmacion(
      `¿Eliminar la muestra ${muestra.codigoMuestra}? Se borra también su PDF original, si lo tiene. El cambio queda en el historial.`,
      async () => {
        await api.calidadAgua.eliminarMuestra(muestra.id);
        onCambio();
        cerrar();
      }
    );
  }

  const campo = (
    etiqueta: string,
    nombre: string,
    opciones?: { tipo?: string; requerido?: boolean; ayuda?: string; aviso?: string | null; placeholder?: string; className?: string }
  ) => (
    <label className={`flex min-w-0 flex-col gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 ${opciones?.className ?? ""}`}>
      {etiqueta}
      {opciones?.requerido ? " *" : ""}
      <input
        type={opciones?.tipo ?? "text"}
        inputMode={opciones?.tipo ? undefined : CAMPOS_NUM.includes(nombre as never) ? "decimal" : undefined}
        value={form[nombre]}
        onChange={(e) => set(nombre, e.target.value)}
        required={opciones?.requerido}
        disabled={soloLectura}
        placeholder={opciones?.placeholder}
        className={`${inputClass} ${opciones?.aviso ? "border-amber-400 focus:border-amber-500 dark:border-amber-500/60" : ""}`}
      />
      {opciones?.aviso ? (
        <span className="flex items-center gap-1 text-[11px] font-normal text-amber-700 dark:text-amber-400">
          <AlertTriangle className="h-3 w-3 shrink-0" />
          {opciones.aviso}
        </span>
      ) : opciones?.ayuda ? (
        <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">{opciones.ayuda}</span>
      ) : null}
    </label>
  );

  const falta = (nombre: string) => !soloLectura && form[nombre] === "";

  return (
    <>
    <div
      className={`fixed inset-0 z-[2100] flex items-center justify-center bg-black/50 p-4 ${saliendo ? "animate-fade-out" : "animate-fade-in"}`}
      onClick={cerrar}
    >
      <div
        className={`flex max-h-[90vh] w-full max-w-3xl flex-col rounded-2xl bg-white shadow-2xl dark:bg-slate-900 ${saliendo ? "animate-scale-out" : "animate-scale-in"}`}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex shrink-0 items-center justify-between gap-3 px-6 pb-3 pt-5">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-semibold text-slate-900 dark:text-slate-100">
              {muestra ? `Muestra ${muestra.codigoMuestra}` : "Nueva muestra"}
            </h2>
            {muestra && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Origen: {ORIGEN_LABELS[muestra.origenDatos] ?? muestra.origenDatos}
                {muestra.formatoOrigen ? ` · Formato ${muestra.formatoOrigen}` : ""} · {muestra.estado === "borrador" ? "Borrador" : "Confirmada"}
              </p>
            )}
          </div>
          <button onClick={cerrar} aria-label="Cerrar" className="rounded-full p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="h-5 w-5" />
          </button>
        </header>

        <form className="flex min-h-0 flex-1 flex-col" onSubmit={guardar}>
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto border-y border-slate-200 px-6 py-5 dark:border-slate-800">
            <section className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Identificación</h3>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                {campo("Fecha de toma", "fechaToma", { tipo: "date", requerido: true })}
                {campo("Hora de toma", "horaToma", {
                  tipo: "time",
                  ayuda: falta("horaToma") ? "Obligatoria para el archivo del SUI (sale del acta de toma)" : undefined,
                })}
                {campo("Fecha de entrega al laboratorio", "fechaRecepcion", { tipo: "date" })}
                {campo("Código de la muestra", "codigoMuestra", { requerido: true, ayuda: "«Muestra No.» del INS; si no la trae, el radicado" })}
                {campo("Radicado", "radicado")}
                <label className="flex min-w-0 flex-col gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                  Punto de muestreo *
                  <select value={form.puntoId} onChange={(e) => set("puntoId", e.target.value)} required disabled={soloLectura} className={inputClass}>
                    <option value="" disabled hidden>
                      Seleccionar...
                    </option>
                    {puntos
                      .filter((p) => p.activo || String(p.id) === form.puntoId)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {nombreCortoPunto(p.nombre)} ({p.nspm}){p.activo ? "" : " — inactivo"}
                        </option>
                      ))}
                  </select>
                </label>
                {campo("Tomada por", "tomadaPor", { className: "sm:col-span-3" })}
              </div>
            </section>

            <section className="space-y-3 border-t border-slate-200 pt-5 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Resultados</h3>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                {campo("pH", "ph", { aviso: avisoFueraDeNorma("ph", form.ph), ayuda: falta("ph") ? "Obligatorio para el SUI" : undefined })}
                {campo("Cloro residual libre (mg/L)", "cloroResidual", { aviso: avisoFueraDeNorma("cloroResidual", form.cloroResidual), ayuda: falta("cloroResidual") ? "Obligatorio para el SUI" : undefined })}
                {campo("Turbiedad (NTU)", "turbiedad", { aviso: avisoFueraDeNorma("turbiedad", form.turbiedad), ayuda: "Vacío si no se determinó" })}
                {campo("IRCA de la muestra", "irca", { ayuda: falta("irca") ? "Obligatorio para el SUI (el que reporta el laboratorio)" : "El que reporta el laboratorio" })}
                {campo("Coliformes totales", "coliformesTotales", { aviso: avisoFueraDeNorma("coliformesTotales", form.coliformesTotales), ayuda: "«<1» se guarda como 0; vacío si no hubo análisis" })}
                {campo("E. coli", "eColi", { aviso: avisoFueraDeNorma("eColi", form.eColi), ayuda: "Aparece como «Coliformes fecales» en el PDF" })}
                {campo("Alcalinidad total (mg/L)", "alcalinidad")}
                {campo("Conductividad (µS/cm)", "conductividad")}
              </div>
            </section>

            <section className="space-y-3 border-t border-slate-200 pt-5 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Otras características (solo si se reportan)</h3>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                {campo("Color aparente", "colorAparente")}
                {campo("Dureza total", "durezaTotal")}
                {campo("Hierro total", "hierroTotal")}
                {campo("Cloruros", "cloruros")}
              </div>
            </section>
          </div>

          <footer className="flex shrink-0 items-center justify-between gap-2 px-6 py-4">
            <div>
              {muestra && puedeEditar && (
                <button
                  type="button"
                  onClick={eliminar}
                  className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"
                >
                  <Trash2 className="h-4 w-4" />
                  Eliminar
                </button>
              )}
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={cerrar} className="rounded-full px-5 py-2 text-sm font-medium text-brand-700 hover:bg-brand-50 dark:text-brand-300 dark:hover:bg-slate-800">
                {soloLectura ? "Cerrar" : "Cancelar"}
              </button>
              {!soloLectura && (
                <button type="submit" disabled={guardando} className="rounded-full bg-brand-600 px-6 py-2 text-sm font-medium text-white shadow-sm hover:bg-brand-500 disabled:opacity-50">
                  {guardando ? "Guardando..." : "Guardar"}
                </button>
              )}
            </div>
          </footer>
        </form>
      </div>
    </div>
    {modal}
    </>
  );
}
