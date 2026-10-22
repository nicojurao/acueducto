import { useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, FileText, Loader2, Upload, X, XCircle } from "lucide-react";
import { api, ResultadoCarga } from "../../api/client";
import { useToast } from "../../contexts/ToastContext";
import { useCierreAnimado } from "../../lib/useCierreAnimado";
import { formatoMB, validarDocumento } from "../../lib/validarDocumento";

type Item = {
  clave: string;
  archivo: File;
  // error de validación en el navegador (no se sube)
  invalido: string | null;
  estado: "pendiente" | "leyendo" | "listo";
  resultado: ResultadoCarga | null;
};

const ETIQUETA_FALTANTE: Record<string, string> = {
  fechaToma: "fecha de toma",
  horaToma: "hora de toma",
  fechaRecepcion: "fecha de entrega",
  codigoMuestra: "código",
  radicado: "radicado",
  ph: "pH",
  cloroResidual: "cloro",
  irca: "IRCA",
  alcalinidad: "alcalinidad",
  conductividad: "conductividad",
  turbiedad: "turbiedad",
  coliformesTotales: "coliformes",
  eColi: "E. coli",
  punto: "punto",
};
// Estos pueden no haberse analizado: que falten es normal y no se avisa.
const OPCIONALES = new Set(["turbiedad", "coliformesTotales", "eColi", "alcalinidad", "conductividad", "radicado"]);

// Carga de varios PDF de resultados de laboratorio. Cada archivo se valida en el navegador ANTES de subirlo
// (tipo, tamaño, páginas) y se sube y lee de a uno: se ve el avance y un fallo no frena a los demás. Lo leído NO
// queda registrado: queda pendiente de revisión.
export default function CargaPdfModal({ onClose, onRevisar }: { onClose: () => void; onRevisar: (cargaId: number) => void }) {
  const { saliendo, cerrar } = useCierreAnimado(onClose);
  const { mostrarError } = useToast();
  const [items, setItems] = useState<Item[]>([]);
  const [procesando, setProcesando] = useState(false);
  const [arrastrando, setArrastrando] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);
  const termino = items.length > 0 && items.every((i) => i.estado === "listo" || i.invalido);

  async function agregar(lista: FileList | File[]) {
    const nuevos: Item[] = [];
    for (const archivo of Array.from(lista)) {
      let invalido: string | null = null;
      if (archivo.type !== "application/pdf" && !/\.pdf$/i.test(archivo.name)) invalido = "No es un PDF (los informes de laboratorio se suben en PDF).";
      else {
        const v = await validarDocumento(archivo);
        if (!v.ok) invalido = v.mensaje;
      }
      nuevos.push({ clave: `${archivo.name}-${archivo.size}-${archivo.lastModified}-${Math.random()}`, archivo, invalido, estado: "pendiente", resultado: null });
    }
    setItems((actual) => [...actual, ...nuevos]);
  }

  async function procesar() {
    setProcesando(true);
    for (const item of items.filter((i) => i.estado === "pendiente" && !i.invalido)) {
      setItems((l) => l.map((x) => (x.clave === item.clave ? { ...x, estado: "leyendo" } : x)));
      let resultado: ResultadoCarga;
      try {
        const r = await api.calidadAgua.subirPdf(item.archivo);
        resultado = r.resultados[0];
      } catch (err) {
        resultado = { nombre: item.archivo.name, estado: "error", mensaje: err instanceof Error ? err.message.replace(/^Error \d+: /, "") : "No se pudo subir el archivo" };
      }
      setItems((l) => l.map((x) => (x.clave === item.clave ? { ...x, estado: "listo", resultado } : x)));
    }
    setProcesando(false);
  }

  const pendientes = items.filter((i) => i.estado === "pendiente" && !i.invalido).length;
  const listas = items.filter((i) => i.resultado?.estado === "lista").length;

  function cerrarYAvisar() {
    cerrar();
  }

  return (
    <div className={`fixed inset-0 z-[2100] flex items-center justify-center bg-black/50 p-4 ${saliendo ? "animate-fade-out" : "animate-fade-in"}`} onClick={procesando ? undefined : cerrarYAvisar}>
      <div
        className={`flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl bg-white shadow-2xl dark:bg-slate-900 ${saliendo ? "animate-scale-out" : "animate-scale-in"}`}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-center justify-between gap-3 px-6 pb-3 pt-5">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Cargar PDF de resultados</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">Informes del Laboratorio de Salud Pública (formato de la Gobernación o informe IRCA del INS). Lo leído queda pendiente de tu revisión.</p>
          </div>
          <button onClick={cerrarYAvisar} disabled={procesando} aria-label="Cerrar" className="rounded-full p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-40 dark:hover:bg-slate-800">
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto border-y border-slate-200 px-6 py-5 dark:border-slate-800">
          {!procesando && !termino && (
            <div
              onDragOver={(e) => { e.preventDefault(); setArrastrando(true); }}
              onDragLeave={() => setArrastrando(false)}
              onDrop={(e) => { e.preventDefault(); setArrastrando(false); agregar(e.dataTransfer.files); }}
              className={`flex flex-col items-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center text-sm ${arrastrando ? "border-brand-500 bg-brand-50 dark:bg-brand-500/10" : "border-slate-300 dark:border-slate-700"}`}
            >
              <Upload className="h-7 w-7 text-slate-400" />
              <p className="text-slate-700 dark:text-slate-300">Arrastra aquí los PDF o</p>
              <button type="button" onClick={() => entrada.current?.click()} className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-500">
                Elegir archivos
              </button>
              <p className="text-xs text-slate-500 dark:text-slate-400">Solo PDF · hasta 10 MB y 10 páginas cada uno · puedes elegir varios</p>
              <input ref={entrada} type="file" accept="application/pdf,.pdf" multiple hidden onChange={(e) => { if (e.target.files) agregar(e.target.files); e.target.value = ""; }} />
            </div>
          )}

          {items.length > 0 && (
            <ul className="space-y-2">
              {items.map((i) => (
                <li key={i.clave} className="rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <FileText className="h-4 w-4 shrink-0 text-slate-500" />
                    <span className="min-w-0 flex-1 truncate font-medium text-slate-900 dark:text-slate-100">{i.archivo.name}</span>
                    <span className="shrink-0 text-xs text-slate-500 dark:text-slate-400">{formatoMB(i.archivo.size)} MB</span>
                    {i.estado === "pendiente" && !i.invalido && !procesando && (
                      <button type="button" onClick={() => setItems((l) => l.filter((x) => x.clave !== i.clave))} aria-label={`Quitar ${i.archivo.name}`} className="shrink-0 rounded p-1 text-slate-500 hover:text-red-600">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  {i.invalido && (
                    <p className="mt-1.5 flex items-start gap-1.5 text-xs text-red-700 dark:text-red-300">
                      <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      {i.invalido} No se subirá.
                    </p>
                  )}
                  {i.estado === "leyendo" && (
                    <p className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Leyendo el PDF… (un escaneado tarda unos segundos más)
                    </p>
                  )}
                  {i.resultado?.estado === "lista" && (
                    <div className="mt-1.5 space-y-1 text-xs">
                      <p className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Leído ({i.resultado.metodo === "texto_pdf" ? `formato ${i.resultado.formato}, del texto del PDF` : i.resultado.metodo === "ocr" ? `formato ${i.resultado.formato}, por OCR: verifícalo bien` : "no se pudo leer: se digitará a mano"}). Pendiente de revisión.
                      </p>
                      {i.resultado.faltantes.filter((f) => !OPCIONALES.has(f)).length > 0 && (
                        <p className="flex items-start gap-1.5 text-yellow-800 dark:text-yellow-300">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          Falta por completar: {i.resultado.faltantes.filter((f) => !OPCIONALES.has(f)).map((f) => ETIQUETA_FALTANTE[f] ?? f).join(", ")}.
                        </p>
                      )}
                      <button type="button" onClick={() => onRevisar((i.resultado as Extract<ResultadoCarga, { estado: "lista" }>).cargaId)} className="font-medium text-brand-600 hover:underline dark:text-brand-400">
                        Revisar ahora
                      </button>
                    </div>
                  )}
                  {i.resultado?.estado === "duplicada" && (
                    <p className="mt-1.5 flex items-start gap-1.5 text-xs text-amber-800 dark:text-amber-300">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      {i.resultado.mensaje}. No se cargó de nuevo.
                    </p>
                  )}
                  {i.resultado?.estado === "error" && (
                    <p className="mt-1.5 flex items-start gap-1.5 text-xs text-red-700 dark:text-red-300">
                      <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      {i.resultado.mensaje}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        <footer className="flex items-center justify-between gap-2 px-6 py-4">
          <span className="text-xs text-slate-500 dark:text-slate-400">{termino ? `${listas} ${listas === 1 ? "PDF leído" : "PDF leídos"} y pendientes de revisión` : ""}</span>
          <div className="flex gap-2">
            <button type="button" onClick={cerrarYAvisar} disabled={procesando} className="rounded-full px-5 py-2 text-sm font-medium text-brand-700 hover:bg-brand-50 disabled:opacity-50 dark:text-brand-300 dark:hover:bg-slate-800">
              {termino ? "Listo" : "Cancelar"}
            </button>
            {!termino && (
              <button
                type="button"
                onClick={() => procesar().catch((err) => mostrarError(err, "cargar los PDF"))}
                disabled={procesando || pendientes === 0}
                className="rounded-full bg-brand-600 px-6 py-2 text-sm font-medium text-white shadow-sm hover:bg-brand-500 disabled:opacity-50"
              >
                {procesando ? "Leyendo..." : `Subir y leer ${pendientes} ${pendientes === 1 ? "PDF" : "PDF"}`}
              </button>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
}
