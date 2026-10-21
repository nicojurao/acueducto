// Histórico 2025 de muestras de agua, ya verificado contra los archivos que se reportaron al SUI.
// Es la carga inicial del módulo (scripts/cargar-calidad-agua-2025.ts) y, además, el conjunto de
// datos con el que las pruebas comprueban que el generador del CSV reproduce lo reportado.
//
// Valores como texto a propósito: "1.0" y "0.45" no deben pasar por un float. En todas las filas la
// fecha de entrega al laboratorio es igual a la fecha de toma. Febrero y marzo no tienen datos.
// coliformes/eColi: 0 = el laboratorio reportó "<1"; undefined = no hubo análisis microbiológico.
export type FilaHistorica = {
  fecha: string; // AAAA-MM-DD
  hora: string; // HH:MM (24 h)
  codigo: string;
  nspm: number;
  turbiedad?: string;
  ph: string;
  cloro: string;
  coliformes?: number;
  eColi?: number;
  irca: string;
};

// El IRCA de julio es 85.7142 (cloro fuera de rango: 15 de 17.5 puntos de las 3 características
// básicas analizadas); el CSV lo reporta redondeado a 2 decimales.
const IRCA_JULIO = "85.7142";

export const HISTORICO_2025: FilaHistorica[] = [
  { fecha: "2025-01-22", hora: "08:40", codigo: "252215", nspm: 117385, ph: "7.25", cloro: "1.41", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2025-01-22", hora: "09:17", codigo: "252216", nspm: 117387, ph: "7.14", cloro: "1.12", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2025-01-22", hora: "09:39", codigo: "252217", nspm: 117389, ph: "7.19", cloro: "1.14", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2025-04-29", hora: "10:13", codigo: "51", nspm: 117385, ph: "7.01", cloro: "0.9", irca: "0" },
  { fecha: "2025-04-29", hora: "10:27", codigo: "50", nspm: 117389, ph: "6.93", cloro: "0.9", irca: "0" },
  { fecha: "2025-05-28", hora: "11:42", codigo: "268094", nspm: 117385, ph: "7.24", cloro: "0.8", irca: "0" },
  { fecha: "2025-05-28", hora: "11:56", codigo: "268087", nspm: 117389, ph: "7.03", cloro: "0.9", irca: "0" },
  { fecha: "2025-06-20", hora: "10:31", codigo: "275273", nspm: 117385, ph: "7.21", cloro: "0.74", irca: "0" },
  { fecha: "2025-06-20", hora: "10:49", codigo: "275276", nspm: 117389, ph: "7.09", cloro: "0.68", irca: "0" },
  { fecha: "2025-07-16", hora: "10:27", codigo: "275524", nspm: 117385, ph: "7.52", cloro: "2.07", irca: IRCA_JULIO },
  { fecha: "2025-07-16", hora: "10:46", codigo: "275529", nspm: 117389, ph: "7.57", cloro: "2.04", irca: IRCA_JULIO },
  { fecha: "2025-08-21", hora: "10:10", codigo: "281784", nspm: 117385, ph: "7.21", cloro: "1.63", irca: "0" },
  { fecha: "2025-08-21", hora: "10:25", codigo: "281778", nspm: 117389, ph: "7.25", cloro: "1.64", irca: "0" },
  { fecha: "2025-09-12", hora: "08:38", codigo: "287710", nspm: 117385, ph: "7.76", cloro: "1.42", irca: "0" },
  { fecha: "2025-09-12", hora: "08:50", codigo: "287718", nspm: 117389, ph: "7.68", cloro: "1.16", irca: "0" },
  { fecha: "2025-10-16", hora: "09:26", codigo: "290274", nspm: 117385, turbiedad: "1.0", ph: "7.27", cloro: "1.49", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2025-10-16", hora: "09:50", codigo: "290282", nspm: 117389, turbiedad: "0.9", ph: "7.12", cloro: "1.43", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2025-11-12", hora: "09:45", codigo: "206", nspm: 117385, turbiedad: "0.5", ph: "6.93", cloro: "1.02", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2025-11-12", hora: "10:07", codigo: "207", nspm: 117389, turbiedad: "0.45", ph: "6.98", cloro: "1.1", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2025-12-16", hora: "14:40", codigo: "301548", nspm: 117385, turbiedad: "0.65", ph: "7.44", cloro: "1.14", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2025-12-16", hora: "15:00", codigo: "301549", nspm: 117389, turbiedad: "0.5", ph: "7.18", cloro: "1.07", coliformes: 0, eColi: 0, irca: "0" },
];
