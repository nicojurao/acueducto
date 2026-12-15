import type { Prisma } from "@prisma/client";
import { usoDesdeEstrato } from "./usoSui.js";

// Lógica de los informes que se reportan al SUI (sección «Informes SUI»). Por ahora el 51:
// «Continuidad en la oferta del servicio de acueducto». Funciones puras: la ruta (routes/comercial/
// informesSui.ts) trae los datos de la base y estas calculan.

export class ErrorInformeSui extends Error {}

export const NOMBRES_MES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

export function validarAnioMes(anio: unknown, mes: unknown): { anio: number; mes: number } {
  const a = Number(anio);
  const m = Number(mes);
  if (!Number.isInteger(a) || a < 2000 || a > 2100) throw new ErrorInformeSui("El año no es válido");
  if (!Number.isInteger(m) || m < 1 || m > 12) throw new ErrorInformeSui("El mes no es válido (de 1 a 12)");
  return { anio: a, mes: m };
}

// Tope de meses de un Excel por rango: los 6 años que ofrece la pantalla.
export const MAXIMO_MESES_RANGO = 72;

// Los meses de «desde» a «hasta» (ambos «AAAA-MM», incluidos). No deja pedir meses que todavía no empiezan:
// no habría nada que reportar de ellos. «Hoy» se mide en hora de Colombia (UTC-5).
export function mesesDelRango(desde: unknown, hasta: unknown, ahora: Date = new Date()): { anio: number; mes: number }[] {
  const leer = (valor: unknown, cual: string) => {
    const partes = typeof valor === "string" ? /^(\d{4})-(\d{2})$/.exec(valor) : null;
    if (!partes) throw new ErrorInformeSui(`Falta el mes «${cual}» del rango`);
    const { anio, mes } = validarAnioMes(partes[1], partes[2]);
    return anio * 12 + (mes - 1);
  };
  const inicio = leer(desde, "desde");
  const fin = leer(hasta, "hasta");
  const local = new Date(ahora.getTime() - 5 * 60 * 60 * 1000);
  const actual = local.getUTCFullYear() * 12 + local.getUTCMonth();
  if (inicio > fin) throw new ErrorInformeSui("El mes «desde» no puede ser posterior al mes «hasta»");
  if (fin > actual) throw new ErrorInformeSui("El rango no puede incluir meses que todavía no empiezan");
  if (fin - inicio + 1 > MAXIMO_MESES_RANGO) throw new ErrorInformeSui(`El rango no puede tener más de ${MAXIMO_MESES_RANGO} meses`);
  return Array.from({ length: fin - inicio + 1 }, (_, i) => ({ anio: Math.floor((inicio + i) / 12), mes: ((inicio + i) % 12) + 1 }));
}

// Lo que hay que saber de un mes antes de reportarlo (columna «Observaciones» del Excel por rango).
export function observacionesDelMes(m: { sinHistorial: boolean; mesTerminado: boolean; sinEstrato: number; excedido: boolean }): string {
  return [
    m.sinHistorial ? "Sin historial de altas: cifra de la carga inicial" : "",
    m.mesTerminado ? "" : "El mes todavía no termina",
    m.sinEstrato > 0 ? `${m.sinEstrato} sin estrato (no se cuentan)` : "",
    m.excedido ? "Las suspensiones suman más horas que el mes" : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

export function diasDelMes(anio: number, mes: number): number {
  return new Date(Date.UTC(anio, mes, 0)).getUTCDate();
}

// Horas que tiene el mes calendario completo (Colombia no cambia de hora, todos los días tienen 24).
export function horasDelMes(anio: number, mes: number): number {
  return diasDelMes(anio, mes) * 24;
}

// Primer y último día del mes, como fecha a medianoche UTC (así se guardan y se comparan las columnas @db.Date).
export function rangoDelMes(anio: number, mes: number): { desde: Date; hasta: Date } {
  return {
    desde: new Date(Date.UTC(anio, mes - 1, 1)),
    hasta: new Date(Date.UTC(anio, mes - 1, diasDelMes(anio, mes))),
  };
}

// ¿Ya terminó el mes? Se mide con la medianoche de Colombia (UTC-5) del primer día del mes siguiente.
export function mesTerminado(anio: number, mes: number, ahora: Date = new Date()): boolean {
  return ahora.getTime() >= Date.UTC(anio, mes, 1, 5, 0, 0);
}

// Suscriptores que cuentan como «abastecidos» HOY: predio activo, con acueducto y sin el servicio dado de baja
// (estado «inactivo / dañado»). Es el MISMO criterio con que Suspensiones del servicio calcula los
// «afectados» de cada barrio (routes/comercial/interrupciones.ts): así los dos módulos hablan de lo mismo.
export const DONDE_SUSCRIPTOR_ABASTECIDO = {
  estadoPredio: "activo",
  estadoFacturacion: { not: "inactivo" },
  tieneAcueducto: true,
} satisfies Prisma.SuscriptorWhereInput;

// Abastecidos de un mes: los de hoy que YA eran suscriptores al terminar ese mes. Quien no tiene fecha de alta
// (viene de la carga inicial, ver Suscriptor.fechaAlta) ya existía, así que cuenta en todos los meses; quien
// se hizo suscriptor después del último día del mes no cuenta en él. Los suscriptores que se dieron de baja
// después no aparecen en los meses anteriores: Fluvi no guarda cuándo dejó de ser abastecido cada predio.
export function dondeAbastecidoAlCierre(anio: number, mes: number): Prisma.SuscriptorWhereInput {
  const { hasta } = rangoDelMes(anio, mes);
  return { ...DONDE_SUSCRIPTOR_ABASTECIDO, OR: [{ fechaAlta: null }, { fechaAlta: { lte: hasta } }] };
}

// Los abastecidos de un mes que se hicieron suscriptores en ese mismo mes (altas del mes).
export function dondeAbastecidoAltaDelMes(anio: number, mes: number): Prisma.SuscriptorWhereInput {
  const { desde, hasta } = rangoDelMes(anio, mes);
  return { ...DONDE_SUSCRIPTOR_ABASTECIDO, fechaAlta: { gte: desde, lte: hasta } };
}

// ¿El mes es anterior al primer mes con altas registradas? Entonces Fluvi no tiene historial de ese mes: la cifra
// es la de los suscriptores que ya existían en la carga inicial (en ACBUM la migración de otro software, en junio
// de 2025, no trajo las fechas reales). Sin ninguna alta registrada, todos los meses están en ese caso.
export function mesSinHistorial(anio: number, mes: number, primeraAlta: string | null): boolean {
  if (!primeraAlta) return true;
  const [a, m] = primeraAlta.split("-").map(Number);
  return anio * 12 + mes < a * 12 + m;
}

export interface GrupoEstrato {
  codigo: string | null; // null = suscriptores sin estrato
  etiqueta: string | null;
  cantidad: number;
}

export interface FilaEstrato {
  codigo: string;
  etiqueta: string;
  uso: "residencial" | "no_residencial";
  cantidad: number;
}

export interface Abastecidos {
  residenciales: number;
  noResidenciales: number;
  // Abastecidos que no tienen estrato asignado: no se pueden clasificar y NO se suman a ninguno de los dos.
  sinEstrato: number;
  porEstrato: FilaEstrato[];
}

// Residenciales = estratos 1 a 6; no residenciales = los demás códigos del catálogo (Comercial, Oficial…).
// Ver usoDesdeEstrato(). Quien no tiene estrato se cuenta aparte, no como residencial.
export function clasificarAbastecidos(grupos: GrupoEstrato[]): Abastecidos {
  let residenciales = 0;
  let noResidenciales = 0;
  let sinEstrato = 0;
  const porEstrato: FilaEstrato[] = [];
  for (const g of grupos) {
    if (!g.codigo) {
      sinEstrato += g.cantidad;
      continue;
    }
    const uso = usoDesdeEstrato(g.codigo);
    if (uso === "residencial") residenciales += g.cantidad;
    else noResidenciales += g.cantidad;
    porEstrato.push({ codigo: g.codigo, etiqueta: g.etiqueta ?? "", uso, cantidad: g.cantidad });
  }
  porEstrato.sort((a, b) =>
    a.uso === b.uso ? a.codigo.localeCompare(b.codigo, "es", { numeric: true }) : a.uso === "residencial" ? -1 : 1
  );
  return { residenciales, noResidenciales, sinEstrato, porEstrato };
}

const redondear1 = (n: number) => Math.round(n * 10) / 10;

export interface Continuidad {
  horasMes: number;
  horasSuspension: number;
  horasAbastecidas: number;
  // Las suspensiones del mes suman más horas que el mes: hay algún dato mal; las horas abastecidas quedan en 0.
  excedido: boolean;
}

// Horas al mes que se abasteció = horas del mes − horas de suspensión registradas en el mes.
// Cada suspensión guarda su fecha y su duración (no la hora de inicio y fin), así que todas sus horas se
// cuentan en el mes de su fecha, y las horas de varias suspensiones se suman aunque coincidan en el tiempo.
export function calcularContinuidad(anio: number, mes: number, horasSuspension: number): Continuidad {
  const horasMes = horasDelMes(anio, mes);
  const susp = redondear1(horasSuspension);
  const abastecidas = redondear1(horasMes - susp);
  return { horasMes, horasSuspension: susp, horasAbastecidas: Math.max(0, abastecidas), excedido: abastecidas < 0 };
}
