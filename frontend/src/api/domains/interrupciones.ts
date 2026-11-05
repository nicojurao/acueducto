import { request, descargarArchivo } from "../core.js";

// Suspensiones (cortes de agua) del servicio de acueducto que se reportan al SUI. No es la suspensión
// de un suscriptor por mora (ver domains/suspensiones.ts).

export interface BarrioConConteo {
  id: number;
  nombre: string;
  suscriptores: number;
}

export interface InterrupcionServicio {
  id: number;
  fecha: string; // AAAA-MM-DD
  tipo: number;
  afectados: number;
  horas: number;
  observaciones: string | null;
  importada: boolean;
  barrios: BarrioConConteo[];
  creadoPor: string | null;
  createdAt: string;
}

export interface ResumenMes {
  mes: number; // 1 a 12
  suspensiones: number;
  horas: number;
}

export interface ResumenAnual {
  anio: number;
  meses: ResumenMes[];
  total: { suspensiones: number; horas: number };
  // años que se pueden elegir, del más reciente al más antiguo
  anios: number[];
}

export interface DatosInterrupcion {
  fecha: string;
  tipo: number;
  horas: string;
  afectados: number;
  barrioIds: number[];
  observaciones?: string;
}

export interface FiltrosInterrupciones {
  desde?: string;
  hasta?: string;
  tipo?: number;
}

function query(filtros: FiltrosInterrupciones, extra: Record<string, string> = {}): string {
  const qs = new URLSearchParams(extra);
  if (filtros.desde) qs.set("desde", filtros.desde);
  if (filtros.hasta) qs.set("hasta", filtros.hasta);
  if (filtros.tipo) qs.set("tipo", String(filtros.tipo));
  const s = qs.toString();
  return s ? `?${s}` : "";
}

export const interrupcionesApi = {
  barrios: () => request<{ barrios: BarrioConConteo[]; sinBarrio: number; total: number }>("/api/interrupciones/barrios"),
  resumenAnual: (anio: number) => request<ResumenAnual>(`/api/interrupciones/resumen?anio=${anio}`),
  listar: (filtros: FiltrosInterrupciones, page: number, limit: number) =>
    request<{ data: InterrupcionServicio[]; total: number; page: number; limit: number; resumen: { eventos: number; horas: number } }>(
      `/api/interrupciones${query(filtros, { page: String(page), limit: String(limit) })}`
    ),
  crear: (datos: DatosInterrupcion) => request<InterrupcionServicio>("/api/interrupciones", { method: "POST", body: JSON.stringify(datos) }),
  actualizar: (id: number, datos: DatosInterrupcion) =>
    request<InterrupcionServicio>(`/api/interrupciones/${id}`, { method: "PUT", body: JSON.stringify(datos) }),
  borrar: (id: number) => request<void>(`/api/interrupciones/${id}`, { method: "DELETE" }),
  // Sin fechas baja todo el histórico; con ellas, solo ese rango. El nombre lo pone el servidor.
  exportarCsv: (filtros: Pick<FiltrosInterrupciones, "desde" | "hasta">) =>
    descargarArchivo(`/api/interrupciones/exportar${query(filtros)}`, "suspensiones.csv"),
};
