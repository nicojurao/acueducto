import { COLOR_SIN_MUESTRAS, NIVELES, colorNivel, esNivel, etiquetaEstado } from "../../lib/calidadAguaNiveles";
import { useTheme } from "../../contexts/ThemeContext";
import type { EstadoMes, NivelRiesgo } from "../../api/domains/calidadAgua";

// Nivel de riesgo con ícono + nombre. El color solo acompaña (la marca de color es el ícono / el punto);
// el texto va siempre en tinta normal, nunca en el color del nivel, y el nombre del nivel nunca falta.
export default function NivelBadge({ estado, className = "" }: { estado: EstadoMes | NivelRiesgo | null | undefined; className?: string }) {
  const { dark } = useTheme();
  if (!estado) return null;
  const color = esNivel(estado) ? colorNivel(estado, dark) : COLOR_SIN_MUESTRAS;
  const Icono = esNivel(estado) ? NIVELES[estado].Icono : null;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 ${className}`}
    >
      {Icono ? (
        <Icono className="h-3.5 w-3.5 shrink-0" style={{ color }} aria-hidden />
      ) : (
        <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden />
      )}
      {etiquetaEstado(estado)}
    </span>
  );
}
