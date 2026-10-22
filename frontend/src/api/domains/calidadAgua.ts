import { request, requestMultipart, descargarArchivo } from "../core.js";

export type NivelRiesgo = "sin_riesgo" | "bajo" | "medio" | "alto" | "inviable";
// "sin_muestras": un mes que ya pasó sin ninguna muestra (un hueco en el reporte, no "sin riesgo");
// "futuro": un mes que todavía no llega.
export type EstadoMes = NivelRiesgo | "sin_muestras" | "futuro";
export type ParametroNorma = "ph" | "cloroResidual" | "turbiedad" | "coliformesTotales" | "eColi";
export type OrigenDatos = "texto_pdf" | "ocr" | "manual" | "historico";

export interface PuntoMuestreo {
  id: number;
  nspm: number;
  nombre: string;
  codigoPuntoIns: number | null;
  // Los puntos cambian de un año a otro: cada uno tiene su vigencia (null = sin límite por ese lado).
  vigenteDesde: string | null;
  vigenteHasta: string | null;
  activo: boolean;
  _count?: { muestras: number };
}

export type PuntoInput = {
  nspm: number;
  nombre: string;
  codigoPuntoIns: number | null;
  vigenteDesde: string | null;
  vigenteHasta: string | null;
};

export interface ConfigCalidadAgua {
  codigoLaboratorio: number;
  tipoMuestra: number;
  clasificacionMuestra: number;
  tecnicaColiformes: number;
  tecnicaEcoli: number;
}

export interface NoConformidad {
  parametro: ParametroNorma;
  nombre: string;
  valor: string;
  limite: string;
}

export interface MuestraArchivo {
  id: number;
  tipo: "resultado" | "acta";
  formato: string | null;
  archivoUrl: string;
  nombreOriginal: string;
  metodoExtraccion: string | null;
  createdAt: string;
}

// ── Extracción de PDF y cargas pendientes de revisión ───────────────────────────────────────────

// "alta": salió de una etiqueta clara. "baja": hay que verificarlo (OCR o lectura dudosa).
export type Confianza = "alta" | "baja";
export interface CampoExtraido {
  valor: string | null;
  confianza: Confianza;
}
export type NombreCampoExtraido =
  | "fechaToma"
  | "horaToma"
  | "fechaRecepcion"
  | "codigoMuestra"
  | "radicado"
  | "tomadaPor"
  | "turbiedad"
  | "ph"
  | "cloroResidual"
  | "alcalinidad"
  | "conductividad"
  | "coliformesTotales"
  | "eColi"
  | "irca";

export interface ExtraccionPdf {
  formato: "A" | "B" | null;
  // "ninguno" = no se pudo leer: formulario manual con el PDF al lado
  metodo: "texto_pdf" | "ocr" | "ninguno";
  campos: Record<NombreCampoExtraido, CampoExtraido>;
  puntoId: number | null;
  puntoConfianza: Confianza | null;
  codigoPuntoIns: number | null;
  puntoTexto: string | null;
  advertencias: string[];
  paginas: number;
}

export interface CargaPdf {
  id: number;
  archivoUrl: string;
  nombreOriginal: string;
  formato: string | null;
  metodo: string;
  extraccion: ExtraccionPdf;
  codigoMuestra: string | null;
  radicado: string | null;
  createdAt: string;
  subidoPor?: { nombre: string } | null;
}

export type ResultadoCarga =
  | { nombre: string; estado: "lista"; cargaId: number; formato: string | null; metodo: string; faltantes: string[]; advertencias: string[] }
  | { nombre: string; estado: "duplicada"; mensaje: string; muestraId?: number; cargaId?: number }
  | { nombre: string; estado: "error"; mensaje: string };

// Los decimales llegan como texto ("7.25"): así no pasan por un float.
export interface MuestraAgua {
  id: number;
  fechaToma: string;
  horaToma: string | null;
  fechaRecepcion: string | null;
  codigoMuestra: string;
  radicado: string | null;
  formatoOrigen: "A" | "B" | null;
  puntoId: number;
  punto: { id: number; nspm: number; nombre: string };
  tomadaPor: string | null;
  // laboratorio que analizó la muestra; null = el de la configuración
  codigoLaboratorio: number | null;
  colorAparente: string | null;
  turbiedad: string | null;
  ph: string | null;
  cloroResidual: string | null;
  alcalinidad: string | null;
  conductividad: string | null;
  durezaTotal: string | null;
  hierroTotal: string | null;
  cloruros: string | null;
  coliformesTotales: string | null;
  eColi: string | null;
  irca: string | null;
  origenDatos: OrigenDatos;
  estado: "borrador" | "confirmada";
  nivelRiesgo: NivelRiesgo | null;
  noConformidades: NoConformidad[];
  // solo en el detalle (GET /muestras/:id)
  archivos?: MuestraArchivo[];
}

// Lo que se manda al crear/editar: todo texto (el servidor valida y normaliza la coma decimal).
export type MuestraAguaInput = {
  fechaToma: string;
  horaToma?: string | null;
  fechaRecepcion?: string | null;
  codigoMuestra: string;
  radicado?: string | null;
  puntoId: number;
  tomadaPor?: string | null;
  codigoLaboratorio?: number | null;
} & Partial<
  Record<
    | "colorAparente"
    | "turbiedad"
    | "ph"
    | "cloroResidual"
    | "alcalinidad"
    | "conductividad"
    | "durezaTotal"
    | "hierroTotal"
    | "cloruros"
    | "coliformesTotales"
    | "eColi"
    | "irca",
    string | null
  >
>;

export interface CausaMes {
  parametro: ParametroNorma;
  nombre: string;
  muestras: number;
}

export interface MesDashboard {
  mes: number;
  muestras: number;
  ircaMensual: string | null;
  estado: EstadoMes;
  causas: CausaMes[];
  causaNoIdentificada: boolean;
  csvGenerado: string | null;
  pendienteCsv: boolean;
}

export interface NoConformidadFila extends NoConformidad {
  muestraId: number;
  codigoMuestra: string;
  fechaToma: string;
  horaToma: string | null;
  puntoId: number;
  nspm: number;
  puntoNombre: string;
}

export interface SeriePunto {
  puntoId: number;
  nspm: number;
  nombre: string;
  datos: { fecha: string; hora: string | null; valor: number; muestraId: number }[];
}

export interface DashboardCalidadAgua {
  anio: number;
  mes: number | null;
  puntoId: number | null;
  aniosDisponibles: number[];
  ultimoAnioConDatos: number | null;
  // los puntos con muestras confirmadas en ESE año (cambian de un año a otro)
  puntos: { id: number; nspm: number; nombre: string; activo: boolean; vigenteDesde: string | null; vigenteHasta: string | null }[];
  limites: { ph: { min: number; max: number }; cloroResidual: { min: number; max: number } };
  tarjetas: {
    muestrasAnio: number;
    ircaPromedioAnual: string | null;
    estadoPromedioAnual: NivelRiesgo | null;
    mesesSinRiesgo: number;
    mesesEnRiesgo: number;
    mesesSinMuestras: number;
  };
  meses: MesDashboard[];
  mesesEnRiesgo: MesDashboard[];
  mesesSinMuestras: number[];
  mesesSinCsv: number[];
  borradoresPendientes: number;
  noConformidades: NoConformidadFila[];
  seriesPh: SeriePunto[];
  seriesCloro: SeriePunto[];
}

export interface ErrorExportacion {
  codigoMuestra: string;
  campo: string;
  mensaje: string;
}

export interface ValidacionSui {
  anio: number;
  mes: number;
  nombreArchivo: string;
  muestras: { id: number; codigoMuestra: string; fechaToma: string; horaToma: string | null; nspm: number }[];
  errores: ErrorExportacion[];
  advertencias: NoConformidadFila[];
  borradoresDelMes: number;
  listo: boolean;
  exportaciones: { id: number; filas: number; generadaEn: string; generadaPor: string | null }[];
}

export type FiltrosMuestras = {
  anio?: number;
  mes?: number;
  puntoId?: number;
  estado?: string;
  q?: string;
  page?: number;
  limit?: number;
};

const qs = (obj: Record<string, string | number | undefined | null>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(obj)) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
};

const base = "/api/calidad-agua";

export const calidadAguaApi = {
  // anio: solo los puntos de ese año (con muestras en él o con vigencia que lo toque).
  puntos: (anio?: number) => request<PuntoMuestreo[]>(`${base}/puntos${anio ? `?anio=${anio}` : ""}`),
  crearPunto: (data: PuntoInput) =>
    request<PuntoMuestreo>(`${base}/puntos`, { method: "POST", body: JSON.stringify(data) }),
  actualizarPunto: (id: number, data: Partial<PuntoInput & { activo: boolean }>) =>
    request<PuntoMuestreo>(`${base}/puntos/${id}`, { method: "PUT", body: JSON.stringify(data) }),
  eliminarPunto: (id: number) => request<void>(`${base}/puntos/${id}`, { method: "DELETE" }),

  config: () => request<ConfigCalidadAgua>(`${base}/config`),
  guardarConfig: (data: Partial<ConfigCalidadAgua>) =>
    request<ConfigCalidadAgua>(`${base}/config`, { method: "PUT", body: JSON.stringify(data) }),

  muestras: (filtros: FiltrosMuestras = {}) =>
    request<{ data: MuestraAgua[]; total: number; page: number; limit: number }>(`${base}/muestras${qs(filtros)}`),
  muestra: (id: number) => request<MuestraAgua>(`${base}/muestras/${id}`),
  crearMuestra: (data: MuestraAguaInput) =>
    request<MuestraAgua>(`${base}/muestras`, { method: "POST", body: JSON.stringify(data) }),
  actualizarMuestra: (id: number, data: Partial<MuestraAguaInput>) =>
    request<MuestraAgua>(`${base}/muestras/${id}`, { method: "PUT", body: JSON.stringify(data) }),
  eliminarMuestra: (id: number) => request<void>(`${base}/muestras/${id}`, { method: "DELETE" }),

  // Un PDF por petición: cada archivo se procesa por separado (el escaneado puede tardar unos segundos por el OCR),
  // así se muestra el avance y un fallo no afecta a los demás.
  subirPdf: (archivo: File) => {
    const fd = new FormData();
    fd.append("archivos", archivo);
    return requestMultipart<{ resultados: ResultadoCarga[] }>(`${base}/cargas`, fd, "POST", 300_000);
  },
  cargas: () => request<CargaPdf[]>(`${base}/cargas`),
  confirmarCarga: (id: number, data: MuestraAguaInput) =>
    request<MuestraAgua>(`${base}/cargas/${id}/confirmar`, { method: "POST", body: JSON.stringify(data) }),
  descartarCarga: (id: number) => request<void>(`${base}/cargas/${id}`, { method: "DELETE" }),
  adjuntarArchivo: (muestraId: number, archivo: File, tipo: "acta" | "resultado") => {
    const fd = new FormData();
    fd.append("tipo", tipo);
    fd.append("archivo", archivo);
    return requestMultipart<MuestraArchivo>(`${base}/muestras/${muestraId}/archivos`, fd);
  },
  quitarArchivo: (muestraId: number, archivoId: number) =>
    request<void>(`${base}/muestras/${muestraId}/archivos/${archivoId}`, { method: "DELETE" }),

  dashboard: (f: { anio?: number; mes?: number; puntoId?: number }) =>
    request<DashboardCalidadAgua>(`${base}/dashboard${qs(f)}`),

  suiValidacion: (anio: number, mes: number) => request<ValidacionSui>(`${base}/sui/${anio}/${mes}/validacion`),
  // POST: genera y descarga el CSV, y deja constancia de quién lo generó.
  suiGenerar: (anio: number, mes: number, nombreArchivo: string) =>
    descargarArchivo(`${base}/sui/${anio}/${mes}/generar`, nombreArchivo, false, undefined, { method: "POST" }),

  descargarInforme: (formato: "pdf" | "excel", f: { anio: number; mes?: number; puntoId?: number }) =>
    descargarArchivo(
      f.mes
        ? `${base}/informe/mensual${qs({ anio: f.anio, mes: f.mes, puntoId: f.puntoId, formato })}`
        : `${base}/informe/anual${qs({ anio: f.anio, puntoId: f.puntoId, formato })}`,
      `calidad-agua-${f.anio}${f.mes ? `-${String(f.mes).padStart(2, "0")}` : ""}.${formato === "pdf" ? "pdf" : "xlsx"}`
    ),
};
