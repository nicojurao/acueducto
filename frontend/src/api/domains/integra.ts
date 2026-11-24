import { request } from "../core.js";

// Sincronización de suscriptores con Integrasoft (ControlBlue): ver backend/src/lib/integra/.

export interface CambioCampo {
  campo: string;
  antes: string | null;
  despues: string | null;
}

export interface ProblemaIntegra {
  nuid: string;
  mensaje: string;
}

export interface DetalleSincronizacion {
  resumenPorCampo: Record<string, number>;
  cambios: { codigo: string; nombre: string; cambios: CambioCampo[] }[];
  cambiosOmitidos: number;
  nuevos: { codigo: string; nombre: string }[];
  soloEnFluvi: { codigo: string; nombre: string }[];
  problemas: ProblemaIntegra[];
}

export type EstadoCorrida = "ok" | "error" | "abortada";

export interface ResumenSincronizacion {
  id: number | null;
  origen: "automatica" | "manual";
  simulacion: boolean;
  estado: EstadoCorrida;
  inicio: string;
  fin: string;
  leidos: number;
  creados: number;
  actualizados: number;
  sinCambios: number;
  soloEnFluvi: number;
  problemas: number;
  mensaje: string | null;
  detalle: DetalleSincronizacion | null;
}

export interface EstadoIntegra {
  configurada: boolean;
  intervaloMinutos: number; // 0 = la sincronización automática está desactivada
  enCurso: boolean;
  proximaEjecucion: string | null;
  ultimaRevision: {
    fin: string;
    estado: EstadoCorrida;
    origen: "automatica" | "manual";
    leidos: number;
    pendientes: number; // cambios que NO se aplicaron (corrida abortada)
    problemas: number;
    mensaje: string | null;
  } | null;
  ultimaConCambios: { id: number; inicio: string; origen: "automatica" | "manual"; creados: number; actualizados: number } | null;
}

export interface CorridaIntegra {
  id: number;
  inicio: string;
  fin: string | null;
  origen: "automatica" | "manual";
  simulacion: boolean;
  estado: EstadoCorrida;
  leidos: number;
  creados: number;
  actualizados: number;
  sinCambios: number;
  soloEnFluvi: number;
  problemas: number;
  mensaje: string | null;
  usuarioNombre: string | null;
}

export const integraApi = {
  estado: () => request<EstadoIntegra>("/api/integra/estado"),
  // simular=true: solo informa qué cambiaría, sin tocar nada.
  sincronizar: (simular: boolean) =>
    request<ResumenSincronizacion>("/api/integra/sincronizar", { method: "POST", body: JSON.stringify({ simular }) }),
  corridas: (page: number, limit: number) =>
    request<{ data: CorridaIntegra[]; total: number; page: number; limit: number }>(`/api/integra/corridas?page=${page}&limit=${limit}`),
  corrida: (id: number) =>
    request<CorridaIntegra & { detalle: DetalleSincronizacion | null }>(`/api/integra/corridas/${id}`),
};
