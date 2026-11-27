import { request, requestMultipart, descargarArchivo } from "../core.js";

export type EstadoPqr = "radicada" | "en_proceso" | "resuelta" | "cerrada";
export type GrupoCausal = "F" | "P";

export interface PqrMensaje {
  autor: "staff" | "ciudadano";
  autorNombre: string | null;
  texto: string;
  archivos: string[];
  esRespuestaFinal: boolean;
  createdAt: string;
}

// Un predio (suscriptor) al que se puede saltar desde una PQR.
export interface PredioPqr {
  id: number;
  codigo: string;
  direccion: string | null;
  barrioCat: { nombre: string } | null;
}

export interface PqrResumen {
  id: number;
  numeroRadicado: string | null;
  nombre: string;
  documento: string | null;
  email: string;
  telefono: string;
  descripcion: string;
  fotos: string[];
  estado: EstadoPqr;
  respuesta: string | null;
  respondidaEn: string | null;
  mensajes: PqrMensaje[];
  tipoTramite: number | null;
  causal: GrupoCausal | null;
  detalleCausal: number | null;
  tipoRespuesta: number | null;
  tipoNotificacion: number | null;
  fechaTrasladoSspd: string | null;
  createdAt: string;
  updatedAt: string;
  tercero: {
    id: number;
    tipoDocumento: string;
    numeroDocumento: string | null;
    nombre: string;
    email: string | null;
    telefono: string | null;
    // predios del tercero (para saltar a su ficha si la PQR no quedó ligada a uno)
    suscriptores?: PredioPqr[];
  } | null;
  suscriptor: { id: number; codigo: string; nombre: string; direccion: string | null; barrioCat: { nombre: string } | null } | null;
  // correos al ciudadano con problemas: no han salido (pendientes de reintento o fallidos) o salieron
  // pero Brevo avisó que no llegaron (rebote)
  _count?: { correos: number };
}

// Bandeja de salida de correos de una PQR (backend lib/colaCorreos.ts).
export type EstadoCorreo = "pendiente" | "enviado" | "fallido";
export type TipoCorreoPqr = "pqr_radicada" | "pqr_respondida" | "pqr_mensaje" | "pqr_mensaje_ciudadano";
// Qué pasó después de que el servidor de correo lo aceptó, según los avisos de Brevo (backend
// lib/eventosCorreo.ts). null = sin noticias (o el seguimiento no está activado).
export type EntregaCorreo = "aplazado" | "rebote_temporal" | "entregado" | "rebotado" | "invalido" | "bloqueado" | "error";
export interface EventoCorreoPqr {
  evento: string;
  destinatario: string;
  fecha: string;
  detalle: string | null;
  vigente: boolean;
}
export interface CorreoPqr {
  id: number;
  tipo: TipoCorreoPqr;
  destinatario: string;
  asunto: string;
  estado: EstadoCorreo;
  intentos: number;
  ultimoError: string | null;
  proximoIntento: string;
  enviadoEn: string | null;
  createdAt: string;
  copiaOculta: string | null;
  entrega: EntregaCorreo | null;
  entregaDetalle: string | null;
  entregaEn: string | null;
  abiertoEn: string | null;
  eventos: EventoCorreoPqr[];
}

export interface DetalleCausalSui {
  id: number;
  codigo: number;
  grupo: GrupoCausal;
  detalle: string;
  activo: boolean;
}

export interface CatalogoSui {
  detalles: DetalleCausalSui[];
  tiposTramite: Record<number, string>;
  tiposRespuesta: Record<number, string>;
  tiposNotificacion: Record<number, string>;
}

export interface ResumenSui {
  total: number;
  listas: number;
  incompletas: { id: number; numeroRadicado: string | null }[];
}

export interface PqrConfiguracionData {
  id: number;
  encabezadoRadicacion: string;
  encabezadoRespuesta: string;
  encabezadoCierre: string;
  updatedAt: string;
}

export interface PqrTrazabilidadItem {
  id: number;
  pqrId: number;
  autorNombre: string | null;
  texto: string;
  esRespuestaFinal: boolean;
  createdAt: string;
  pqr: { numeroRadicado: string | null; nombre: string };
}

export const pqrsApi = {
  listPaginado: (
    page: number,
    limit: number,
    filtros?: { estado?: EstadoPqr | ""; q?: string; fechaDesde?: string; fechaHasta?: string },
    // Columna y dirección (backend lib/ordenPqrs.ts). Sin esto: por estado, la más reciente primero.
    orden?: { campo: string; dir: "asc" | "desc" }
  ) => {
    const qs = new URLSearchParams({ page: String(page), limit: String(limit) });
    if (filtros?.estado) qs.set("estado", filtros.estado);
    if (filtros?.q) qs.set("q", filtros.q);
    if (filtros?.fechaDesde) qs.set("fechaDesde", filtros.fechaDesde);
    if (filtros?.fechaHasta) qs.set("fechaHasta", filtros.fechaHasta);
    if (orden) {
      qs.set("orden", orden.campo);
      qs.set("dir", orden.dir);
    }
    return request<{ data: PqrResumen[]; total: number; page: number; limit: number }>(`/api/pqrs?${qs}`);
  },
  resumen: () => request<Record<EstadoPqr, number>>("/api/pqrs/resumen"),
  get: (id: number) => request<PqrResumen>(`/api/pqrs/${id}`),
  descargarConstancia: (id: number) => descargarArchivo(`/api/pqrs/${id}/constancia.pdf`, `constancia-pqr-${id}.pdf`, true),
  cambiarEstado: (id: number, estado: EstadoPqr) =>
    request<PqrResumen>(`/api/pqrs/${id}/estado`, { method: "PUT", body: JSON.stringify({ estado }) }),
  correos: (id: number) => request<CorreoPqr[]>(`/api/pqrs/${id}/correos`),
  reenviarCorreo: (id: number, correoId: number) =>
    request<{ resultado: string; correo: CorreoPqr | null }>(`/api/pqrs/${id}/correos/${correoId}/reenviar`, { method: "POST" }),
  reenviarConstancia: (id: number) => request<{ ok: boolean }>(`/api/pqrs/${id}/correos/radicacion`, { method: "POST" }),
  // Corregir correo/celular del ciudadano (p. ej. tras un rebote). El backend revisa que el dominio exista.
  corregirContacto: (id: number, data: { email: string; telefono: string }) =>
    request<PqrResumen>(`/api/pqrs/${id}/contacto`, { method: "PUT", body: JSON.stringify(data) }),
  // Eliminación permanente (permiso pqrs_eliminar). «confirmacion» debe ser el radicado (o «#<id>»): el
  // backend lo vuelve a comprobar.
  eliminar: (id: number, confirmacion: string) =>
    request<{ ok: boolean; radicado: string; archivosBorrados: number }>(`/api/pqrs/${id}`, {
      method: "DELETE",
      body: JSON.stringify({ confirmacion }),
    }),
  clasificar: (id: number, data: { tipoTramite?: number | null; causal?: GrupoCausal | null; detalleCausal?: number | null; fechaTrasladoSspd?: string | null }) =>
    request<PqrResumen>(`/api/pqrs/${id}/clasificacion`, { method: "PUT", body: JSON.stringify(data) }),
  enviarMensaje: (
    id: number,
    data: { texto: string; esRespuestaFinal: boolean; tipoRespuesta?: number; tipoNotificacion?: number; archivos: File[] }
  ) => {
    const fd = new FormData();
    fd.append("texto", data.texto);
    fd.append("esRespuestaFinal", String(data.esRespuestaFinal));
    if (data.tipoRespuesta) fd.append("tipoRespuesta", String(data.tipoRespuesta));
    if (data.tipoNotificacion) fd.append("tipoNotificacion", String(data.tipoNotificacion));
    for (const archivo of data.archivos) fd.append("archivos", archivo);
    return requestMultipart<PqrResumen>(`/api/pqrs/${id}/mensajes`, fd, "POST");
  },
  causalesSui: () => request<CatalogoSui>("/api/pqrs/sui/causales"),
  resumenSui: (anio: number, mes: number) => request<ResumenSui>(`/api/pqrs/sui/resumen?anio=${anio}&mes=${mes}`),
  descargarReporteSui: (anio: number, mes: number) =>
    descargarArchivo(`/api/pqrs/sui/reporte.csv?anio=${anio}&mes=${mes}`, `sui_pqr_${anio}${String(mes).padStart(2, "0")}.csv`),

  crearCausal: (data: { codigo: number; grupo: GrupoCausal; detalle: string }) =>
    request<DetalleCausalSui>("/api/pqrs/causales", { method: "POST", body: JSON.stringify(data) }),
  editarCausal: (id: number, data: { grupo?: GrupoCausal; detalle?: string; activo?: boolean }) =>
    request<DetalleCausalSui>(`/api/pqrs/causales/${id}`, { method: "PUT", body: JSON.stringify(data) }),
  eliminarCausal: (id: number) => request<void>(`/api/pqrs/causales/${id}`, { method: "DELETE" }),

  configuracion: () => request<PqrConfiguracionData>("/api/pqrs/configuracion"),
  actualizarConfiguracion: (data: { encabezadoRadicacion: string; encabezadoRespuesta: string; encabezadoCierre: string }) =>
    request<PqrConfiguracionData>("/api/pqrs/configuracion", { method: "PUT", body: JSON.stringify(data) }),

  trazabilidad: (page: number, limit: number, filtros?: { fechaDesde?: string; fechaHasta?: string; funcionario?: string }) => {
    const qs = new URLSearchParams({ page: String(page), limit: String(limit) });
    if (filtros?.fechaDesde) qs.set("fechaDesde", filtros.fechaDesde);
    if (filtros?.fechaHasta) qs.set("fechaHasta", filtros.fechaHasta);
    if (filtros?.funcionario) qs.set("funcionario", filtros.funcionario);
    return request<{ data: PqrTrazabilidadItem[]; total: number; page: number; limit: number; funcionarios: string[] }>(
      `/api/pqrs/trazabilidad?${qs}`
    );
  },
  descargarTrazabilidadCsv: (filtros?: { fechaDesde?: string; fechaHasta?: string; funcionario?: string }) => {
    const qs = new URLSearchParams();
    if (filtros?.fechaDesde) qs.set("fechaDesde", filtros.fechaDesde);
    if (filtros?.fechaHasta) qs.set("fechaHasta", filtros.fechaHasta);
    if (filtros?.funcionario) qs.set("funcionario", filtros.funcionario);
    return descargarArchivo(`/api/pqrs/trazabilidad/reporte.csv?${qs}`, "trazabilidad_pqr.csv");
  },
};
