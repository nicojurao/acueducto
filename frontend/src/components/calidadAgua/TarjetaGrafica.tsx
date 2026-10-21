import { useState } from "react";
import { BarChart3, Table2 } from "lucide-react";

// Tarjeta contenedora de una gráfica con su "gemelo en tabla": todo valor que la gráfica muestra (y el
// tooltip, que solo aparece al pasar el mouse) también se puede leer en la tabla. Los filtros no viven
// acá: están en una sola fila arriba del dashboard y escopan todo lo de abajo.
export default function TarjetaGrafica({
  titulo,
  subtitulo,
  grafica,
  tabla,
  className = "",
}: {
  titulo: string;
  subtitulo?: string;
  grafica: React.ReactNode;
  tabla: React.ReactNode;
  className?: string;
}) {
  const [verTabla, setVerTabla] = useState(false);
  return (
    <section className={`rounded-xl border border-brand-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 ${className}`}>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{titulo}</h3>
          {subtitulo && <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{subtitulo}</p>}
        </div>
        <button
          type="button"
          onClick={() => setVerTabla((v) => !v)}
          aria-pressed={verTabla}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          {verTabla ? <BarChart3 className="h-3.5 w-3.5" /> : <Table2 className="h-3.5 w-3.5" />}
          {verTabla ? "Ver gráfica" : "Ver tabla"}
        </button>
      </div>
      {verTabla ? <div className="max-h-72 overflow-auto">{tabla}</div> : grafica}
    </section>
  );
}
