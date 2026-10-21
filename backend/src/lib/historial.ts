import { prisma } from "./prisma.js";

type EntidadHistorial = "medidor" | "suscriptor" | "usuario" | "item_inventario" | "muestra_agua";

const CONDICION_LABELS: Record<string, string> = { bueno: "Bueno", danado: "Dañado" };
const ESTADO_ITEM_LABELS: Record<string, string> = { bueno: "Bueno", regular: "Regular", dañado: "Dañado", de_baja: "De baja" };
const UNIDAD_ITEM_LABELS: Record<string, string> = {
  unidad: "Unidad",
  metro: "Metro",
  kilogramo: "Kilogramo",
  litro: "Litro",
  galon: "Galón",
  rollo: "Rollo",
  caja: "Caja",
  par: "Par",
};
const ESTADO_MEDIDOR_LABELS: Record<string, string> = { instalado: "Instalado", en_bodega: "En bodega" };
const ESTADO_FACTURACION_LABELS: Record<string, string> = {
  sin_medidor: "Sin medidor",
  instalado_prueba: "Instalado",
  facturando: "Facturando por medición",
  inactivo: "Medidor inactivo / dañado",
};
const ESTADO_PREDIO_LABELS: Record<string, string> = { activo: "Activo", inactivo: "Inactivo" };

function valorLegible(v: unknown): string | null {
  if (v === null || v === undefined || v === "") return null;
  if (v instanceof Date) return v.toLocaleDateString("es-CO", { year: "numeric", month: "long", day: "numeric" });
  if (typeof v === "boolean") return v ? "Sí" : "No";
  if (typeof v === "object" && "toNumber" in (v as any)) return String((v as any).toNumber());
  return String(v);
}

// Compara dos "snapshots" del mismo registro (mapas campo legible -> valor ya traducido a texto,
// nombres de catálogo resueltos en vez de IDs) y guarda un renglón de HistorialCambio por cada
// campo que haya cambiado. Se llama con el registro de ANTES y el de DESPUÉS de un mismo update;
// los campos que no vinieron en el body del PUT quedan iguales en ambos snapshots y no generan
// ningún renglón, así no hace falta distinguir a mano qué vino en el request.
export async function registrarCambios(
  entidad: EntidadHistorial,
  entidadId: number,
  antes: Record<string, unknown>,
  despues: Record<string, unknown>,
  usuarioId?: number
): Promise<void> {
  const campos = new Set([...Object.keys(antes), ...Object.keys(despues)]);
  const registros: {
    entidad: string;
    entidadId: number;
    campo: string;
    valorAnterior: string | null;
    valorNuevo: string | null;
    usuarioId: number | null;
  }[] = [];

  for (const campo of campos) {
    const valorAnterior = valorLegible(antes[campo]);
    const valorNuevo = valorLegible(despues[campo]);
    if (valorAnterior !== valorNuevo) {
      registros.push({ entidad, entidadId, campo, valorAnterior, valorNuevo, usuarioId: usuarioId ?? null });
    }
  }

  if (registros.length > 0) await prisma.historialCambio.createMany({ data: registros });
}

// "Snapshot" legible de un Usuario (perfil propio o editado por un admin). rolNombre/activo/
// cedula son opcionales: el autoservicio (PUT /api/auth/perfil) no los toca, así que se omiten
// ahí; el admin (PUT /api/usuarios/:id) sí los incluye. La contraseña NUNCA pasa por acá — se
// audita aparte con registrarCambioContrasena, sin guardar el valor ni el hash.
export function camposUsuario(u: {
  nombre: string;
  celular: string | null;
  fechaNacimiento: Date | null;
  foto: string | null;
  activo?: boolean;
  cedula?: string | null;
  rolNombre?: string;
}): Record<string, unknown> {
  const campos: Record<string, unknown> = {
    Nombre: u.nombre,
    Celular: u.celular,
    "Fecha de nacimiento": u.fechaNacimiento,
    "Foto de perfil": u.foto,
  };
  if (u.activo !== undefined) campos.Activo = u.activo;
  if (u.cedula !== undefined) campos["Cédula"] = u.cedula;
  if (u.rolNombre !== undefined) campos.Rol = u.rolNombre;
  return campos;
}

// Registro dedicado para cambios de contraseña: nunca se guarda la contraseña ni su hash en el
// historial (sería un riesgo de seguridad guardarlo, aunque sea hasheado), solo el hecho de que
// cambió, cuándo y quién lo hizo. usuarioId es quien EJECUTÓ el cambio (puede ser el mismo
// usuario cambiando la suya, o un admin reseteándosela a otro).
export async function registrarCambioContrasena(entidadId: number, usuarioId?: number): Promise<void> {
  await prisma.historialCambio.create({
    data: { entidad: "usuario", entidadId, campo: "Contraseña", valorAnterior: null, valorNuevo: "(cambiada)", usuarioId: usuarioId ?? null },
  });
}

// Registra crear/editar/borrar una lectura. Usa entidad "medidor" (no un "lectura" nuevo) para
// reutilizar la resolución de nombres que ya existe en routes/historial.ts y routes/auditoria.ts
// — cada periodo es su propio campo ("Lectura 2026-06"), así que crear y luego borrar la misma
// lectura no se pisan entre sí ni se leen como que "no pasó nada" (valorAnterior→valorNuevo).
export async function registrarCambioLectura(
  medidorId: number,
  periodo: Date,
  valorAnterior: string | null,
  valorNuevo: string | null,
  usuarioId?: number
): Promise<void> {
  const etiquetaPeriodo = periodo.toISOString().slice(0, 7);
  await prisma.historialCambio.create({
    data: {
      entidad: "medidor",
      entidadId: medidorId,
      campo: `Lectura ${etiquetaPeriodo}`,
      valorAnterior,
      valorNuevo,
      usuarioId: usuarioId ?? null,
    },
  });
}

// "Snapshot" legible de un Medidor para comparar antes/después. Recibe el registro con las
// relaciones de catálogo incluidas (marcaCat, modeloCat, diametroCat, lote).
export function camposMedidor(m: {
  serial: string | null;
  marcaCat: { nombre: string } | null;
  modeloCat: { nombre: string } | null;
  diametroCat: { valor: string } | null;
  lote: { serialInicial: string; serialFinal: string } | null;
  fechaInstalacion: Date | null;
  fechaFabricacion: Date | null;
  fechaCertificacion: Date | null;
  clase: string | null;
  certificado: string | null;
  lecturaInicial: unknown;
  activo: boolean;
  condicion: string;
  estado: string;
}): Record<string, unknown> {
  return {
    Serial: m.serial,
    Marca: m.marcaCat?.nombre ?? null,
    Modelo: m.modeloCat?.nombre ?? null,
    Diámetro: m.diametroCat?.valor ?? null,
    Lote: m.lote ? `${m.lote.serialInicial}-${m.lote.serialFinal}` : null,
    "Fecha de instalación": m.fechaInstalacion,
    "Fecha de fabricación": m.fechaFabricacion,
    "Fecha de calibración": m.fechaCertificacion,
    Clase: m.clase,
    "N° certificado": m.certificado,
    "Lectura inicial": m.lecturaInicial,
    Activo: m.activo,
    Condición: CONDICION_LABELS[m.condicion] ?? m.condicion,
    Estado: ESTADO_MEDIDOR_LABELS[m.estado] ?? m.estado,
  };
}

// "Snapshot" legible de un Suscriptor. Recibe el registro con barrioCat/estratoCat incluidos.
// `tercero` es OPCIONAL a propósito: solo se incluye cuando el llamador explícitamente cargó la
// relación en ambos lados (antes/después) — ej. al reasignar el titular del predio (ver
// PUT /api/terceros/:id/suscriptores/:suscriptorId). Si un llamador no la incluye en ninguno de
// los dos lados, queda "undefined" en ambos y registrarCambios() no genera una fila falsa; si un
// llamador la incluyera solo de un lado, sí generaría ruido — por eso siempre se agrega en pareja.
export function camposSuscriptor(s: {
  nombre: string;
  codigo: string;
  ruta: string | null;
  identificacion: string | null;
  barrioCat: { nombre: string } | null;
  direccion: string | null;
  direccionComercial: string | null;
  estratoCat: { codigo: string; etiqueta: string } | null;
  estadoFacturacion: string;
  estadoPredio: string;
  tercero?: { nombre: string; numeroDocumento: string | null } | null;
}): Record<string, unknown> {
  const campos: Record<string, unknown> = {
    Nombre: s.nombre,
    NUID: s.codigo,
    Ruta: s.ruta,
    Identificación: s.identificacion,
    Barrio: s.barrioCat?.nombre ?? null,
    Dirección: s.direccion,
    "Dirección comercial": s.direccionComercial,
    Estrato: s.estratoCat ? `${s.estratoCat.codigo} — ${s.estratoCat.etiqueta}` : null,
    "Estado de facturación": ESTADO_FACTURACION_LABELS[s.estadoFacturacion] ?? s.estadoFacturacion,
    "Estado del predio": ESTADO_PREDIO_LABELS[s.estadoPredio] ?? s.estadoPredio,
  };
  if (s.tercero !== undefined) {
    campos["Titular (tercero)"] = s.tercero ? `${s.tercero.nombre}${s.tercero.numeroDocumento ? ` (${s.tercero.numeroDocumento})` : ""}` : null;
  }
  return campos;
}

// "Snapshot" legible de un ItemInventario. Recibe el registro con las relaciones de catálogo
// incluidas (categoriaCat/ubicacionCat/proveedor/ingresadoPor, ver includeCatalogos en
// routes/inventario.ts).
export function camposItemInventario(i: {
  nombre: string;
  categoriaCat: { nombre: string } | null;
  codigo: string | null;
  descripcion: string | null;
  cantidad: number;
  stockMinimo: number | null;
  unidadMedida: string;
  estado: string;
  ubicacionCat: { nombre: string } | null;
  proveedor: { nombre: string } | null;
  fechaCompra: Date | null;
  fechaIngreso: Date | null;
  valor: unknown;
  activo: boolean;
  fotoUrl: string | null;
}): Record<string, unknown> {
  return {
    Nombre: i.nombre,
    Categoría: i.categoriaCat?.nombre ?? null,
    "Código/placa": i.codigo,
    Descripción: i.descripcion,
    Cantidad: i.cantidad,
    "Stock mínimo": i.stockMinimo,
    "Unidad de medida": UNIDAD_ITEM_LABELS[i.unidadMedida] ?? i.unidadMedida,
    Estado: ESTADO_ITEM_LABELS[i.estado] ?? i.estado,
    Ubicación: i.ubicacionCat?.nombre ?? null,
    Proveedor: i.proveedor?.nombre ?? null,
    "Fecha de compra": i.fechaCompra,
    "Fecha de ingreso": i.fechaIngreso,
    Valor: i.valor,
    Activo: i.activo,
    Foto: i.fotoUrl,
  };
}
