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
