import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { MesDashboard } from "../../api/domains/calidadAgua";
import { MESES, MESES_CORTOS, NIVELES, ORDEN_NIVELES, colorNivel, esNivel, etiquetaEstado, fmtNum } from "../../lib/calidadAguaNiveles";
import { useTheme } from "../../contexts/ThemeContext";
import NivelBadge from "./NivelBadge";

// Tokens de cromo de gráfica (rejilla, ejes, tinta) — claro / oscuro.
export function cromo(dark: boolean) {
  return dark
    ? { grid: "#2c2c2a", eje: "#383835", muted: "#898781", secundaria: "#c3c2b7", tinta: "#f1f5f9", superficie: "#0f172a" }
    : { grid: "#e1e0d9", eje: "#c3c2b7", muted: "#898781", secundaria: "#52514e", tinta: "#0b0b0b", superficie: "#ffffff" };
}

// barra: alto dibujado. Un mes con muestras y IRCA 0 necesita un tope mínimo visible (si no, se confunde con
// un mes sin muestras); el valor real sigue en irca (rótulo, tooltip y tabla).
type Fila = { mes: number; nombre: string; irca: number | null; barra: number | null; mesData: MesDashboard };

const ALTO_MINIMO_BARRA = 1.2; // en unidades de IRCA (de 0 a 100)

function TooltipMes({ active, payload }: { active?: boolean; payload?: { payload: Fila }[] }) {
  if (!active || !payload?.length) return null;
  const { mesData: m } = payload[0].payload;
  return (
    <div className="max-w-xs rounded-lg border border-slate-200 bg-white p-3 text-xs shadow-lg dark:border-slate-700 dark:bg-slate-900">
      <div className="mb-1 font-medium text-slate-600 dark:text-slate-300">{MESES[m.mes - 1]}</div>
      {m.ircaMensual === null ? (
        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{etiquetaEstado(m.estado)}</div>
      ) : (
        <>
          <div className="text-lg font-semibold leading-tight text-slate-900 dark:text-slate-100">IRCA {fmtNum(m.ircaMensual)}</div>
          <div className="mt-1.5">
            <NivelBadge estado={m.estado} />
          </div>
          <div className="mt-1.5 text-slate-600 dark:text-slate-400">
            {m.muestras} {m.muestras === 1 ? "muestra" : "muestras"}
          </div>
          {m.causas.length > 0 && (
            <div className="mt-1 text-slate-600 dark:text-slate-400">Causa: {m.causas.map((c) => c.nombre).join(", ")}</div>
          )}
        </>
      )}
      {m.muestras > 0 && (
        <div className="mt-1 text-slate-600 dark:text-slate-400">
          {m.csvGenerado ? "CSV del SUI generado" : "CSV del SUI pendiente"}
        </div>
      )}
    </div>
  );
}

// IRCA mensual (Res. 2115 Art. 14) en barras coloreadas por nivel de riesgo (Art. 15). Un mes sin
// muestras queda SIN barra (no es "sin riesgo"). Un mes con IRCA 0 tiene un tope mínimo visible para
// distinguirlo del hueco. Los valores se rotulan solo cuando hay riesgo; el resto va en tooltip y tabla.
export default function IrcaMensualChart({
  meses,
  mesSeleccionado,
  onSeleccionarMes,
}: {
  meses: MesDashboard[];
  mesSeleccionado: number | null;
  onSeleccionarMes: (mes: number | null) => void;
}) {
  const { dark } = useTheme();
  const c = cromo(dark);
  const datos: Fila[] = meses.map((m) => ({
    mes: m.mes,
    nombre: MESES_CORTOS[m.mes - 1],
    irca: m.ircaMensual === null ? null : Number(m.ircaMensual),
    barra: m.ircaMensual === null ? null : Math.max(Number(m.ircaMensual), ALTO_MINIMO_BARRA),
    mesData: m,
  }));

  // Rótulo del valor sobre la barra, solo para meses con riesgo (IRCA > 5).
  const rotuloValor = (props: any) => {
    const { x, y, width, index } = props;
    const fila = datos[index];
    if (!fila || fila.irca === null || fila.irca <= 5) return <g />;
    return (
      <text x={x + width / 2} y={y - 6} textAnchor="middle" fontSize={11} fontWeight={600} fill={c.tinta}>
        {fmtNum(fila.irca)}
      </text>
    );
  };

  return (
    <div>
      <div
        role="img"
        aria-label={`Gráfica de barras del IRCA mensual. ${meses
          .filter((m) => m.ircaMensual !== null)
          .map((m) => `${MESES[m.mes - 1]}: ${fmtNum(m.ircaMensual)}, ${etiquetaEstado(m.estado)}`)
          .join("; ")}`}
        className="h-64 w-full"
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={datos} margin={{ top: 18, right: 8, bottom: 0, left: -12 }} barCategoryGap="30%">
            <CartesianGrid vertical={false} stroke={c.grid} strokeWidth={1} />
            <XAxis dataKey="nombre" tickLine={false} axisLine={{ stroke: c.eje }} tick={{ fill: c.muted, fontSize: 11 }} />
            <YAxis
              domain={[0, 100]}
              ticks={[0, 20, 40, 60, 80, 100]}
              tickLine={false}
              axisLine={false}
              tick={{ fill: c.muted, fontSize: 11 }}
              width={44}
            />
            <ReferenceLine y={5} stroke={c.secundaria} strokeWidth={1} />
            <Tooltip content={<TooltipMes />} cursor={{ fill: c.grid, opacity: 0.5 }} />
            <Bar
              dataKey="barra"
              maxBarSize={24}
              radius={[4, 4, 0, 0]}
              isAnimationActive={false}
              label={rotuloValor}
              cursor="pointer"
              onClick={(d: any) => onSeleccionarMes(mesSeleccionado === d.mes ? null : d.mes)}
            >
              {datos.map((f) => (
                <Cell
                  key={f.mes}
                  fill={esNivel(f.mesData.estado) ? colorNivel(f.mesData.estado, dark) : c.muted}
                  fillOpacity={mesSeleccionado === null || mesSeleccionado === f.mes ? 1 : 0.35}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      <ul className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-700 dark:text-slate-300" aria-label="Leyenda: nivel de riesgo">
        {ORDEN_NIVELES.map((n) => (
          <li key={n} className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[2px]" style={{ backgroundColor: colorNivel(n, dark) }} aria-hidden />
            {NIVELES[n].etiqueta}
            <span className="text-slate-500 dark:text-slate-400">({NIVELES[n].rango})</span>
          </li>
        ))}
      </ul>
      <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
        La línea horizontal marca el límite de «sin riesgo» (IRCA 5). Un mes sin barra no tiene muestras. Haz clic en una barra para filtrar las tablas y los gráficos de abajo por ese mes.
      </p>
    </div>
  );
}
