// Suspensiones (interrupciones) del servicio de acueducto que se reportan al SUI. No confundir con
// `Suspension` (lib/suspensiones.ts), que es la suspensión de UN suscriptor por mora.

// Códigos que usa el SUI para el tipo de suspensión.
export const TIPOS_INTERRUPCION = [
  { codigo: 1, nombre: "Mantenimiento o reparación con aviso" },
  { codigo: 2, nombre: "Racionamientos" },
  { codigo: 3, nombre: "Suspensión por prevenciones" },
  { codigo: 4, nombre: "Suspensiones no programadas" },
  { codigo: 5, nombre: "Suspensiones por no oferta del servicio u otros" },
] as const;

export const HORAS_MAXIMAS = 999.9;

export class ErrorInterrupcion extends Error {}

export interface DatosInterrupcion {
  fecha: Date;
  tipo: number;
  horas: number;
  // undefined = no vino: se calcula con la suma de los barrios elegidos.
  afectados: number | undefined;
  barrioIds: number[];
  observaciones: string | null;
}

// La columna es DATE: se guarda a medianoche UTC para que la zona horaria del servidor nunca corra el día.
export function fechaDia(valor: unknown): Date {
  const s = String(valor ?? "").trim();
  const d = new Date(`${s}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) {
    throw new ErrorInterrupcion("La fecha no es válida (use AAAA-MM-DD)");
  }
  return d;
}

function entero(valor: unknown, etiqueta: string): number {
  const s = String(valor ?? "").trim();
  if (!/^\d+$/.test(s)) throw new ErrorInterrupcion(`${etiqueta} debe ser un número entero`);
  return Number(s);
}

export function parsearHoras(valor: unknown): number {
  const s = String(valor ?? "").trim().replace(",", ".");
  if (!/^\d+(\.\d)?$/.test(s)) {
    throw new ErrorInterrupcion("Las horas deben ser un número con un solo decimal como máximo (ej. 1.5, 6, 9.5)");
  }
  const n = Number(s);
  if (n <= 0 || n > HORAS_MAXIMAS) throw new ErrorInterrupcion(`Las horas deben ser mayores que 0 y de ${HORAS_MAXIMAS} como máximo`);
  return n;
}

// Valida el cuerpo de un POST/PUT. Lanza ErrorInterrupcion con un mensaje que se le puede mostrar a la persona.
export function validarDatosInterrupcion(body: Record<string, unknown>): DatosInterrupcion {
  const fecha = fechaDia(body.fecha);

  const tipo = entero(body.tipo, "El tipo");
  if (!TIPOS_INTERRUPCION.some((t) => t.codigo === tipo)) {
    throw new ErrorInterrupcion(`El tipo debe ser un número del 1 al ${TIPOS_INTERRUPCION.length}`);
  }

  const horas = parsearHoras(body.horas);

  let afectados: number | undefined;
  if (body.afectados !== undefined && body.afectados !== null && String(body.afectados).trim() !== "") {
    afectados = entero(body.afectados, "Los afectados");
    if (afectados < 1) throw new ErrorInterrupcion("Debe haber al menos 1 suscriptor afectado");
  }

  const crudos = body.barrioIds === undefined || body.barrioIds === null ? [] : body.barrioIds;
  if (!Array.isArray(crudos)) throw new ErrorInterrupcion("Los barrios deben ser una lista");
  const barrioIds = [...new Set(crudos.map((b) => entero(b, "El barrio")))];

  if (afectados === undefined && barrioIds.length === 0) {
    throw new ErrorInterrupcion("Elige al menos un barrio o escribe cuántos suscriptores se afectaron");
  }

  const obs = typeof body.observaciones === "string" ? body.observaciones.trim() : "";
  return { fecha, tipo, horas, afectados, barrioIds, observaciones: obs === "" ? null : obs.slice(0, 1000) };
}

// ── Resumen por mes (tarjetas de la pantalla) ───────────────────────────────────────────────────

export interface ResumenMes {
  mes: number; // 1 a 12
  suspensiones: number;
  horas: number;
}

type FilaParaResumen = { fecha: Date; horas: number | string | { toString(): string } };

// Cuenta las suspensiones y suma las horas de cada mes (siempre devuelve los 12 meses, con ceros
// donde no hubo). Las fechas son de calendario guardadas a medianoche UTC, así que el mes se lee en UTC.
export function resumirPorMes(filas: FilaParaResumen[]): ResumenMes[] {
  const meses: ResumenMes[] = Array.from({ length: 12 }, (_, i) => ({ mes: i + 1, suspensiones: 0, horas: 0 }));
  for (const f of filas) {
    const m = meses[f.fecha.getUTCMonth()];
    m.suspensiones += 1;
    m.horas += Number(f.horas.toString());
  }
  // un solo decimal: evita colas como 0.30000000000000004 al sumar horas con décimas
  return meses.map((m) => ({ ...m, horas: Math.round(m.horas * 10) / 10 }));
}

// Años para el selector: desde el de la primera suspensión hasta el de la última, y siempre el actual
// (para poder registrar la primera del año). Del más reciente al más antiguo.
export function aniosParaSelector(primera: Date | null, ultima: Date | null, anioActual: number): number[] {
  const desde = Math.min(primera?.getUTCFullYear() ?? anioActual, anioActual);
  const hasta = Math.max(ultima?.getUTCFullYear() ?? anioActual, anioActual);
  return Array.from({ length: hasta - desde + 1 }, (_, i) => hasta - i);
}

// ── Archivo para el SUI ─────────────────────────────────────────────────────────────────────────
// Mismo formato que ya se venía subiendo al SUI desde la página anterior (no cambiarlo sin confirmar
// con el SUI): cabecera `codigo_dane,nush,Fecha,Tipo,Afectados,Horas`, fecha como dd-mm-aaaa, horas
// con un decimal, una fila por suspensión, saltos de línea "\n" y sin BOM.

export const CABECERA_CSV = "codigo_dane,nush,Fecha,Tipo,Afectados,Horas";

export interface FilaParaCsv {
  fecha: Date;
  tipo: number;
  afectados: number;
  horas: number | string | { toString(): string };
}

// Código DANE de 8 dígitos: departamento (2) + municipio (3) + centro poblado (3).
export function codigoDaneEmpresa(e: { daneDepartamento: string; daneMunicipio: string; daneCentroPoblado: string }): string {
  const codigo = `${e.daneDepartamento}${e.daneMunicipio}${e.daneCentroPoblado}`.replace(/\s/g, "");
  if (!/^\d{8}$/.test(codigo)) {
    throw new ErrorInterrupcion(
      "Falta el código DANE de la entidad (departamento 2 dígitos, municipio 3 y centro poblado 3). Configúralo en Panel de administración → Entidad."
    );
  }
  return codigo;
}

export function nushEmpresa(nush: string): string {
  const limpio = nush.trim();
  if (!/^\d+$/.test(limpio)) {
    throw new ErrorInterrupcion("Falta el NUSH de la entidad (solo dígitos). Configúralo en Panel de administración → Entidad.");
  }
  return limpio;
}

export function fechaParaCsv(fecha: Date): string {
  const [anio, mes, dia] = fecha.toISOString().slice(0, 10).split("-");
  return `${dia}-${mes}-${anio}`;
}

export function generarCsvInterrupciones(filas: FilaParaCsv[], datos: { codigoDane: string; nush: string }): string {
  const lineas = filas.map(
    (f) => `${datos.codigoDane},${datos.nush},${fechaParaCsv(f.fecha)},${f.tipo},${f.afectados},${Number(f.horas.toString()).toFixed(1)}`
  );
  return [CABECERA_CSV, ...lineas].join("\n") + "\n";
}

export function nombreArchivoCsv(desde: string | undefined, hasta: string | undefined, hoy: string): string {
  return desde && hasta ? `suspensiones_${desde}_${hasta}.csv` : `suspensiones_todas_${hoy}.csv`;
}
