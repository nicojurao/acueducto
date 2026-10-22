// Histórico de muestras de agua 2022-2025, tomado de los archivos mensuales que se reportaron al SUI
// (106 muestras). Es la carga inicial del módulo (scripts/cargar-calidad-agua-historico.ts) y, además, el
// conjunto de datos con el que las pruebas comprueban que el generador del CSV reproduce lo reportado.
//
// Valores como texto a propósito: "1.0" y "0.45" no deben pasar por un float. En todas las filas la fecha
// de entrega al laboratorio es igual a la fecha de toma. coliformes/eColi: 0 = el laboratorio reportó
// "<1"; omitido = no hubo análisis microbiológico. lab: código del laboratorio; omitido = 31.
//
// Los puntos de muestreo CAMBIAN de un año a otro (NSPM, código del INS y cuántos son): por eso cada punto
// trae su vigencia y cada muestra apunta al punto que tenía ese año.
//
// Correcciones respecto a los archivos originales (que el SUI aceptó tal cual):
//   · enero 2023: el IRCA venía como «020.98» (un cero de más) → 20.98.
//   · marzo 2023: fechas y horas sin cero a la izquierda («8-03-2023», «9:15») → se normalizan.
//   · la carpeta de octubre 2024 solo trae el archivo de septiembre repetido: no hay muestras de octubre a diciembre de 2024.
//   · octubre 2025 (2 muestras) y diciembre 2025 (punto 117389): el CSV reportado dejó la turbiedad vacía, pero el informe
//     del laboratorio sí la trae (1, 0.9 y 0.5) → se usa la del informe.
//   · febrero y marzo de 2025 no tienen muestras.
export type FilaHistorica = {
  fecha: string; // AAAA-MM-DD
  hora: string; // HH:MM (24 h)
  codigo: string;
  nspm: number;
  lab?: number;
  turbiedad?: string;
  ph: string;
  cloro: string;
  dureza?: string;
  coliformes?: number;
  eColi?: number;
  irca: string;
  // De qué informe del laboratorio salió (solo 2025, cuando se tiene el PDF): sirve para reconocer el PDF como
  // duplicado si se sube después. A = FT-LAB-015 de la Gobernación, B = informe IRCA del INS.
  formato?: "A" | "B";
  radicado?: string;
};

export const CODIGO_LABORATORIO_HISTORICO = 31;

export type PuntoHistorico = {
  nspm: number;
  nombre: string;
  codigoPuntoIns: number | null;
  vigenteDesde: string; // AAAA-MM-DD
  vigenteHasta: string | null; // null = sigue vigente
};

// Los nombres de 2022-2023 salen del «Registro de puntos de muestreo» (códigos 3100-3500 del INS). El punto
// 3600 de 2024 no aparece en ningún archivo entregado: su nombre está por confirmar.
export const PUNTOS_HISTORICOS: PuntoHistorico[] = [
  { nspm: 89549, nombre: "Barrio La Esmeralda", codigoPuntoIns: 3100, vigenteDesde: "2022-01-01", vigenteHasta: "2023-12-31" },
  { nspm: 89553, nombre: "Barrio La Esmeralda (segundo punto)", codigoPuntoIns: 3200, vigenteDesde: "2022-01-01", vigenteHasta: "2023-12-31" },
  { nspm: 89552, nombre: "Barrio Luis Carlos Galán", codigoPuntoIns: 3300, vigenteDesde: "2022-01-01", vigenteHasta: "2023-12-31" },
  { nspm: 89550, nombre: "Barrio Los Prados", codigoPuntoIns: 3400, vigenteDesde: "2022-01-01", vigenteHasta: "2023-12-31" },
  { nspm: 89551, nombre: "Barrio San Francisco", codigoPuntoIns: 3500, vigenteDesde: "2022-01-01", vigenteHasta: "2023-12-31" },
  { nspm: 98245, nombre: "Barrio La Esmeralda", codigoPuntoIns: 3100, vigenteDesde: "2024-01-01", vigenteHasta: "2024-12-31" },
  { nspm: 98249, nombre: "Barrio San Francisco", codigoPuntoIns: 3500, vigenteDesde: "2024-01-01", vigenteHasta: "2024-12-31" },
  { nspm: 98250, nombre: "Punto INS 3600 (nombre por confirmar)", codigoPuntoIns: 3600, vigenteDesde: "2024-01-01", vigenteHasta: "2024-12-31" },
  {
    nspm: 117385,
    nombre: "Barrio La Esmeralda – Inicio red de distribución, antigua Cárcel Municipal, grifo externo",
    codigoPuntoIns: 3100,
    vigenteDesde: "2025-01-01",
    vigenteHasta: null,
  },
  {
    nspm: 117387,
    nombre: "Barrio Luis Carlos Galán – Instituto Tecnológico del Putumayo, grifo externo",
    codigoPuntoIns: null,
    vigenteDesde: "2025-01-01",
    vigenteHasta: null,
  },
  { nspm: 117389, nombre: "Avenida San Francisco – ICBF, grifo externo", codigoPuntoIns: 3500, vigenteDesde: "2025-01-01", vigenteHasta: null },
];

// El IRCA de julio de 2025 es 85.7142 (cloro fuera de rango: 15 de 17.5 puntos de las 3 características
// básicas analizadas); el CSV lo reporta redondeado a 2 decimales.
const IRCA_JULIO_2025 = "85.7142";

export const HISTORICO: FilaHistorica[] = [
  // 2022 (35 muestras)
  { fecha: "2022-01-20", hora: "09:13", codigo: "97725", nspm: 89549, lab: 186, turbiedad: "0.24", ph: "8.81", cloro: "1.49", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2022-01-20", hora: "09:32", codigo: "97726", nspm: 89550, lab: 186, turbiedad: "0.18", ph: "8.22", cloro: "1.44", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2022-01-20", hora: "09:51", codigo: "97727", nspm: 89551, lab: 186, turbiedad: "0.75", ph: "8.71", cloro: "1.44", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2022-02-24", hora: "08:40", codigo: "102358", nspm: 89549, lab: 186, turbiedad: "0.36", ph: "8.34", cloro: "0.95", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2022-02-24", hora: "09:00", codigo: "102359", nspm: 89550, lab: 186, turbiedad: "0.29", ph: "7.17", cloro: "1", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2022-02-24", hora: "09:20", codigo: "102360", nspm: 89551, lab: 186, turbiedad: "0.41", ph: "7.04", cloro: "0.72", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2022-03-14", hora: "10:20", codigo: "105702", nspm: 89549, lab: 186, turbiedad: "0.37", ph: "7.46", cloro: "0", coliformes: 2419.6, eColi: 27.5, irca: "76.92" },
  { fecha: "2022-03-14", hora: "10:40", codigo: "105700", nspm: 89550, lab: 186, turbiedad: "0.37", ph: "7.23", cloro: "0", coliformes: 2419.6, eColi: 30.9, irca: "76.92" },
  { fecha: "2022-03-14", hora: "11:00", codigo: "105704", nspm: 89551, lab: 186, turbiedad: "0.56", ph: "7.29", cloro: "0", coliformes: 2419, eColi: 57.3, irca: "76.92" },
  { fecha: "2022-04-04", hora: "09:00", codigo: "107617", nspm: 89549, lab: 186, turbiedad: "0.21", ph: "6.71", cloro: "0.08", coliformes: 0, eColi: 0, irca: "20.97" },
  { fecha: "2022-04-04", hora: "09:15", codigo: "107619", nspm: 89550, lab: 186, turbiedad: "0.58", ph: "7.34", cloro: "0", coliformes: 7.5, eColi: 0, irca: "41.95" },
  { fecha: "2022-04-04", hora: "09:30", codigo: "107622", nspm: 89551, lab: 186, turbiedad: "0.29", ph: "7.16", cloro: "0.07", coliformes: 5.2, eColi: 0, irca: "41.95" },
  { fecha: "2022-05-17", hora: "14:48", codigo: "112967", nspm: 89549, lab: 186, turbiedad: "0.9", ph: "6.79", cloro: "0.31", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2022-05-17", hora: "15:00", codigo: "112980", nspm: 89550, lab: 186, turbiedad: "1.03", ph: "7.09", cloro: "0.3", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2022-05-17", hora: "15:10", codigo: "112971", nspm: 89552, lab: 186, turbiedad: "1.12", ph: "7.03", cloro: "0.3", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2022-06-13", hora: "09:15", codigo: "118140", nspm: 89549, turbiedad: "1.99", ph: "7.4", cloro: "0.45", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2022-06-13", hora: "09:30", codigo: "118155", nspm: 89550, turbiedad: "1.98", ph: "7.44", cloro: "1.13", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2022-06-13", hora: "09:40", codigo: "118172", nspm: 89551, turbiedad: "1.97", ph: "7.51", cloro: "0.99", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2022-07-12", hora: "10:05", codigo: "123087", nspm: 89549, turbiedad: "2.22", ph: "7.32", cloro: "0.88", dureza: "20", coliformes: 0, eColi: 0, irca: "20.13" },
  { fecha: "2022-07-12", hora: "10:25", codigo: "123091", nspm: 89550, turbiedad: "2.29", ph: "7.66", cloro: "0.8", dureza: "22.4", coliformes: 0, eColi: 0, irca: "20.13" },
  { fecha: "2022-08-22", hora: "14:50", codigo: "129416", nspm: 89549, turbiedad: "0.31", ph: "7.87", cloro: "1.55", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2022-08-22", hora: "15:05", codigo: "129420", nspm: 89550, turbiedad: "0.35", ph: "7.58", cloro: "1.83", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2022-08-22", hora: "15:20", codigo: "129426", nspm: 89551, turbiedad: "0.66", ph: "7.21", cloro: "1.58", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2022-09-12", hora: "10:35", codigo: "131227", nspm: 89549, turbiedad: "0.77", ph: "6.98", cloro: "1.5", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2022-09-12", hora: "10:50", codigo: "131232", nspm: 89553, turbiedad: "0.91", ph: "7.19", cloro: "1.4", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2022-09-12", hora: "11:10", codigo: "131235", nspm: 89552, turbiedad: "0.81", ph: "7.2", cloro: "1.7", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2022-10-10", hora: "10:20", codigo: "137638", nspm: 89549, turbiedad: "1.03", ph: "7.22", cloro: "0.88", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2022-10-10", hora: "10:40", codigo: "137642", nspm: 89550, turbiedad: "0.82", ph: "7.21", cloro: "0.97", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2022-10-10", hora: "10:50", codigo: "137643", nspm: 89551, turbiedad: "0.57", ph: "7.46", cloro: "1", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2022-11-08", hora: "09:00", codigo: "140937", nspm: 89549, turbiedad: "0.64", ph: "7.21", cloro: "1.11", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2022-11-08", hora: "09:20", codigo: "140939", nspm: 89550, turbiedad: "0.69", ph: "7.16", cloro: "1", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2022-11-08", hora: "09:40", codigo: "140943", nspm: 89551, turbiedad: "0.84", ph: "7.09", cloro: "1.21", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2022-12-05", hora: "11:00", codigo: "146275", nspm: 89549, turbiedad: "2.31", ph: "7.61", cloro: "0.18", dureza: "20", coliformes: 2419.6, eColi: 0, irca: "60.4" },
  { fecha: "2022-12-05", hora: "11:20", codigo: "146283", nspm: 89551, turbiedad: "2.46", ph: "7.51", cloro: "0", dureza: "18", coliformes: 2419.6, eColi: 0, irca: "60.4" },
  { fecha: "2022-12-05", hora: "11:40", codigo: "146278", nspm: 89552, turbiedad: "2.43", ph: "7.67", cloro: "0", dureza: "22", coliformes: 2419.6, eColi: 0, irca: "60.4" },
  // 2023 (32 muestras)
  { fecha: "2023-01-12", hora: "10:55", codigo: "150243", nspm: 89549, turbiedad: "0.9", ph: "7.29", cloro: "2.4", coliformes: 0, eColi: 0, irca: "20.98" },
  { fecha: "2023-01-12", hora: "11:05", codigo: "150259", nspm: 89550, turbiedad: "0.9", ph: "7.3", cloro: "2.32", coliformes: 0, eColi: 0, irca: "20.98" },
  { fecha: "2023-01-12", hora: "11:20", codigo: "150261", nspm: 89551, turbiedad: "0.83", ph: "7.4", cloro: "2.28", coliformes: 0, eColi: 0, irca: "20.98" },
  { fecha: "2023-02-24", hora: "09:05", codigo: "155015", nspm: 89549, turbiedad: "1.06", ph: "7.36", cloro: "0.74", dureza: "24", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2023-02-24", hora: "09:20", codigo: "155125", nspm: 89550, turbiedad: "0.99", ph: "7.57", cloro: "0.89", dureza: "26", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2023-03-08", hora: "08:50", codigo: "156985", nspm: 89549, turbiedad: "1.2", ph: "7.03", cloro: "0.69", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2023-03-08", hora: "09:00", codigo: "156996", nspm: 89552, turbiedad: "0.6", ph: "7.01", cloro: "0.48", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2023-03-08", hora: "09:15", codigo: "156999", nspm: 89551, turbiedad: "0.9", ph: "7.35", cloro: "0.61", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2023-04-20", hora: "14:50", codigo: "162689", nspm: 89549, turbiedad: "0.5", ph: "7.16", cloro: "0.62", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2023-04-20", hora: "15:00", codigo: "162691", nspm: 89553, turbiedad: "0.7", ph: "7.25", cloro: "0.41", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2023-04-20", hora: "15:30", codigo: "162687", nspm: 89550, turbiedad: "0.8", ph: "7.12", cloro: "0.59", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2023-05-04", hora: "10:43", codigo: "164895", nspm: 89549, turbiedad: "0.4", ph: "7.23", cloro: "1.12", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2023-05-04", hora: "11:00", codigo: "164896", nspm: 89552, turbiedad: "0.3", ph: "7.19", cloro: "1.35", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2023-05-04", hora: "11:25", codigo: "164898", nspm: 89551, turbiedad: "0.9", ph: "7.21", cloro: "1.16", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2023-06-28", hora: "15:40", codigo: "171290", nspm: 89549, turbiedad: "0.7", ph: "7.56", cloro: "0.91", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2023-06-28", hora: "16:00", codigo: "171292", nspm: 89550, turbiedad: "0.3", ph: "7.2", cloro: "0.72", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2023-06-28", hora: "16:20", codigo: "171293", nspm: 89551, turbiedad: "0.7", ph: "7.25", cloro: "0.86", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2023-07-18", hora: "09:30", codigo: "174229", nspm: 89549, turbiedad: "0.2", ph: "7.09", cloro: "0.8", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2023-07-18", hora: "10:10", codigo: "174232", nspm: 89552, turbiedad: "0.5", ph: "7.33", cloro: "0.69", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2023-08-03", hora: "09:30", codigo: "178593", nspm: 89549, turbiedad: "0.6", ph: "7.02", cloro: "1.41", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2023-08-03", hora: "09:50", codigo: "178595", nspm: 89550, turbiedad: "0.7", ph: "6.9", cloro: "1.22", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2023-08-03", hora: "10:20", codigo: "178598", nspm: 89551, turbiedad: "0.7", ph: "7.2", cloro: "1.19", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2023-09-05", hora: "11:00", codigo: "184959", nspm: 89549, turbiedad: "1", ph: "7.79", cloro: "0.53", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2023-09-05", hora: "11:20", codigo: "184962", nspm: 89550, turbiedad: "0.8", ph: "7.32", cloro: "0.76", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2023-09-05", hora: "11:40", codigo: "184966", nspm: 89551, turbiedad: "0.4", ph: "7.2", cloro: "0.61", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2023-10-10", hora: "14:50", codigo: "434", nspm: 89549, turbiedad: "0.5", ph: "7.21", cloro: "4.41", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2023-11-28", hora: "15:50", codigo: "195252", nspm: 89549, turbiedad: "0.4", ph: "7.18", cloro: "0.45", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2023-11-28", hora: "16:03", codigo: "195329", nspm: 89550, turbiedad: "0.6", ph: "7.27", cloro: "0.44", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2023-11-28", hora: "16:12", codigo: "195331", nspm: 89551, turbiedad: "0.5", ph: "7.25", cloro: "0.48", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2023-12-05", hora: "10:20", codigo: "200518", nspm: 89549, turbiedad: "0.5", ph: "7.37", cloro: "0.79", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2023-12-05", hora: "10:40", codigo: "200519", nspm: 89550, turbiedad: "0.3", ph: "7.51", cloro: "0.74", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2023-12-05", hora: "10:55", codigo: "200521", nspm: 89551, turbiedad: "0.5", ph: "7.5", cloro: "0.66", coliformes: 0, eColi: 0, irca: "0" },
  // 2024 (18 muestras)
  { fecha: "2024-01-31", hora: "09:38", codigo: "203271", nspm: 98245, turbiedad: "0.5", ph: "7.44", cloro: "0.86", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2024-01-31", hora: "09:52", codigo: "203273", nspm: 98249, turbiedad: "0.4", ph: "7.42", cloro: "0.71", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2024-02-28", hora: "09:30", codigo: "35", nspm: 98245, turbiedad: "0.4", ph: "6.99", cloro: "1.2", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2024-02-28", hora: "09:55", codigo: "36", nspm: 98249, turbiedad: "0.4", ph: "7.03", cloro: "0.92", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2024-03-19", hora: "10:12", codigo: "207276", nspm: 98245, turbiedad: "0.9", ph: "7.21", cloro: "0.91", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2024-03-19", hora: "10:23", codigo: "207278", nspm: 98249, turbiedad: "0.4", ph: "7.41", cloro: "0.96", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2024-04-11", hora: "10:23", codigo: "210305", nspm: 98245, turbiedad: "0.5", ph: "7.15", cloro: "0.93", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2024-04-11", hora: "10:26", codigo: "210308", nspm: 98250, turbiedad: "0.4", ph: "7.18", cloro: "0.84", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2024-05-21", hora: "09:25", codigo: "125", nspm: 98245, turbiedad: "0.3", ph: "7.21", cloro: "1.12", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2024-05-21", hora: "11:38", codigo: "126", nspm: 98249, turbiedad: "0.3", ph: "6.07", cloro: "1.1", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2024-06-26", hora: "07:45", codigo: "219368", nspm: 98245, turbiedad: "0.4", ph: "7.17", cloro: "1.03", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2024-06-26", hora: "08:06", codigo: "219369", nspm: 98249, turbiedad: "0.4", ph: "7.19", cloro: "1.07", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2024-07-10", hora: "08:15", codigo: "223062", nspm: 98245, turbiedad: "0.5", ph: "7.31", cloro: "0.81", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2024-07-10", hora: "08:34", codigo: "223070", nspm: 98249, turbiedad: "0.4", ph: "7.42", cloro: "0.82", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2024-08-08", hora: "08:15", codigo: "226664", nspm: 98249, turbiedad: "0.5", ph: "7.05", cloro: "0.98", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2024-08-08", hora: "09:15", codigo: "226659", nspm: 98245, turbiedad: "0.3", ph: "6.95", cloro: "0.7", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2024-09-11", hora: "09:40", codigo: "232238", nspm: 98245, turbiedad: "0.3", ph: "7.13", cloro: "0.85", coliformes: 0, eColi: 0, irca: "0" },
  { fecha: "2024-09-11", hora: "10:00", codigo: "232239", nspm: 98249, turbiedad: "0.5", ph: "7.2", cloro: "1.06", coliformes: 0, eColi: 0, irca: "0" },
  // 2025 (21 muestras)
  { fecha: "2025-01-22", hora: "08:40", codigo: "252215", nspm: 117385, ph: "7.25", cloro: "1.41", coliformes: 0, eColi: 0, formato: "A", radicado: "12", irca: "0" },
  { fecha: "2025-01-22", hora: "09:17", codigo: "252216", nspm: 117387, ph: "7.14", cloro: "1.12", coliformes: 0, eColi: 0, formato: "A", radicado: "13", irca: "0" },
  { fecha: "2025-01-22", hora: "09:39", codigo: "252217", nspm: 117389, ph: "7.19", cloro: "1.14", coliformes: 0, eColi: 0, formato: "A", radicado: "14", irca: "0" },
  { fecha: "2025-04-29", hora: "10:13", codigo: "51", nspm: 117385, ph: "7.01", cloro: "0.9", formato: "A", radicado: "51", irca: "0" },
  { fecha: "2025-04-29", hora: "10:27", codigo: "50", nspm: 117389, ph: "6.93", cloro: "0.9", formato: "A", radicado: "50", irca: "0" },
  { fecha: "2025-05-28", hora: "11:42", codigo: "268094", nspm: 117385, ph: "7.24", cloro: "0.8", formato: "B", radicado: "73", irca: "0" },
  { fecha: "2025-05-28", hora: "11:56", codigo: "268087", nspm: 117389, ph: "7.03", cloro: "0.9", formato: "B", radicado: "72", irca: "0" },
  { fecha: "2025-06-20", hora: "10:31", codigo: "275273", nspm: 117385, ph: "7.21", cloro: "0.74", formato: "B", radicado: "94", irca: "0" },
  { fecha: "2025-06-20", hora: "10:49", codigo: "275276", nspm: 117389, ph: "7.09", cloro: "0.68", formato: "B", radicado: "95", irca: "0" },
  { fecha: "2025-07-16", hora: "10:27", codigo: "275524", nspm: 117385, ph: "7.52", cloro: "2.07", formato: "B", radicado: "107", irca: IRCA_JULIO_2025 },
  { fecha: "2025-07-16", hora: "10:46", codigo: "275529", nspm: 117389, ph: "7.57", cloro: "2.04", formato: "B", radicado: "108", irca: IRCA_JULIO_2025 },
  { fecha: "2025-08-21", hora: "10:10", codigo: "281784", nspm: 117385, ph: "7.21", cloro: "1.63", formato: "B", radicado: "145", irca: "0" },
  { fecha: "2025-08-21", hora: "10:25", codigo: "281778", nspm: 117389, ph: "7.25", cloro: "1.64", formato: "B", radicado: "142", irca: "0" },
  { fecha: "2025-09-12", hora: "08:38", codigo: "287710", nspm: 117385, ph: "7.76", cloro: "1.42", formato: "B", radicado: "157", irca: "0" },
  { fecha: "2025-09-12", hora: "08:50", codigo: "287718", nspm: 117389, ph: "7.68", cloro: "1.16", formato: "B", radicado: "158", irca: "0" },
  { fecha: "2025-10-16", hora: "09:26", codigo: "290274", nspm: 117385, turbiedad: "1", ph: "7.27", cloro: "1.49", coliformes: 0, eColi: 0, formato: "A", radicado: "190", irca: "0" },
  { fecha: "2025-10-16", hora: "09:50", codigo: "290282", nspm: 117389, turbiedad: "0.9", ph: "7.12", cloro: "1.43", coliformes: 0, eColi: 0, formato: "A", radicado: "191", irca: "0" },
  { fecha: "2025-11-12", hora: "09:45", codigo: "206", nspm: 117385, turbiedad: "0.5", ph: "6.93", cloro: "1.02", coliformes: 0, eColi: 0, formato: "A", radicado: "206", irca: "0" },
  { fecha: "2025-11-12", hora: "10:07", codigo: "207", nspm: 117389, turbiedad: "0.45", ph: "6.98", cloro: "1.1", coliformes: 0, eColi: 0, formato: "A", radicado: "207", irca: "0" },
  { fecha: "2025-12-16", hora: "14:40", codigo: "301548", nspm: 117385, turbiedad: "0.65", ph: "7.44", cloro: "1.14", coliformes: 0, eColi: 0, formato: "A", radicado: "229", irca: "0" },
  { fecha: "2025-12-16", hora: "15:00", codigo: "301549", nspm: 117389, turbiedad: "0.5", ph: "7.18", cloro: "1.07", coliformes: 0, eColi: 0, formato: "A", radicado: "230", irca: "0" },
];

export const HISTORICO_2025: FilaHistorica[] = HISTORICO.filter((f) => f.fecha.startsWith("2025-"));
