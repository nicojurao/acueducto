// Auditoría de las muestras de agua: usa HistorialCambio con la entidad "muestra_agua" (la misma
// pantalla de Historial de cambios que ya muestra medidores, suscriptores, usuarios e inventario).
import { prisma } from "../prisma.js";
import { registrarCambios } from "../historial.js";

export const ORIGEN_LABELS: Record<string, string> = {
  texto_pdf: "Texto del PDF",
  ocr: "OCR (reconocimiento óptico)",
  manual: "Digitada a mano",
  historico: "Carga inicial del histórico",
};

const ESTADO_LABELS: Record<string, string> = { borrador: "Borrador", confirmada: "Confirmada" };

type MuestraConPunto = {
  fechaToma: Date;
  horaToma: string | null;
  fechaRecepcion: Date | null;
  codigoMuestra: string;
  radicado: string | null;
  tomadaPor: string | null;
  codigoLaboratorio?: number | null;
  punto: { nspm: number };
  colorAparente: unknown;
  turbiedad: unknown;
  ph: unknown;
  cloroResidual: unknown;
  alcalinidad: unknown;
  conductividad: unknown;
  durezaTotal: unknown;
  hierroTotal: unknown;
  cloruros: unknown;
  coliformesTotales: unknown;
  eColi: unknown;
  irca: unknown;
  estado: string;
};

// "Snapshot" legible de una muestra para comparar antes/después (campo con nombre de persona → valor).
export function camposMuestraAgua(m: MuestraConPunto): Record<string, unknown> {
  return {
    "Fecha de toma": m.fechaToma,
    "Hora de toma": m.horaToma,
    "Fecha de entrega al laboratorio": m.fechaRecepcion,
    "Código de muestra": m.codigoMuestra,
    Radicado: m.radicado,
    "Punto de muestreo (NSPM)": m.punto.nspm,
    "Tomada por": m.tomadaPor,
    "Código del laboratorio": m.codigoLaboratorio ?? null,
    "Color aparente": m.colorAparente,
    "Turbiedad (NTU)": m.turbiedad,
    pH: m.ph,
    "Cloro residual libre (mg/L)": m.cloroResidual,
    "Alcalinidad total (mg/L)": m.alcalinidad,
    "Conductividad (µS/cm)": m.conductividad,
    "Dureza total": m.durezaTotal,
    "Hierro total": m.hierroTotal,
    Cloruros: m.cloruros,
    "Coliformes totales": m.coliformesTotales,
    "E. coli": m.eColi,
    "IRCA de la muestra": m.irca,
    Estado: ESTADO_LABELS[m.estado] ?? m.estado,
  };
}

// Al crear una muestra se deja UN renglón con cómo se obtuvo (texto del PDF, OCR, manual, histórico),
// en vez de 20 renglones "(vacío) → valor": lo que se quiere poder responder después es "¿de dónde salió
// este dato?". Los cambios posteriores sí se registran campo por campo.
export async function registrarOrigenMuestra(muestraId: number, origenDatos: string, usuarioId?: number): Promise<void> {
  await prisma.historialCambio.create({
    data: {
      entidad: "muestra_agua",
      entidadId: muestraId,
      campo: "Origen de los datos",
      valorAnterior: null,
      valorNuevo: ORIGEN_LABELS[origenDatos] ?? origenDatos,
      usuarioId: usuarioId ?? null,
    },
  });
}

export async function registrarEliminacionMuestra(muestraId: number, codigoMuestra: string, usuarioId?: number): Promise<void> {
  await prisma.historialCambio.create({
    data: {
      entidad: "muestra_agua",
      entidadId: muestraId,
      campo: "Muestra eliminada",
      valorAnterior: codigoMuestra,
      valorNuevo: null,
      usuarioId: usuarioId ?? null,
    },
  });
}

export async function registrarCambiosMuestra(
  muestraId: number,
  antes: MuestraConPunto,
  despues: MuestraConPunto,
  usuarioId?: number
): Promise<void> {
  await registrarCambios("muestra_agua", muestraId, camposMuestraAgua(antes), camposMuestraAgua(despues), usuarioId);
}

const ETIQUETAS_CORREGIDOS: Record<string, string> = {
  fechaToma: "Fecha de toma",
  horaToma: "Hora de toma",
  fechaRecepcion: "Fecha de entrega al laboratorio",
  codigoMuestra: "Código de muestra",
  radicado: "Radicado",
  tomadaPor: "Tomada por",
  turbiedad: "Turbiedad",
  ph: "pH",
  cloroResidual: "Cloro residual libre",
  alcalinidad: "Alcalinidad",
  conductividad: "Conductividad",
  coliformesTotales: "Coliformes totales",
  eColi: "E. coli",
  irca: "IRCA",
};

const NUMERICOS = new Set(["turbiedad", "ph", "cloroResidual", "alcalinidad", "conductividad", "coliformesTotales", "eColi", "irca"]);

const comoTexto = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  const s = String(v).trim();
  return s === "" ? null : s;
};

// Campos que la persona CAMBIÓ respecto de lo que se había extraído del PDF (o vació / llenó), para dejar
// constancia en la auditoría de qué tuvo que corregirse a mano en la revisión.
export function camposCorregidos(
  extraidos: Record<string, { valor: string | null }>,
  finales: Record<string, unknown>,
  puntoExtraido: number | null,
  puntoFinal: number
): string[] {
  const cambios: string[] = [];
  for (const campo of Object.keys(ETIQUETAS_CORREGIDOS)) {
    const antes = comoTexto(extraidos[campo]?.valor);
    const despues = comoTexto(finales[campo]);
    const igual = NUMERICOS.has(campo) && antes !== null && despues !== null ? Number(antes) === Number(despues) : antes === despues;
    if (!igual) cambios.push(ETIQUETAS_CORREGIDOS[campo]);
  }
  if (puntoExtraido !== puntoFinal) cambios.push("Punto de muestreo");
  return cambios;
}

export async function registrarCorreccionesRevision(muestraId: number, cambios: string[], usuarioId?: number): Promise<void> {
  if (cambios.length === 0) return;
  await prisma.historialCambio.create({
    data: {
      entidad: "muestra_agua",
      entidadId: muestraId,
      campo: "Corregido en la revisión",
      valorAnterior: null,
      valorNuevo: cambios.join(", "),
      usuarioId: usuarioId ?? null,
    },
  });
}
