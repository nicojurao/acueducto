import { CartesianGrid, Line, LineChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { SeriePunto } from "../../api/domains/calidadAgua";
import { MESES_CORTOS, colorSerie, fmtNum, nombreCortoPunto } from "../../lib/calidadAguaNiveles";
import { fmtFecha } from "../../lib/fecha";
import { useTheme } from "../../contexts/ThemeContext";
import { cromo } from "./IrcaMensualChart";

type PuntoCatalogo = { id: number; nspm: number; nombre: string };
type Banda = { min: number; max: number };

const DIA_MS = 86_400_000;
const tiempo = (fecha: string) => Date.parse(`${fecha}T00:00:00Z`);

// Un renglón por FECHA (las muestras de los distintos puntos del mismo día comparten X): así el cursor
// vertical se acomoda a un día y el tooltip lista a todos los puntos de ese día.
function armarFilas(series: SeriePunto[]) {
  const porFecha = new Map<string, Record<string, number | string>>();
  for (const s of series) {
    for (const d of s.datos) {
      const fila = porFecha.get(d.fecha) ?? { t: tiempo(d.fecha), fecha: d.fecha };
      fila[`s${s.puntoId}`] = d.valor;
      porFecha.set(d.fecha, fila);
    }
  }
  return [...porFecha.values()].sort((a, b) => (a.t as number) - (b.t as number));
}

// Marcas del eje X: el día 1 de cada mes dentro del rango, espaciadas para no apretarse.
function marcasMeses(desde: number, hasta: number): number[] {
  const marcas: number[] = [];
  const d = new Date(desde);
  const cursor = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
  while (cursor.getTime() <= hasta) {
    marcas.push(cursor.getTime());
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  const salto = marcas.length > 12 ? Math.ceil(marcas.length / 12) : 1;
  return marcas.filter((_, i) => i % salto === 0);
}

// Eje Y con marcas "redondas": el paso más chico (0,1 / 0,2 / 0,5 / 1 / 2 ...) que deje 6 intervalos o
// menos, y un dominio que empieza y termina en múltiplos de ese paso (no 6,2 / 7,8 / 9,3).
function escalaLimpia(min: number, max: number) {
  const paso = [0.1, 0.2, 0.5, 1, 2, 5, 10].find((p) => (max - min) / p <= 6) ?? 10;
  const desde = Math.floor(min / paso) * paso;
  const hasta = Math.ceil(max / paso) * paso;
  const ticks: number[] = [];
  for (let v = desde; v <= hasta + paso / 1e6; v += paso) ticks.push(Math.round(v * 1e6) / 1e6);
  return { dominio: [desde, hasta] as [number, number], ticks };
}

const etiquetaMes = (t: number) => {
  const d = new Date(t);
  return `${MESES_CORTOS[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}`;
};

// Evolución de un parámetro (pH, cloro) por punto de muestreo, con la banda de valores aceptables de la
// Res. 2115. Una sola escala en el eje Y. Colores por punto (ver colorSerie), líneas de 2 px y marcadores
// de 8 px con anillo del color de la superficie; el valor exacto va en el tooltip y en la tabla gemela.
export default function SerieParametroChart({
  series,
  puntos,
  banda,
  unidad,
  nombreParametro,
}: {
  series: SeriePunto[];
  puntos: PuntoCatalogo[];
  banda: Banda;
  unidad: string;
  nombreParametro: string;
}) {
  const { dark } = useTheme();
  const c = cromo(dark);
  const filas = armarFilas(series);
  const indiceDe = (puntoId: number) => Math.max(0, puntos.findIndex((p) => p.id === puntoId));

  const valores = series.flatMap((s) => s.datos.map((d) => d.valor));
  const minX = Math.min(...filas.map((f) => f.t as number));
  const maxX = Math.max(...filas.map((f) => f.t as number));
  const margenX = Math.max(10 * DIA_MS, (maxX - minX) * 0.04);
  const dominioX: [number, number] = [minX - margenX, maxX + margenX];
  const { dominio: dominioY, ticks: ticksY } = escalaLimpia(Math.min(banda.min, ...valores), Math.max(banda.max, ...valores));

  const unidadTxt = unidad ? ` ${unidad}` : "";

  function Tip({ active, payload }: { active?: boolean; payload?: any[] }) {
    if (!active || !payload?.length) return null;
    const fila = payload[0].payload as Record<string, number | string>;
    const lineas = series
      .filter((s) => typeof fila[`s${s.puntoId}`] === "number")
      .map((s) => ({ s, valor: fila[`s${s.puntoId}`] as number }));
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-3 text-xs shadow-lg dark:border-slate-700 dark:bg-slate-900">
        <div className="mb-1.5 font-medium text-slate-600 dark:text-slate-300">{fmtFecha(String(fila.fecha))}</div>
        {lineas.map(({ s, valor }) => (
          <div key={s.puntoId} className="flex items-center gap-2 py-0.5">
            <span className="inline-block h-0.5 w-3.5 shrink-0 rounded" style={{ backgroundColor: colorSerie(indiceDe(s.puntoId), dark) }} aria-hidden />
            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {fmtNum(valor)}
              {unidadTxt}
            </span>
            <span className="text-slate-600 dark:text-slate-400">{nombreCortoPunto(s.nombre)}</span>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div>
      <div role="img" aria-label={`Gráfica de líneas de ${nombreParametro} por punto de muestreo, con el rango aceptable de ${fmtNum(banda.min)} a ${fmtNum(banda.max)}${unidadTxt}`} className="h-60 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={filas} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
            <CartesianGrid vertical={false} stroke={c.grid} strokeWidth={1} />
            <XAxis
              dataKey="t"
              type="number"
              scale="time"
              domain={dominioX}
              ticks={marcasMeses(dominioX[0], dominioX[1])}
              tickFormatter={etiquetaMes}
              tickLine={false}
              axisLine={{ stroke: c.eje }}
              tick={{ fill: c.muted, fontSize: 11 }}
            />
            <YAxis domain={dominioY} ticks={ticksY} tickLine={false} axisLine={false} tick={{ fill: c.muted, fontSize: 11 }} width={44} tickFormatter={(v) => fmtNum(v, 1)} />
            <ReferenceArea
              y1={banda.min}
              y2={banda.max}
              fill={c.muted}
              fillOpacity={0.12}
              ifOverflow="extendDomain"
              label={{ value: `Rango aceptable ${fmtNum(banda.min)} – ${fmtNum(banda.max)}${unidadTxt}`, position: "insideTopLeft", fill: c.secundaria, fontSize: 10 }}
            />
            <Tooltip content={<Tip />} cursor={{ stroke: c.secundaria, strokeWidth: 1 }} />
            {series.map((s) => {
              const color = colorSerie(indiceDe(s.puntoId), dark);
              return (
                <Line
                  key={s.puntoId}
                  type="linear"
                  dataKey={`s${s.puntoId}`}
                  stroke={color}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  connectNulls
                  isAnimationActive={false}
                  dot={{ r: 4, fill: color, stroke: c.superficie, strokeWidth: 2 }}
                  activeDot={{ r: 5, fill: color, stroke: c.superficie, strokeWidth: 2 }}
                />
              );
            })}
          </LineChart>
        </ResponsiveContainer>
      </div>

      {series.length > 1 && (
        <ul className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-700 dark:text-slate-300" aria-label="Leyenda: puntos de muestreo">
          {series.map((s) => (
            <li key={s.puntoId} className="inline-flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-4 rounded" style={{ backgroundColor: colorSerie(indiceDe(s.puntoId), dark) }} aria-hidden />
              {nombreCortoPunto(s.nombre)}
              <span className="text-slate-500 dark:text-slate-400">({s.nspm})</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Gemela en tabla de la gráfica: fecha, hora, punto y valor de cada muestra.
export function TablaSerie({ series, unidad }: { series: SeriePunto[]; unidad: string }) {
  const filas = series
    .flatMap((s) => s.datos.map((d) => ({ ...d, nspm: s.nspm, nombre: s.nombre })))
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || (b.hora ?? "").localeCompare(a.hora ?? ""));
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b border-slate-200 text-left text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
          <th className="py-1.5 pr-3 font-medium">Fecha</th>
          <th className="py-1.5 pr-3 font-medium">Hora</th>
          <th className="py-1.5 pr-3 font-medium">Punto</th>
          <th className="py-1.5 text-right font-medium">Valor{unidad ? ` (${unidad})` : ""}</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
        {filas.map((f) => (
          <tr key={`${f.muestraId}`}>
            <td className="whitespace-nowrap py-1.5 pr-3">{fmtFecha(f.fecha, { day: "2-digit", month: "2-digit", year: "numeric" })}</td>
            <td className="py-1.5 pr-3">{f.hora ?? "—"}</td>
            <td className="py-1.5 pr-3">
              {nombreCortoPunto(f.nombre)} <span className="text-slate-500 dark:text-slate-400">({f.nspm})</span>
            </td>
            <td className="py-1.5 text-right font-medium">{fmtNum(f.valor)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
