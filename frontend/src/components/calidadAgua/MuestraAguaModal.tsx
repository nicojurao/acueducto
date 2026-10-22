import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ExternalLink, FileText, Paperclip, Plus, Trash2, X } from "lucide-react";
import { api, urlFoto, CargaPdf, MuestraAgua, MuestraAguaInput, MuestraArchivo, NombreCampoExtraido, PuntoMuestreo } from "../../api/client";
import { useToast } from "../../contexts/ToastContext";
import { useConfirm } from "../ConfirmModal";
import { useCierreAnimado } from "../../lib/useCierreAnimado";
import { inputClass } from "../../lib/ui";
import { validarDocumento } from "../../lib/validarDocumento";
import { avisoFueraDeNorma, nombreCortoPunto, puntoVigenteEn } from "../../lib/calidadAguaNiveles";
import PuntoModal from "./PuntoModal";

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

// En una revisión, estos campos se esperan SIEMPRE: si no se pudieron leer, se piden a mano (los demás —turbiedad,
// coliformes, etc.— pueden no haberse analizado, y vacíos son normales).
const ESPERADOS_EN_REVISION: NombreCampoExtraido[] = ["fechaToma", "horaToma", "fechaRecepcion", "codigoMuestra", "ph", "cloroResidual", "irca"];

function formDesde(m: MuestraAgua | null, puntos: PuntoMuestreo[], carga: CargaPdf | null): Form {
  if (carga) {
    const c = carga.extraccion.campos;
    const f: Form = {
      fechaToma: c.fechaToma.valor ?? "",
      horaToma: c.horaToma.valor ?? "",
      fechaRecepcion: c.fechaRecepcion.valor ?? "",
      codigoMuestra: c.codigoMuestra.valor ?? "",
      radicado: c.radicado.valor ?? "",
      // sin punto por defecto: si no se pudo reconocer, la persona lo elige
      puntoId: carga.extraccion.puntoId ? String(carga.extraccion.puntoId) : "",
      tomadaPor: c.tomadaPor.valor ?? "",
      codigoLaboratorio: "",
    };
    for (const k of CAMPOS_NUM) f[k] = (c as Record<string, { valor: string | null }>)[k]?.valor ?? "";
    return f;
  }
  const f: Form = {
    fechaToma: m?.fechaToma.slice(0, 10) ?? "",
    horaToma: m?.horaToma ?? "",
    fechaRecepcion: m?.fechaRecepcion?.slice(0, 10) ?? "",
    codigoMuestra: m?.codigoMuestra ?? "",
    radicado: m?.radicado ?? "",
    // una muestra nueva a mano arranca sin punto, salvo que haya un único punto activo (los puntos cambian por año)
    puntoId: String(m?.puntoId ?? (puntos.filter((p) => p.activo).length === 1 ? puntos.find((p) => p.activo)!.id : "")),
    tomadaPor: m?.tomadaPor ?? "",
    codigoLaboratorio: m?.codigoLaboratorio ? String(m.codigoLaboratorio) : "",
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

// Alta y edición manual de una muestra, y REVISIÓN de lo extraído de un PDF (carga): en ese caso el PDF original
// se ve al lado, los campos dudosos o que no se pudieron leer salen en amarillo, y nada se guarda hasta que una
// persona confirma.
export default function MuestraAguaModal({
  muestra,
  carga = null,
  puntos,
  puedeEditar,
  onClose,
  onCambio,
  onPuntoCreado,
}: {
  muestra: MuestraAgua | null;
  carga?: CargaPdf | null;
  puntos: PuntoMuestreo[];
  puedeEditar: boolean;
  onClose: () => void;
  onCambio: () => void;
  // para que quien abrió el modal sume a su lista el punto que se creó desde acá
  onPuntoCreado?: (p: PuntoMuestreo) => void;
}) {
  const { saliendo, cerrar } = useCierreAnimado(onClose);
  const { mostrar, mostrarError } = useToast();
  const { pedirConfirmacion, modal } = useConfirm();
  const [form, setForm] = useState<Form>(() => formDesde(muestra, puntos, carga));
  const inicial = useRef(form).current; // valores de arranque: sirve para saber qué campos ya se tocaron
  const [guardando, setGuardando] = useState(false);
  const [verificado, setVerificado] = useState(false);
  const [archivos, setArchivos] = useState<MuestraArchivo[]>([]);
  const [subiendoArchivo, setSubiendoArchivo] = useState(false);
  // Los puntos cambian por año: se pueden crear desde acá (típico al empezar un año, cuando el PDF trae un punto nuevo).
  const [listaPuntos, setListaPuntos] = useState<PuntoMuestreo[]>(puntos);
  const [creandoPunto, setCreandoPunto] = useState(false);
  const revision = carga !== null;
  const soloLectura = !puedeEditar;
  const set = (campo: string, valor: string) => setForm((f) => ({ ...f, [campo]: valor }));

  // El detalle de una muestra existente trae sus archivos (el listado no).
  useEffect(() => {
    if (!muestra) return;
    api.calidadAgua.muestra(muestra.id).then((d) => setArchivos(d.archivos ?? [])).catch(() => {});
  }, [muestra?.id]);

  // Nota amarilla de un campo en revisión. Se quita en cuanto la persona lo cambia (ya lo atendió).
  function notaRevision(nombre: string): string | null {
    if (!carga) return null;
    if (form[nombre] !== inicial[nombre]) return null;
    const c = (carga.extraccion.campos as Record<string, { valor: string | null; confianza: string }>)[nombre];
    if (!c) return null;
    if (c.valor === null) return ESPERADOS_EN_REVISION.includes(nombre as NombreCampoExtraido) ? "No se pudo leer: digítalo mirando el PDF" : null;
    return c.confianza === "baja" ? "Lectura dudosa: verifícala con el PDF" : null;
  }
  const notaPunto = (): string | null => {
    if (!carga || form.puntoId !== inicial.puntoId) return null;
    if (!carga.extraccion.puntoId) return "No se reconoció el punto: selecciónalo";
    return carga.extraccion.puntoConfianza === "baja" ? "Punto deducido por su nombre: verifícalo" : null;
  };
  const camposResaltados = revision
    ? [...Object.keys(form).filter((n) => n !== "puntoId" && notaRevision(n)), ...(notaPunto() ? ["puntoId"] : [])]
    : [];
  // En una revisión con campos por verificar, se exige marcar que se revisaron contra el PDF.
  const hayQueVerificar = revision && (carga!.extraccion.metodo !== "texto_pdf" || camposResaltados.length > 0 || Object.keys(form).some((n) => carga!.extraccion.campos[n as NombreCampoExtraido]?.confianza === "baja"));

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
      codigoLaboratorio: form.codigoLaboratorio.trim() ? Number(form.codigoLaboratorio) : null,
    };
    for (const c of CAMPOS_NUM) datos[c] = limpiar(c, form[c]);

    setGuardando(true);
    try {
      if (carga) await api.calidadAgua.confirmarCarga(carga.id, datos);
      else if (muestra) await api.calidadAgua.actualizarMuestra(muestra.id, datos);
      else await api.calidadAgua.crearMuestra(datos);
      mostrar(carga ? "Muestra confirmada y registrada" : muestra ? "Muestra actualizada" : "Muestra registrada", "exito");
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
      `¿Eliminar la muestra ${muestra.codigoMuestra}? Se borran también sus PDF adjuntos. El cambio queda en el historial.`,
      async () => {
        await api.calidadAgua.eliminarMuestra(muestra.id);
        onCambio();
        cerrar();
      }
    );
  }

  function descartar() {
    if (!carga) return;
    pedirConfirmacion(
      `¿Descartar este PDF (${carga.nombreOriginal})? Se borra el archivo y no se registra ninguna muestra.`,
      async () => {
        await api.calidadAgua.descartarCarga(carga.id);
        onCambio();
        cerrar();
      },
      { textoConfirmar: "Descartar", textoExito: "PDF descartado" }
    );
  }

  async function adjuntar(archivo: File | undefined) {
    if (!archivo || !muestra) return;
    const v = await validarDocumento(archivo);
    if (!v.ok) {
      mostrar(v.mensaje, "error");
      return;
    }
    setSubiendoArchivo(true);
    try {
      const nuevo = await api.calidadAgua.adjuntarArchivo(muestra.id, archivo, "acta");
      setArchivos((a) => [...a, nuevo]);
      mostrar("Acta adjuntada", "exito");
    } catch (err) {
      mostrarError(err, "adjuntar el archivo");
    } finally {
      setSubiendoArchivo(false);
    }
  }

  function quitarArchivo(a: MuestraArchivo) {
    if (!muestra) return;
    pedirConfirmacion(`¿Quitar «${a.nombreOriginal}» de esta muestra?`, async () => {
      await api.calidadAgua.quitarArchivo(muestra.id, a.id);
      setArchivos((l) => l.filter((x) => x.id !== a.id));
    });
  }

  const campo = (
    etiqueta: string,
    nombre: string,
    opciones?: { tipo?: string; requerido?: boolean; ayuda?: string; aviso?: string | null; placeholder?: string; className?: string }
  ) => {
    const nota = notaRevision(nombre);
    return (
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
          className={`${inputClass} ${
            nota
              ? "border-yellow-400 bg-yellow-50 focus:border-yellow-500 dark:border-yellow-500/60 dark:bg-yellow-500/10"
              : opciones?.aviso
              ? "border-amber-400 focus:border-amber-500 dark:border-amber-500/60"
              : ""
          }`}
        />
        {nota ? (
          <span className="flex items-center gap-1 text-[11px] font-normal text-yellow-800 dark:text-yellow-300">
            <AlertTriangle className="h-3 w-3 shrink-0" />
            {nota}
          </span>
        ) : opciones?.aviso ? (
          <span className="flex items-center gap-1 text-[11px] font-normal text-amber-700 dark:text-amber-400">
            <AlertTriangle className="h-3 w-3 shrink-0" />
            {opciones.aviso}
          </span>
        ) : opciones?.ayuda ? (
          <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">{opciones.ayuda}</span>
        ) : null}
      </label>
    );
  };

  const falta = (nombre: string) => !soloLectura && !revision && form[nombre] === "";
  const nPunto = notaPunto();
  const puntoSeleccionado = listaPuntos.find((p) => String(p.id) === form.puntoId);
  const puntoFueraDeVigencia = !!puntoSeleccionado && !!form.fechaToma && !puntoVigenteEn(puntoSeleccionado, form.fechaToma);

  return (
    <>
      <div
        className={`fixed inset-0 z-[2100] flex items-center justify-center bg-black/50 p-4 ${saliendo ? "animate-fade-out" : "animate-fade-in"}`}
        onClick={revision ? undefined : cerrar}
      >
        <div
          className={`flex max-h-[94vh] w-full flex-col rounded-2xl bg-white shadow-2xl dark:bg-slate-900 ${revision ? "max-w-6xl" : "max-w-3xl"} ${saliendo ? "animate-scale-out" : "animate-scale-in"}`}
          onClick={(e) => e.stopPropagation()}
        >
          <header className="flex shrink-0 items-center justify-between gap-3 px-6 pb-3 pt-5">
            <div className="min-w-0">
              <h2 className="truncate text-lg font-semibold text-slate-900 dark:text-slate-100">
                {carga ? "Revisar muestra leída del PDF" : muestra ? `Muestra ${muestra.codigoMuestra}` : "Nueva muestra"}
              </h2>
              {carga ? (
                <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                  {carga.nombreOriginal} · {carga.extraccion.formato ? `Formato ${carga.extraccion.formato}` : "Formato no reconocido"} ·{" "}
                  {carga.extraccion.metodo === "texto_pdf" ? "Texto del PDF" : carga.extraccion.metodo === "ocr" ? "OCR (reconocimiento óptico)" : "Digitación manual"}
                </p>
              ) : (
                muestra && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Origen: {ORIGEN_LABELS[muestra.origenDatos] ?? muestra.origenDatos}
                    {muestra.formatoOrigen ? ` · Formato ${muestra.formatoOrigen}` : ""} · {muestra.estado === "borrador" ? "Borrador" : "Confirmada"}
                  </p>
                )
              )}
            </div>
            <button onClick={cerrar} aria-label="Cerrar" className="rounded-full p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
              <X className="h-5 w-5" />
            </button>
          </header>

          <form className="flex min-h-0 flex-1 flex-col" onSubmit={guardar}>
            <div className={`min-h-0 flex-1 border-y border-slate-200 dark:border-slate-800 ${revision ? "grid grid-cols-1 lg:grid-cols-2" : "overflow-y-auto"}`}>
              <div className={`space-y-5 px-6 py-5 ${revision ? "overflow-y-auto" : ""}`}>
                {revision && (
                  <div className="space-y-2 text-xs">
                    <div className="flex items-start gap-2 rounded-lg border border-yellow-300 bg-yellow-50 px-3 py-2 text-yellow-900 dark:border-yellow-500/40 dark:bg-yellow-500/10 dark:text-yellow-100">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                      <div>
                        Compara con el PDF. Los campos en <strong>amarillo</strong> no se pudieron leer o la lectura es dudosa. Nada se guarda hasta que confirmes abajo.
                      </div>
                    </div>
                    {carga!.extraccion.advertencias.length > 0 && (
                      <ul className="list-inside list-disc rounded-lg bg-slate-50 px-3 py-2 text-slate-700 dark:bg-slate-800/50 dark:text-slate-300">
                        {carga!.extraccion.advertencias.map((a, i) => (
                          <li key={i}>{a}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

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
                      <select
                        value={form.puntoId}
                        onChange={(e) => set("puntoId", e.target.value)}
                        required
                        disabled={soloLectura}
                        className={`${inputClass} ${nPunto ? "border-yellow-400 bg-yellow-50 dark:border-yellow-500/60 dark:bg-yellow-500/10" : ""}`}
                      >
                        <option value="" disabled hidden>
                          Seleccionar...
                        </option>
                        {/* Los puntos que corresponden a la FECHA de la muestra van primero; el resto (de otros años) se puede
                            elegir igual, con un aviso — así se puede cargar un año viejo cuyos puntos hoy ya no están en uso. */}
                        {(() => {
                          const vigentes = listaPuntos.filter((p) => (form.fechaToma ? puntoVigenteEn(p, form.fechaToma) : p.activo));
                          const otros = listaPuntos.filter((p) => !vigentes.includes(p));
                          const opcion = (p: PuntoMuestreo) => (
                            <option key={p.id} value={p.id}>
                              {nombreCortoPunto(p.nombre)} ({p.nspm})
                            </option>
                          );
                          return (
                            <>
                              {form.fechaToma ? (
                                <optgroup label={`Vigentes el ${form.fechaToma.split("-").reverse().join("/")}`}>{vigentes.map(opcion)}</optgroup>
                              ) : (
                                vigentes.map(opcion)
                              )}
                              {otros.length > 0 && <optgroup label="Otros puntos (fuera de vigencia en esa fecha)">{otros.map(opcion)}</optgroup>}
                            </>
                          );
                        })()}
                      </select>
                      {nPunto && (
                        <span className="flex items-center gap-1 text-[11px] font-normal text-yellow-800 dark:text-yellow-300">
                          <AlertTriangle className="h-3 w-3 shrink-0" />
                          {nPunto}
                        </span>
                      )}
                      {puntoFueraDeVigencia && (
                        <span className="flex items-center gap-1 text-[11px] font-normal text-amber-700 dark:text-amber-400">
                          <AlertTriangle className="h-3 w-3 shrink-0" />
                          Este punto no estaba vigente en la fecha de la muestra
                        </span>
                      )}
                      {puedeEditar && !muestra && (
                        <button type="button" onClick={() => setCreandoPunto(true)} className="inline-flex items-center gap-1 self-start text-[11px] font-medium text-brand-600 hover:underline dark:text-brand-400">
                          <Plus className="h-3 w-3" />
                          Crear un punto nuevo
                        </button>
                      )}
                    </label>
                    {campo("Tomada por", "tomadaPor", { className: "sm:col-span-2" })}
                    {campo("Código del laboratorio", "codigoLaboratorio", { ayuda: "Vacío = el de la configuración" })}
                  </div>
                </section>

                <section className="space-y-3 border-t border-slate-200 pt-5 dark:border-slate-800">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Resultados</h3>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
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
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    {campo("Color aparente", "colorAparente")}
                    {campo("Dureza total", "durezaTotal")}
                    {campo("Hierro total", "hierroTotal")}
                    {campo("Cloruros", "cloruros")}
                  </div>
                </section>

                {muestra && (
                  <section className="space-y-2 border-t border-slate-200 pt-5 dark:border-slate-800">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Archivos</h3>
                    {archivos.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">Esta muestra no tiene archivos adjuntos.</p>
                    ) : (
                      <ul className="space-y-1">
                        {archivos.map((a) => (
                          <li key={a.id} className="flex items-center gap-2 text-sm">
                            <FileText className="h-4 w-4 shrink-0 text-slate-500" />
                            <a href={urlFoto(a.archivoUrl)} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-brand-600 hover:underline dark:text-brand-400">
                              {a.nombreOriginal}
                            </a>
                            <span className="shrink-0 text-xs text-slate-500 dark:text-slate-400">{a.tipo === "acta" ? "Acta de toma" : `Resultado${a.formato ? ` (formato ${a.formato})` : ""}`}</span>
                            {puedeEditar && (
                              <button type="button" onClick={() => quitarArchivo(a)} aria-label={`Quitar ${a.nombreOriginal}`} className="shrink-0 rounded p-1 text-slate-500 hover:text-red-600">
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                    {puedeEditar && (
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
                        <Paperclip className="h-3.5 w-3.5" />
                        {subiendoArchivo ? "Subiendo..." : "Adjuntar acta de toma (PDF o imagen)"}
                        <input type="file" accept="application/pdf,image/*" hidden disabled={subiendoArchivo} onChange={(e) => { adjuntar(e.target.files?.[0]); e.target.value = ""; }} />
                      </label>
                    )}
                  </section>
                )}
              </div>

              {revision && (
                <div className="flex min-h-[18rem] flex-col border-t border-slate-200 bg-slate-100 p-3 dark:border-slate-800 dark:bg-slate-950 lg:border-l lg:border-t-0">
                  <div className="mb-2 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                    <span className="font-medium">PDF original</span>
                    <a href={urlFoto(carga!.archivoUrl)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-brand-600 hover:underline dark:text-brand-400">
                      <ExternalLink className="h-3.5 w-3.5" />
                      Abrir en una pestaña
                    </a>
                  </div>
                  <iframe title="PDF original de la muestra" src={urlFoto(carga!.archivoUrl)} className="min-h-[24rem] w-full flex-1 rounded-lg border border-slate-300 bg-white dark:border-slate-700" />
                </div>
              )}
            </div>

            <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 px-6 py-4">
              <div className="flex flex-col gap-2">
                {muestra && puedeEditar && (
                  <button type="button" onClick={eliminar} className="inline-flex items-center gap-1.5 self-start rounded-full px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10">
                    <Trash2 className="h-4 w-4" />
                    Eliminar
                  </button>
                )}
                {revision && (
                  <>
                    <button type="button" onClick={descartar} className="inline-flex items-center gap-1.5 self-start rounded-full px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10">
                      <Trash2 className="h-4 w-4" />
                      Descartar este PDF
                    </button>
                  </>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-end gap-3">
                {hayQueVerificar && (
                  <label className="flex max-w-xs items-start gap-2 text-xs text-slate-700 dark:text-slate-300">
                    <input type="checkbox" checked={verificado} onChange={(e) => setVerificado(e.target.checked)} className="mt-0.5 h-4 w-4 rounded border-slate-300" />
                    Revisé los datos contra el PDF{camposResaltados.length > 0 ? ` (incluidos los ${camposResaltados.length} resaltados)` : ""}
                  </label>
                )}
                <button type="button" onClick={cerrar} className="rounded-full px-5 py-2 text-sm font-medium text-brand-700 hover:bg-brand-50 dark:text-brand-300 dark:hover:bg-slate-800">
                  {soloLectura ? "Cerrar" : revision ? "Dejar para después" : "Cancelar"}
                </button>
                {!soloLectura && (
                  <button
                    type="submit"
                    disabled={guardando || (hayQueVerificar && !verificado)}
                    className="rounded-full bg-brand-600 px-6 py-2 text-sm font-medium text-white shadow-sm hover:bg-brand-500 disabled:opacity-50"
                  >
                    {guardando ? "Guardando..." : revision ? "Confirmar y guardar" : "Guardar"}
                  </button>
                )}
              </div>
            </footer>
          </form>
        </div>
      </div>
      {modal}
      {creandoPunto && (
        <PuntoModal
          punto={null}
          inicial={{
            nombre: carga?.extraccion.puntoTexto ?? "",
            codigoPuntoIns: carga?.extraccion.codigoPuntoIns ?? null,
            vigenteDesde: form.fechaToma ? `${form.fechaToma.slice(0, 4)}-01-01` : undefined,
          }}
          onClose={() => setCreandoPunto(false)}
          onGuardado={(p) => {
            setListaPuntos((l) => [...l, p].sort((a, b) => a.nspm - b.nspm));
            set("puntoId", String(p.id));
            onPuntoCreado?.(p);
          }}
        />
      )}
    </>
  );
}
