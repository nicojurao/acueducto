import { useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Maximize2, Minimize2 } from "lucide-react";
import { inputClass } from "../lib/ui";

// Cuadro para escribir textos largos (p. ej. la respuesta a una PQR): empieza con `filas` renglones,
// crece solo mientras se escribe hasta la mitad de la pantalla (de ahí en adelante sale barra) y
// tiene «Ampliar» para escribir a pantalla completa. La vista ampliada edita el mismo texto.
// La vista ampliada se monta en document.body (los modales usan transform en su animación, y eso
// rompe un position:fixed adentro). Los clics dentro de ella igual suben por el árbol de React
// hasta el modal, que los detiene: no cierran el modal de atrás.

interface Props {
  etiqueta: string;
  value: string;
  onChange: (valor: string) => void;
  placeholder?: string;
  filas?: number;
}

export default function AreaTextoAmpliable({ etiqueta, value, onChange, placeholder, filas = 10 }: Props) {
  const id = useId();
  const ref = useRef<HTMLTextAreaElement>(null);
  const grandeRef = useRef<HTMLTextAreaElement>(null);
  const [ampliado, setAmpliado] = useState(false);

  // Alto según el contenido: nunca menos de `filas` renglones (lo da rows) ni más de media pantalla.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    const borde = el.offsetHeight - el.clientHeight;
    const maximo = Math.round(window.innerHeight * 0.5);
    const necesario = el.scrollHeight + borde;
    el.style.height = `${Math.min(necesario, maximo)}px`;
    el.style.overflowY = necesario > maximo ? "auto" : "hidden";
  }, [value, ampliado]);

  function abrir() {
    setAmpliado(true);
    // El cursor queda al final del texto, como si se siguiera escribiendo.
    requestAnimationFrame(() => {
      const el = grandeRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    });
  }

  function cerrar() {
    setAmpliado(false);
    requestAnimationFrame(() => ref.current?.focus());
  }

  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-xs font-medium text-slate-600 dark:text-slate-400">
          {etiqueta}
        </label>
        <button
          type="button"
          onClick={abrir}
          title="Escribir a pantalla completa"
          className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium text-brand-600 hover:bg-brand-50 dark:text-brand-400 dark:hover:bg-slate-800"
        >
          <Maximize2 className="h-3.5 w-3.5" />
          Ampliar
        </button>
      </div>
      <textarea
        id={id}
        ref={ref}
        rows={filas}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`${inputClass} w-full resize-none`}
      />

      {ampliado &&
        createPortal(
          <div className="fixed inset-0 z-[2100] flex bg-black/60 p-2 animate-fade-in sm:p-6" onClick={cerrar}>
            <div
              className="mx-auto flex h-full w-full max-w-4xl flex-col rounded-xl bg-white shadow-xl dark:bg-slate-900"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{etiqueta}</h3>
                <button
                  type="button"
                  onClick={cerrar}
                  className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-500"
                >
                  <Minimize2 className="h-4 w-4" />
                  Listo
                </button>
              </div>
              <textarea
                ref={grandeRef}
                value={value}
                onChange={(e) => onChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.preventDefault();
                    cerrar();
                  }
                }}
                placeholder={placeholder}
                className="min-h-0 flex-1 resize-none bg-transparent px-4 py-3 text-base leading-relaxed text-slate-900 outline-none placeholder:text-slate-400 dark:text-slate-100"
              />
              <p className="shrink-0 border-t border-slate-200 px-4 py-2 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                Pulsa «Listo» o Esc para volver. El texto queda igual en el cuadro pequeño.
              </p>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
