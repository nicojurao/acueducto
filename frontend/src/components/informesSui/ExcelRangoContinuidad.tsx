import { useState } from "react";
import { Download } from "lucide-react";
import { api } from "../../api/client";
import { useToast } from "../../contexts/ToastContext";
import { inputClass } from "../../lib/ui";
import { NOMBRES_MES } from "../../lib/interrupciones";

// Excel del informe 51 de varios meses: una fila por mes (como se reporta al SUI), de «desde» a «hasta».

interface Mes {
  anio: number;
  mes: number; // 1 a 12
}

const orden = (m: Mes) => m.anio * 12 + (m.mes - 1);
const sello = (m: Mes) => `${m.anio}-${String(m.mes).padStart(2, "0")}`;

function SelectorMes({ etiqueta, valor, anios, onCambio }: { etiqueta: string; valor: Mes; anios: number[]; onCambio: (m: Mes) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="w-12 text-sm text-slate-600 dark:text-slate-400">{etiqueta}</span>
      <select
        value={valor.mes}
        onChange={(e) => onCambio({ ...valor, mes: Number(e.target.value) })}
        className={inputClass}
        aria-label={`Mes «${etiqueta.toLowerCase()}»`}
      >
        {NOMBRES_MES.map((nombre, i) => (
          <option key={nombre} value={i + 1}>
            {nombre}
          </option>
        ))}
      </select>
      <select
        value={valor.anio}
        onChange={(e) => onCambio({ ...valor, anio: Number(e.target.value) })}
        className={inputClass}
        aria-label={`Año «${etiqueta.toLowerCase()}»`}
      >
        {anios.map((a) => (
          <option key={a} value={a}>
            {a}
          </option>
        ))}
      </select>
    </div>
  );
}

export default function ExcelRangoContinuidad() {
  const { mostrarError } = useToast();
  const hoy = new Date();
  const actual: Mes = { anio: hoy.getFullYear(), mes: hoy.getMonth() + 1 };
  // Por defecto, lo que va del año hasta el último mes terminado.
  const anterior: Mes = actual.mes === 1 ? { anio: actual.anio - 1, mes: 12 } : { anio: actual.anio, mes: actual.mes - 1 };
  const [desde, setDesde] = useState<Mes>({ anio: anterior.anio, mes: 1 });
  const [hasta, setHasta] = useState<Mes>(anterior);
  const [descargando, setDescargando] = useState(false);
  const anios = Array.from({ length: 6 }, (_, i) => actual.anio - i);

  const problema =
    orden(desde) > orden(hasta)
      ? "El mes «desde» no puede ser posterior al mes «hasta»."
      : orden(hasta) > orden(actual)
        ? "El rango no puede incluir meses que todavía no empiezan."
        : null;
  const cuantos = orden(hasta) - orden(desde) + 1;

  async function descargar(e: React.FormEvent) {
    e.preventDefault();
    if (problema) return;
    setDescargando(true);
    try {
      await api.informesSui.descargarContinuidadRango(sello(desde), sello(hasta));
    } catch (err) {
      mostrarError(err, "No se pudo descargar el Excel");
    } finally {
      setDescargando(false);
    }
  }

  return (
    <form onSubmit={descargar} className="rounded-xl border border-brand-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">Excel de varios meses</h3>
      <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">Una fila por mes, con las tres cifras del informe, el detalle por estrato y las suspensiones.</p>
      <div className="mt-3 space-y-2">
        <SelectorMes etiqueta="Desde" valor={desde} anios={anios} onCambio={setDesde} />
        <SelectorMes etiqueta="Hasta" valor={hasta} anios={anios} onCambio={setHasta} />
      </div>
      {problema && <p className="mt-2 text-xs text-red-600 dark:text-red-400">{problema}</p>}
      <button
        type="submit"
        disabled={!!problema || descargando}
        className="btn-accion mt-3 flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-500 disabled:opacity-50"
      >
        <Download className="h-4 w-4" />
        {descargando ? "Descargando…" : problema ? "Descargar Excel" : `Descargar Excel (${cuantos} ${cuantos === 1 ? "mes" : "meses"})`}
      </button>
    </form>
  );
}
