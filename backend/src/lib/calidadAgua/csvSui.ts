// Generador del archivo "CALIDAD AGUA CARACTERÍSTICAS BÁSICAS - RANGO 2" que se reporta al SUI.
//
// Es una función PURA (sin base de datos ni red): recibe las muestras del mes y la configuración
// y devuelve los bytes del archivo. Así se puede probar a fondo — el formato es muy estricto y un
// byte de más (BOM faltante, LF en vez de CRLF, "0.90" en vez de "0.9") hace que el SUI lo rechace.
//
// Formato: UTF-8 CON BOM, saltos de línea CRLF (también después de la última fila), separador
// coma, punto decimal, fechas DD-MM-AAAA, hora HH:MM de 24 h, una fila por muestra ordenadas por
// fecha y hora de toma, números sin ceros sobrantes.
import { Prisma } from "@prisma/client";

export const ENCABEZADO_CSV_SUI = [
  "FECHA DE TOMA DE MUESTRA",
  "HORA DE TOMA DE MUESTRA",
  "FECHA DE ENTREGA AL LABORATORIO",
  "CODIGO DE LA MUESTRA",
  "NSPM",
  "CODIGO DEL LABORATORIO",
  "TIPO DE MUESTRA",
  "CLASIFICACION DE LA MUESTRA",
  "COLOR APARENTE",
  "TURBIEDAD",
  "Ph",
  "CLORO RESIDUAL LIBRE O RESIDUAL DEL DESINFECTANTE UTILIZADO",
  "DUREZA TOTAL",
  "HIERRO TOTAL",
  "CLORUROS",
  "COLIFORMES TOTALES",
  "TECNICAS EMPLEADAS PARA LA DETERMINACION DE LOS COLIFORMES TOTALES",
  "ESCHERICHIA COLI",
  "TECNICA EMPLEADA PARA LA DETERMINACION DE LAS ESCHERICHIA COLI",
  "RESULTADOS DEL IRCA POR MUESTRA",
] as const;

export const MESES_SUI = [
  "ENERO",
  "FEBRERO",
  "MARZO",
  "ABRIL",
  "MAYO",
  "JUNIO",
  "JULIO",
  "AGOSTO",
  "SEPTIEMBRE",
  "OCTUBRE",
  "NOVIEMBRE",
  "DICIEMBRE",
] as const;

// Valor numérico tal como llega de Prisma (Decimal), de un formulario (string) o de una prueba.
export type ValorNumerico = string | number | Prisma.Decimal | null | undefined;

export type MuestraParaCsv = {
  id?: number;
  fechaToma: Date;
  horaToma: string | null;
  fechaRecepcion: Date | null;
  codigoMuestra: string;
  nspm: number;
  // Laboratorio que analizó esta muestra; null/undefined = el de la configuración.
  codigoLaboratorio?: number | null;
  colorAparente?: ValorNumerico;
  turbiedad?: ValorNumerico;
  ph?: ValorNumerico;
  cloroResidual?: ValorNumerico;
  durezaTotal?: ValorNumerico;
  hierroTotal?: ValorNumerico;
  cloruros?: ValorNumerico;
  coliformesTotales?: ValorNumerico;
  eColi?: ValorNumerico;
  irca?: ValorNumerico;
};

// Códigos fijos que no salen del PDF (ConfigCalidadAgua).
export type ConfigCsvSui = {
  codigoLaboratorio: number;
  tipoMuestra: number;
  clasificacionMuestra: number;
  tecnicaColiformes: number;
  tecnicaEcoli: number;
};

export type ErrorExportacion = { codigoMuestra: string; campo: string; mensaje: string };

export class ErrorExportacionSui extends Error {
  constructor(public readonly errores: ErrorExportacion[]) {
    super(
      `No se puede generar el archivo: ${errores.length} problema(s) — ` +
        errores.map((e) => `${e.codigoMuestra}: ${e.mensaje}`).join("; ")
    );
    this.name = "ErrorExportacionSui";
  }
}

const vacio = (v: ValorNumerico): boolean => v === null || v === undefined || (typeof v === "string" && v.trim() === "");

// "7.50" → "7.5", "1.00" → "1", "0.90" → "0.9", 85.7142 con 2 decimales → "85.71". Acepta coma o punto
// decimal. Cadena vacía si no hay valor. El redondeo es el comercial (mitad hacia arriba), no el del
// float, para que 0.125 → 0.13 siempre.
export function numeroSui(valor: ValorNumerico, decimalesMax?: number): string {
  if (vacio(valor)) return "";
  const crudo = typeof valor === "string" ? valor.trim().replace(",", ".") : valor;
  let d: Prisma.Decimal;
  try {
    d = new Prisma.Decimal(crudo as string | number | Prisma.Decimal);
  } catch {
    throw new Error(`Valor numérico inválido: "${String(valor)}"`);
  }
  if (decimalesMax !== undefined) d = d.toDecimalPlaces(decimalesMax, Prisma.Decimal.ROUND_HALF_UP);
  return d.toFixed();
}

const dosDigitos = (n: number) => String(n).padStart(2, "0");

// Las fechas del módulo son de calendario (columna DATE, medianoche UTC): se leen con getUTC* para
// que la zona horaria del servidor no corra el día.
export function fechaSui(fecha: Date): string {
  return `${dosDigitos(fecha.getUTCDate())}-${dosDigitos(fecha.getUTCMonth() + 1)}-${fecha.getUTCFullYear()}`;
}

const HORA_VALIDA = /^([01]\d|2[0-3]):[0-5]\d$/;
export const horaValida = (h: string | null | undefined): h is string => !!h && HORA_VALIDA.test(h);

export function nombreArchivoSui(anio: number, mes: number): string {
  if (!Number.isInteger(mes) || mes < 1 || mes > 12) throw new Error(`Mes inválido: ${mes}`);
  return `${mes}. ${MESES_SUI[mes - 1]} CALIDAD AGUA BASICAS - RANGO 2 - ${anio}.csv`;
}

// Campos sin los cuales el archivo no se puede generar. La hora de toma es obligatoria: el SUI la
// exige y el informe de laboratorio del formato A no la trae (sale del acta o se digita).
export function erroresDeExportacion(muestras: MuestraParaCsv[]): ErrorExportacion[] {
  const errores: ErrorExportacion[] = [];
  for (const m of muestras) {
    const agregar = (campo: string, mensaje: string) => errores.push({ codigoMuestra: m.codigoMuestra, campo, mensaje });
    if (!m.horaToma) agregar("horaToma", "falta la hora de toma");
    else if (!horaValida(m.horaToma)) agregar("horaToma", `la hora de toma "${m.horaToma}" no es válida (use HH:MM de 24 horas)`);
    if (!m.fechaRecepcion) agregar("fechaRecepcion", "falta la fecha de entrega al laboratorio");
    if (vacio(m.ph)) agregar("ph", "falta el pH");
    if (vacio(m.cloroResidual)) agregar("cloroResidual", "falta el cloro residual libre");
    if (vacio(m.irca)) agregar("irca", "falta el IRCA de la muestra");
  }
  return errores;
}

// Cualquier celda con coma, comillas o salto de línea se encierra entre comillas (RFC 4180). Con los
// datos normales nunca ocurre, pero un código de muestra raro no debe romper las columnas.
function celda(texto: string): string {
  return /[",\r\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
}

function comparar(a: MuestraParaCsv, b: MuestraParaCsv): number {
  return (
    a.fechaToma.getTime() - b.fechaToma.getTime() ||
    (a.horaToma ?? "").localeCompare(b.horaToma ?? "") ||
    a.codigoMuestra.localeCompare(b.codigoMuestra)
  );
}

export function generarCsvSui(muestras: MuestraParaCsv[], config: ConfigCsvSui): Buffer {
  const errores = erroresDeExportacion(muestras);
  if (errores.length > 0) throw new ErrorExportacionSui(errores);

  const filas = [...muestras].sort(comparar).map((m) => {
    const coliformes = numeroSui(m.coliformesTotales);
    const eColi = numeroSui(m.eColi);
    return [
      fechaSui(m.fechaToma),
      m.horaToma as string,
      fechaSui(m.fechaRecepcion as Date),
      m.codigoMuestra,
      String(m.nspm),
      String(m.codigoLaboratorio ?? config.codigoLaboratorio),
      String(config.tipoMuestra),
      String(config.clasificacionMuestra),
      numeroSui(m.colorAparente),
      numeroSui(m.turbiedad),
      numeroSui(m.ph),
      numeroSui(m.cloroResidual),
      numeroSui(m.durezaTotal),
      numeroSui(m.hierroTotal),
      numeroSui(m.cloruros),
      coliformes,
      // La técnica solo se reporta cuando hubo resultado en la columna anterior.
      coliformes === "" ? "" : String(config.tecnicaColiformes),
      eColi,
      eColi === "" ? "" : String(config.tecnicaEcoli),
      numeroSui(m.irca, 2),
    ];
  });

  const texto = [ENCABEZADO_CSV_SUI as readonly string[], ...filas].map((f) => f.map(celda).join(",") + "\r\n").join("");
  return Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(texto, "utf8")]);
}
