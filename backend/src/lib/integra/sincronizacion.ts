import type { Prisma } from "@prisma/client";
import { prisma } from "../prisma.js";
import { separarNombre } from "../nombres.js";
import { integraConfigurada, leerPrediosIntegra } from "./conexion.js";
import { diaDeFecha, fechaDeDia } from "../diaCalendario.js";
import { evaluarSeguridad, planificar, type CambioCampo, type OrigenSincronizacion, type Plan, type Problema, type SuscriptorFluvi } from "./mapeo.js";

// Sincronización de los suscriptores de Fluvi con Integrasoft (ControlBlue): ver mapeo.ts para la regla
// de negocio. Se ejecuta sola cada INTEGRA_SYNC_MINUTOS (por defecto 5: casi en tiempo real sin
// depender de Integrasoft en cada pantalla — Fluvi sigue funcionando aunque Integrasoft esté caído) y
// a mano desde el panel de administración (con la opción de SIMULAR, que muestra qué cambiaría sin
// aplicar nada).

export type { OrigenSincronizacion };
export type EstadoSincronizacion = "ok" | "error" | "abortada";

// Tope de cambios que se guardan en el detalle de cada corrida (la primera sincronización puede tocar
// más de mil suscriptores; el resumen por campo siempre cuenta todos).
export const TOPE_DETALLE = 5000;
const LOTE = 100;
const RETENCION_DIAS = 90;

export interface DetalleSincronizacion {
  resumenPorCampo: Record<string, number>;
  cambios: { codigo: string; nombre: string; cambios: CambioCampo[] }[];
  cambiosOmitidos: number;
  nuevos: { codigo: string; nombre: string }[];
  soloEnFluvi: { codigo: string; nombre: string }[];
  problemas: Problema[];
}

export interface ResumenSincronizacion {
  id: number | null; // null si la corrida no se guardó (automática sin novedades)
  origen: OrigenSincronizacion;
  simulacion: boolean;
  estado: EstadoSincronizacion;
  inicio: Date;
  fin: Date;
  leidos: number;
  creados: number;
  actualizados: number;
  sinCambios: number;
  soloEnFluvi: number;
  problemas: number;
  mensaje: string | null;
  detalle: DetalleSincronizacion | null;
}

function construirDetalle(plan: Plan): DetalleSincronizacion {
  const resumenPorCampo: Record<string, number> = {};
  for (const c of plan.cambios) for (const x of c.cambios) resumenPorCampo[x.campo] = (resumenPorCampo[x.campo] ?? 0) + 1;
  return {
    resumenPorCampo,
    cambios: plan.cambios.slice(0, TOPE_DETALLE).map((c) => ({ codigo: c.codigo, nombre: c.nombre, cambios: c.cambios })),
    cambiosOmitidos: Math.max(0, plan.cambios.length - TOPE_DETALLE),
    nuevos: plan.nuevos.map((n) => ({ codigo: n.codigo, nombre: n.datos.nombre })),
    soloEnFluvi: plan.soloEnFluvi.map((s) => ({ codigo: s.codigo, nombre: s.nombre })),
    problemas: plan.problemas.slice(0, 500),
  };
}

function trozos<T>(lista: T[], tamano: number): T[][] {
  const salida: T[][] = [];
  for (let i = 0; i < lista.length; i += tamano) salida.push(lista.slice(i, i + tamano));
  return salida;
}

// Aplica el plan: los cambios por lotes (cada lote en una transacción, con su historial) y los altas
// una por una (un NUID creado a la vez desde otro lado no debe tumbar el resto).
async function aplicarPlan(plan: Plan): Promise<{ creados: number; actualizados: number; fallos: Problema[] }> {
  let actualizados = 0;
  let creados = 0;
  const fallos: Problema[] = [];

  for (const lote of trozos(plan.cambios, LOTE)) {
    await prisma.$transaction([
      ...lote.map((c) =>
        prisma.suscriptor.update({
          where: { id: c.id },
          // Si cambió el nombre, los nombres separados (primer/segundo nombre y apellido) se recalculan.
          data: { ...c.update, ...(c.nombreCambio ? separarNombre(String(c.update.nombre)) : {}) } as Prisma.SuscriptorUpdateInput,
        })
      ),
      prisma.historialCambio.createMany({
        data: lote.flatMap((c) =>
          c.cambios.map((x) => ({
            entidad: "suscriptor",
            entidadId: c.id,
            campo: x.campo,
            valorAnterior: x.antes,
            valorNuevo: x.despues,
            usuarioId: null,
            origen: "integrasoft",
          }))
        ),
      }),
    ]);
    actualizados += lote.length;
  }

  for (const n of plan.nuevos) {
    const d = n.datos;
    try {
      await prisma.suscriptor.create({
        data: {
          codigo: n.codigo,
          nombre: d.nombre,
          identificacion: d.identificacion,
          direccion: d.direccion,
          direccionComercial: d.direccionComercial,
          ruta: d.ruta,
          barrioId: d.barrioId ?? null,
          estratoId: d.estratoId ?? null,
          estadoPredio: d.estadoPredio,
          tieneAcueducto: d.tieneAcueducto,
          tieneAlcantarillado: d.tieneAlcantarillado,
          fechaAlta: d.fechaAlta ? fechaDeDia(d.fechaAlta) : null,
          ...separarNombre(d.nombre),
        },
      });
      creados++;
    } catch (err) {
      fallos.push({ nuid: n.codigo, mensaje: `No se pudo crear el suscriptor: ${err instanceof Error ? err.message.split("\n").pop() : String(err)}` });
    }
  }
  return { creados, actualizados, fallos };
}

// ───────────────────────── estado en memoria ─────────────────────────

let enCurso = false;
let ultimaRevision: {
  fin: Date;
  estado: EstadoSincronizacion;
  origen: OrigenSincronizacion;
  leidos: number;
  pendientes: number; // cambios + altas que NO se aplicaron (corrida abortada)
  problemas: number;
  mensaje: string | null;
} | null = null;
let ultimoErrorGuardado: string | null = null;
let proximaEjecucion: Date | null = null;
let intervaloMinutos = 0;

export class SincronizacionEnCurso extends Error {
  constructor() {
    super("Ya hay una sincronización en curso. Espera a que termine.");
  }
}

export async function sincronizarSuscriptores(opts: {
  origen: OrigenSincronizacion;
  simulacion: boolean;
  usuarioNombre?: string;
}): Promise<ResumenSincronizacion> {
  if (enCurso) throw new SincronizacionEnCurso();
  enCurso = true;
  const inicio = new Date();
  const resumen: ResumenSincronizacion = {
    id: null,
    origen: opts.origen,
    simulacion: opts.simulacion,
    estado: "ok",
    inicio,
    fin: inicio,
    leidos: 0,
    creados: 0,
    actualizados: 0,
    sinCambios: 0,
    soloEnFluvi: 0,
    problemas: 0,
    mensaje: null,
    detalle: null,
  };
  let pendientes = 0;

  try {
    const predios = await leerPrediosIntegra();
    resumen.leidos = predios.length;

    const [suscriptores, barrios, estratos] = await Promise.all([
      prisma.suscriptor.findMany({
        select: {
          id: true,
          codigo: true,
          nombre: true,
          identificacion: true,
          direccion: true,
          direccionComercial: true,
          ruta: true,
          barrioId: true,
          estratoId: true,
          estadoPredio: true,
          tieneAcueducto: true,
          tieneAlcantarillado: true,
          fechaAlta: true,
        },
      }),
      prisma.barrio.findMany({ select: { id: true, nombre: true } }),
      prisma.estrato.findMany({ select: { id: true, codigo: true, etiqueta: true } }),
    ]);

    const plan = planificar(
      predios,
      suscriptores.map((s): SuscriptorFluvi => ({ ...s, fechaAlta: diaDeFecha(s.fechaAlta) })),
      { barrios, estratos }
    );
    resumen.sinCambios = plan.sinCambios;
    resumen.soloEnFluvi = plan.soloEnFluvi.length;
    resumen.problemas = plan.problemas.length;
    resumen.detalle = construirDetalle(plan);

    const bloqueo = evaluarSeguridad({
      leidos: predios.length,
      enFluvi: suscriptores.length,
      cambios: plan.cambios.length,
      nuevos: plan.nuevos.length,
      origen: opts.origen,
    });

    if (opts.simulacion) {
      // Simular: se informa lo que cambiaría, sin aplicar nada.
      resumen.actualizados = plan.cambios.length;
      resumen.creados = plan.nuevos.length;
      resumen.mensaje = bloqueo ? `Advertencia: ${bloqueo}` : null;
    } else if (bloqueo) {
      resumen.estado = "abortada";
      resumen.mensaje = bloqueo;
      pendientes = plan.cambios.length + plan.nuevos.length;
    } else {
      const { creados, actualizados, fallos } = await aplicarPlan(plan);
      resumen.creados = creados;
      resumen.actualizados = actualizados;
      if (fallos.length > 0) {
        resumen.problemas += fallos.length;
        resumen.detalle.problemas.push(...fallos);
      }
    }
  } catch (err) {
    resumen.estado = "error";
    resumen.mensaje = err instanceof Error ? err.message : String(err);
  } finally {
    enCurso = false;
  }

  resumen.fin = new Date();

  if (!opts.simulacion) {
    ultimaRevision = {
      fin: resumen.fin,
      estado: resumen.estado,
      origen: opts.origen,
      leidos: resumen.leidos,
      pendientes,
      problemas: resumen.problemas,
      mensaje: resumen.mensaje,
    };
  }

  // Qué se guarda: las manuales y las simulaciones siempre; las automáticas solo si cambiaron algo, y un
  // error repetido (Integrasoft caído) una sola vez, no cada 5 minutos.
  const huboCambios = resumen.creados + resumen.actualizados > 0;
  let guardar = opts.origen === "manual" || opts.simulacion || (resumen.estado === "ok" && huboCambios);
  if (!guardar && resumen.estado !== "ok") {
    if (resumen.mensaje !== ultimoErrorGuardado) guardar = true;
  }
  if (resumen.estado === "ok") ultimoErrorGuardado = null;
  else if (guardar) ultimoErrorGuardado = resumen.mensaje;

  if (guardar) {
    const fila = await prisma.sincronizacionIntegra.create({
      data: {
        inicio: resumen.inicio,
        fin: resumen.fin,
        origen: resumen.origen,
        simulacion: resumen.simulacion,
        estado: resumen.estado,
        leidos: resumen.leidos,
        creados: resumen.creados,
        actualizados: resumen.actualizados,
        sinCambios: resumen.sinCambios,
        soloEnFluvi: resumen.soloEnFluvi,
        problemas: resumen.problemas,
        mensaje: resumen.mensaje,
        detalle: (resumen.detalle ?? undefined) as Prisma.InputJsonValue | undefined,
        usuarioNombre: opts.usuarioNombre ?? null,
      },
    });
    resumen.id = fila.id;
  }
  return resumen;
}

// ───────────────────────── estado para el panel ─────────────────────────

export async function estadoIntegra() {
  const ultimaConCambios = await prisma.sincronizacionIntegra.findFirst({
    where: { simulacion: false, estado: "ok", OR: [{ creados: { gt: 0 } }, { actualizados: { gt: 0 } }] },
    orderBy: { inicio: "desc" },
    select: { id: true, inicio: true, origen: true, creados: true, actualizados: true },
  });
  return {
    configurada: integraConfigurada(),
    intervaloMinutos,
    enCurso,
    proximaEjecucion,
    ultimaRevision,
    ultimaConCambios,
  };
}

// ───────────────────────── ejecución programada ─────────────────────────

interface LoggerIntegra {
  info: (obj: unknown, msg: string) => void;
  error: (obj: unknown, msg: string) => void;
}

async function limpiarCorridasViejas() {
  const corte = new Date(Date.now() - RETENCION_DIAS * 24 * 60 * 60 * 1000);
  await prisma.sincronizacionIntegra.deleteMany({ where: { inicio: { lt: corte } } });
}

export function iniciarCronIntegra(logger: LoggerIntegra) {
  const minutos = Number(process.env.INTEGRA_SYNC_MINUTOS || 0);
  if (!integraConfigurada() || !(minutos > 0)) {
    logger.info({}, "Sincronización automática con Integrasoft desactivada (faltan INTEGRA_SQL_* o INTEGRA_SYNC_MINUTOS)");
    return;
  }
  intervaloMinutos = minutos;

  async function tick() {
    try {
      const r = await sincronizarSuscriptores({ origen: "automatica", simulacion: false });
      if (r.estado === "ok" && r.creados + r.actualizados > 0) {
        logger.info({ creados: r.creados, actualizados: r.actualizados }, "Sincronización con Integrasoft: se actualizaron suscriptores");
      } else if (r.estado !== "ok") {
        logger.error({ estado: r.estado, mensaje: r.mensaje }, "Sincronización con Integrasoft no se aplicó");
      }
    } catch (err) {
      // SincronizacionEnCurso (una manual en marcha) u otro error inesperado: nunca debe tumbar el backend.
      if (!(err instanceof SincronizacionEnCurso)) logger.error({ err }, "Error en la sincronización automática con Integrasoft");
    } finally {
      proximaEjecucion = new Date(Date.now() + minutos * 60 * 1000);
    }
  }

  // La primera a los 30 s de arrancar (no compite con el arranque), luego cada INTEGRA_SYNC_MINUTOS.
  proximaEjecucion = new Date(Date.now() + 30_000);
  setTimeout(tick, 30_000);
  setInterval(tick, minutos * 60 * 1000);
  // Limpieza diaria del historial de corridas.
  limpiarCorridasViejas().catch(() => {});
  setInterval(() => limpiarCorridasViejas().catch(() => {}), 24 * 60 * 60 * 1000);
  logger.info({ minutos }, "Sincronización automática con Integrasoft activada");
}
