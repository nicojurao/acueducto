import { Download } from "lucide-react";
import { fmtHoras } from "../../lib/interrupciones";

// Una tarjeta por mes del año: cuántas suspensiones hubo, cuántas horas sin servicio sumaron y una barra
// que las compara con el mes más cargado del año. Al abrirla se ve la lista de ese mes; el icono de la
// esquina baja directamente el CSV del SUI de ese mes. Un mes sin suspensiones queda apagado: no hay nada que abrir.
export default function TarjetaMes({
  nombre,
  suspensiones,
  horas,
  maximo,
  esActual,
  descargando,
  onAbrir,
  onDescargar,
}: {
  nombre: string;
  suspensiones: number;
  horas: number;
  maximo: number;
  esActual: boolean;
  descargando: boolean;
  onAbrir: () => void;
  onDescargar: () => void;
}) {
  const hay = suspensiones > 0;
  const porcentaje = hay && maximo > 0 ? Math.max(6, Math.round((suspensiones / maximo) * 100)) : 0;
  return (
    <div className="relative">
      <button
        type="button"
        disabled={!hay}
        onClick={onAbrir}
        title={esActual ? "Mes actual" : undefined}
        aria-label={hay ? `Ver ${suspensiones === 1 ? "la suspensión" : `las ${suspensiones} suspensiones`} de ${nombre}` : `${nombre}: sin suspensiones`}
        className={`flex w-full flex-col rounded-xl border-l-4 p-3 text-left shadow-sm transition-shadow sm:p-4 ${
          hay
            ? "cursor-pointer border-brand-500 bg-white hover:shadow-md dark:bg-slate-900"
            : "cursor-default border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900/50"
        } ${esActual ? "ring-2 ring-brand-200 dark:ring-brand-500/30" : ""}`}
      >
        <span className="pr-8 text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-400">{nombre}</span>
        <span className={`mt-2 text-3xl font-bold leading-none ${hay ? "text-slate-900 dark:text-slate-100" : "text-slate-300 dark:text-slate-600"}`}>{suspensiones}</span>
        <span className="mt-1 text-xs text-slate-600 dark:text-slate-400">{!hay ? "Sin suspensiones" : suspensiones === 1 ? "suspensión" : "suspensiones"}</span>
        <span className="mt-1 h-4 text-xs text-slate-500">{hay ? `${fmtHoras(horas)} h sin servicio` : ""}</span>
        <span className="mt-2 block h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800">
          <span className="block h-full rounded-full bg-brand-500" style={{ width: `${porcentaje}%` }} />
        </span>
      </button>
      {hay && (
        <button
          type="button"
          onClick={onDescargar}
          disabled={descargando}
          aria-label={`Descargar el CSV del SUI de ${nombre}`}
          title="Descargar el CSV del SUI de este mes"
          className="absolute right-2 top-2 rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-brand-700 disabled:opacity-50 dark:hover:bg-slate-800 dark:hover:text-brand-300"
        >
          <Download className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
