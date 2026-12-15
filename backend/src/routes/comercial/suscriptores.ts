import { Router } from "express";
import multer from "multer";
import { prisma } from "../../lib/prisma.js";
import { requirePermiso } from "../../middleware/auth.js";
import { crearPlantillaImportExport, enviarExcel } from "../../lib/excelBranding.js";
import { registrarCambios, camposSuscriptor } from "../../lib/historial.js";
import { leerLibroDesdeBuffer, hojaAFilas } from "../../lib/xlsxCompat.js";
import { palabrasDeBusqueda } from "../../lib/busquedaTexto.js";
import { idsSuscriptoresPorPalabras } from "../../lib/busquedaSuscriptores.js";
import { validarNuevoSuscriptor } from "../../lib/nuevoSuscriptor.js";
import { fechaDeDia, fechaLegibleDia } from "../../lib/diaCalendario.js";
import { fechaArchivoColombia } from "../../lib/fechaColombia.js";

export const suscriptoresRouter = Router();
const upload = multer({ storage: multer.memoryStorage() });
// Ver/editar básico: lo tiene cualquiera de los dos permisos de suscriptores.
const puedeVer = requirePermiso("suscriptores_ver", "suscriptores_avanzado");
// Importar/exportar/eliminar/editar datos generales: solo el permiso avanzado.
const soloAvanzado = requirePermiso("suscriptores_avanzado");
// Cambiar SOLO el estado de facturación (ej. rol Asistente Coordinador Operativo: no puede
// editar los datos del suscriptor pero sí necesita poder mover su estado de facturación en el
// día a día operativo) — separado del PUT general para no tener que darle "suscriptores_avanzado"
// completo solo por este campo.
const puedeEditarEstadoFacturacion = requirePermiso("suscriptores_avanzado", "suscriptores_estado_facturacion");

suscriptoresRouter.use(puedeVer);

function norm(s: unknown): string {
  return String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toUpperCase();
}

function colIndexContains(headers: string[], ...palabras: string[]): number {
  return headers.findIndex((h) => {
    const n = norm(h);
    return palabras.every((p) => n.includes(p));
  });
}

function valor(row: any[], idx: number): string | undefined {
  if (idx < 0) return undefined;
  const v = row[idx];
  if (v === undefined || v === null || v === "") return undefined;
  return String(v).trim();
}

// El catálogo de estratos vive en la tabla Estrato (editable desde la pestaña Barrios/Estratos).
// Suscriptor.estratoId es una FK real; este resolutor solo se usa para el import/export por Excel,
// donde el archivo sigue trayendo texto libre (código "1" o etiqueta "Bajo - Bajo"/"Bajo-Bajo",
// sin importar tildes/mayúsculas/espacios) que hay que emparejar contra el catálogo para sacar el id.
async function cargarResolutorEstrato() {
  const estratos = await prisma.estrato.findMany();
  const porTexto = new Map<string, (typeof estratos)[number]>();
  for (const e of estratos) {
    porTexto.set(norm(e.codigo).replace(/\s*-\s*/g, "-"), e);
    porTexto.set(norm(e.etiqueta).replace(/\s*-\s*/g, "-"), e);
  }
  function resolver(raw: string | undefined) {
    if (!raw) return undefined;
    return porTexto.get(norm(raw).replace(/\s*-\s*/g, "-"));
  }
  return { resolver };
}

// Sin parámetros, devuelve el listado completo (lo usan los comboboxes de b ú s q u e d a
// y el mapa, que necesitan buscar/filtrar en el cliente). Con `page`, pagina y ordena
// por NUID ascendente (numérico cuando es posible) para que la tabla de la UI no cargue
// miles de filas de una vez.
suscriptoresRouter.get("/", async (req, res) => {
  const { page, limit, q, estadoFacturacion, barrioId, estratoId, estadoPredio, conCotitular } = req.query;
  const palabras = q ? palabrasDeBusqueda(String(q)) : [];

  const filtros: any[] = [];
  if (palabras.length > 0) {
    // Cada palabra debe aparecer en nombre, NUID o ruta, en cualquier orden y sin importar tildes
    // ni mayúsculas (un `contains` de Prisma exige la frase pegada y distingue las tildes): ver
    // lib/busquedaSuscriptores.ts.
    filtros.push({ id: { in: await idsSuscriptoresPorPalabras(palabras, { conRuta: true }) } });
  }
  if (estadoFacturacion) filtros.push({ estadoFacturacion: String(estadoFacturacion) });
  if (barrioId) filtros.push({ barrioId: Number(barrioId) });
  if (estratoId) filtros.push({ estratoId: Number(estratoId) });
  if (estadoPredio) filtros.push({ estadoPredio: String(estadoPredio) });
  // Suscriptores que comparten un medidor (acometida multiusuario): el titular (tiene
  // cotitulares en alguno de sus medidores) o el propio cotitular (cotitularDe no nulo).
  if (conCotitular === "1") {
    filtros.push({
      OR: [{ medidores: { some: { cotitulares: { some: {} } } } }, { cotitularDe: { isNot: null } }],
    });
  }

  const where = filtros.length > 0 ? { AND: filtros } : undefined;
  // Ni el listado paginado ni MapaPage.tsx (el otro consumidor de este endpoint) usan
  // suscriptor.medidores — traerlos acá era una carga completa e innecesaria del catálogo de
  // medidores (con TODOS sus campos) multiplicada por cada uno de los 4000+ suscriptores, en
  // cada página que se pedía. La ficha de un suscriptor puntual (GET /:id) sí los trae.
  const include = { barrioCat: true, estratoCat: true };

  if (page) {
    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.max(1, Number(limit) || 10);
    // Orden por clic en el encabezado de la tabla. "codigo" (NUID, el default) compara numérico
    // cuando ambos lados son números; el resto alfabético. Clave desconocida = cae al default.
    const dirNum = String(req.query.dir) === "desc" ? -1 : 1;
    const dirStr = dirNum === -1 ? "desc" : "asc";
    const sortKey = String(req.query.sort ?? "codigo");

    // "codigo" y "estrato" (NUID y código de estrato: "1".."6","11","12"...) son texto que hay
    // que comparar NUMÉRICO, no alfabético ("10" < "2" alfabéticamente) — eso no lo puede hacer
    // un ORDER BY de Postgres sin un cast por fila, así que para esos dos casos se resuelve el
    // orden en memoria pero SOLO con un select liviano (id + la columna a ordenar, sin el resto
    // de columnas ni relaciones): traer los 4000+ suscriptores COMPLETOS (con barrio/estrato) en
    // cada página pedida —lo que hacía esta ruta antes— tardaba ~250ms por el volumen de datos
    // hidratados aunque solo se fueran a mostrar 10; el select liviano tarda ~20-50ms, y de ahí
    // solo se pide el detalle completo de los 10 ids de la página actual.
    if (sortKey === "codigo" || sortKey === "estrato") {
      const numerico = (a: string, b: string) => {
        const na = Number(a);
        const nb = Number(b);
        if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
        return a.localeCompare(b);
      };
      const liviano =
        sortKey === "codigo"
          ? await prisma.suscriptor.findMany({ where, select: { id: true, codigo: true } })
          : await prisma.suscriptor.findMany({ where, select: { id: true, estratoCat: { select: { codigo: true } } } });
      const claveLiviana = (s: (typeof liviano)[number]) =>
        sortKey === "codigo" ? (s as { codigo: string }).codigo : (s as { estratoCat: { codigo: string } | null }).estratoCat?.codigo ?? "";
      liviano.sort((a, b) => dirNum * numerico(claveLiviana(a), claveLiviana(b)));

      const total = liviano.length;
      const idsPagina = liviano.slice((pageNum - 1) * limitNum, pageNum * limitNum).map((s) => s.id);
      const filas = await prisma.suscriptor.findMany({ where: { id: { in: idsPagina } }, include });
      const filaPorId = new Map(filas.map((f) => [f.id, f]));
      const data = idsPagina.map((id) => filaPorId.get(id)!);
      return res.json({ data, total, page: pageNum, limit: limitNum });
    }

    // El resto de claves son columnas/relaciones de texto simple: orden y paginación reales en
    // la base de datos, sin cargar nada de más.
    const ORDER_BY: Record<string, object> = {
      nombre: { nombre: dirStr },
      ruta: { ruta: dirStr },
      barrio: { barrioCat: { nombre: dirStr } },
      estadoPredio: { estadoPredio: dirStr },
      estadoFacturacion: { estadoFacturacion: dirStr },
    };
    const [total, data] = await Promise.all([
      prisma.suscriptor.count({ where }),
      prisma.suscriptor.findMany({
        where,
        include,
        orderBy: ORDER_BY[sortKey] ?? { codigo: dirStr },
        skip: (pageNum - 1) * limitNum,
        take: limitNum,
      }),
    ]);
    return res.json({ data, total, page: pageNum, limit: limitNum });
  }

  const suscriptores = await prisma.suscriptor.findMany({
    where,
    include,
    orderBy: { nombre: "asc" },
  });
  res.json(suscriptores);
});

// Catálogo de barrios (ver también /api/barrios para el CRUD completo), para poblar el
// filtro de la UI sin traer los 4000+ suscriptores completos.
suscriptoresRouter.get("/barrios", async (_req, res) => {
  const barrios = await prisma.barrio.findMany({ orderBy: { nombre: "asc" } });
  res.json(barrios.map((b) => ({ id: b.id, nombre: b.nombre })));
});

// NUID que propone el formulario de «Nuevo suscriptor»: el NUID numérico más alto + 1 (los que
// tienen letras no cuentan). En una base vacía, 1. Es solo una sugerencia: se puede cambiar, y si
// otro lo toma primero el POST responde que ya existe.
suscriptoresRouter.get("/siguiente-codigo", soloAvanzado, async (_req, res) => {
  const [fila] = await prisma.$queryRaw<{ maximo: bigint | null }[]>`
    SELECT MAX(codigo::bigint) AS maximo FROM "Suscriptor" WHERE codigo ~ '^[0-9]{1,15}$'`;
  res.json({ codigo: String(fila?.maximo != null ? Number(fila.maximo) + 1 : 1) });
});

// Puntos para el Mapa de predios: SOLO lo que se pinta en el marcador/popup (id, NUID, nombre,
// coordenadas) — nada de barrio/estrato/relaciones. El listado completo (GET /) hidrata cada
// suscriptor con todas sus columnas y encima incluye barrioCat/estratoCat, lo que para las 4000+
// filas de esta app tarda ~300-400ms aunque el mapa solo necesite 5 campos; este select liviano
// tarda ~20-40ms (mismo hallazgo que llevó a optimizar la paginación del listado).
suscriptoresRouter.get("/mapa", async (_req, res) => {
  const suscriptores = await prisma.suscriptor.findMany({
    select: { id: true, codigo: true, nombre: true, latitud: true, longitud: true },
  });
  res.json(suscriptores);
});

// Descarga una plantilla .xlsx con los suscriptores ya cargados, en el mismo formato
// de columnas que espera POST /import. Sirve como punto de partida para editar datos
// existentes o agregar filas nuevas (el NUID sigue siendo la clave al volver a subirla).
suscriptoresRouter.get("/export", soloAvanzado, async (req, res) => {
  // Sin "ids" exporta todo el catálogo (uso normal: plantilla de import/export). Con "ids"
  // (coma-separado) exporta solo esos suscriptores — lo usa el botón "Exportar seleccionados"
  // del listado, para no obligar a exportar/filtrar todo cuando solo interesan unas pocas filas.
  const { ids } = req.query;
  const idsFiltro = ids
    ? String(ids)
        .split(",")
        .map(Number)
        .filter((n) => !Number.isNaN(n))
    : undefined;

  const suscriptores = await prisma.suscriptor.findMany({
    where: idsFiltro ? { id: { in: idsFiltro } } : undefined,
    include: { barrioCat: true, estratoCat: true },
  });

  // El NUID es texto en la BD; orderBy de Prisma compararía "10" < "2" como strings.
  // Se ordena numéricamente en memoria (igual que el sort de la tabla de la UI).
  suscriptores.sort((a, b) => {
    const na = Number(a.codigo);
    const nb = Number(b.codigo);
    if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
    return a.codigo.localeCompare(b.codigo);
  });

  const filas = suscriptores.map((s) => ({
    nuid: s.codigo,
    nombre: s.nombre ?? "",
    identificacion: s.identificacion ?? "",
    barrio: s.barrioCat?.nombre ?? "",
    direccion: s.direccion ?? "",
    direccionComercial: s.direccionComercial ?? "",
    ruta: s.ruta ?? "",
    estrato: s.estratoCat?.etiqueta ?? "",
    estadoPredio: s.estadoPredio === "inactivo" ? "Inactivo" : "Activo",
    npn20: s.numeroPredialNacional20 ?? "",
    npn30: s.numeroPredialNacional ?? "",
  }));

  const buffer = await crearPlantillaImportExport(
    "Suscriptores",
    [
      { titulo: "NUID", clave: "nuid", ancho: 14 },
      { titulo: "NOMBRE", clave: "nombre", ancho: 28 },
      { titulo: "IDENTIFICACION", clave: "identificacion", ancho: 16 },
      { titulo: "BARRIO", clave: "barrio", ancho: 18 },
      { titulo: "DIRECCION", clave: "direccion", ancho: 26 },
      { titulo: "DIRECCION COMERCIAL", clave: "direccionComercial", ancho: 26 },
      { titulo: "RUTA", clave: "ruta", ancho: 14 },
      { titulo: "ESTRATO", clave: "estrato", ancho: 14 },
      { titulo: "ESTADO PREDIO", clave: "estadoPredio", ancho: 14 },
      { titulo: "NPN 20 DIGITOS", clave: "npn20", ancho: 22 },
      { titulo: "NPN 30 DIGITOS", clave: "npn30", ancho: 34 },
    ],
    filas
  );
  enviarExcel(res, buffer, "plantilla_suscriptores.xlsx");
});

suscriptoresRouter.get("/:id", async (req, res) => {
  const suscriptor = await prisma.suscriptor.findUnique({
    where: { id: Number(req.params.id) },
    include: {
      medidores: { include: { cotitulares: { include: { suscriptor: true } }, marcaCat: true, modeloCat: true, diametroCat: true, lote: true } },
      cotitularDe: { include: { medidor: { include: { suscriptor: true, cotitulares: { include: { suscriptor: true } } } } } },
      barrioCat: true,
      estratoCat: true,
    },
  });
  if (!suscriptor) return res.status(404).json({ error: "No encontrado" });
  res.json(suscriptor);
});

// Mantiene sincronizado el estado de facturación del suscriptor con la condición física de su
// medidor activo: "inactivo" (etiqueta "Medidor inactivo / dañado") marca el medidor como
// dañado, y al salir de "inactivo" se asume que el medidor quedó bien. Antes eran dos campos
// completamente independientes que se desincronizaban con facilidad.
async function sincronizarCondicionMedidor(suscriptorId: number, estadoFacturacion: string, usuarioId?: number) {
  const medidor = await prisma.medidor.findFirst({ where: { suscriptorId, activo: true } });
  if (!medidor) return;
  const nuevaCondicion = estadoFacturacion === "inactivo" ? "danado" : "bueno";
  if (medidor.condicion === nuevaCondicion) return;
  const actualizado = await prisma.medidor.update({ where: { id: medidor.id }, data: { condicion: nuevaCondicion } });
  await registrarCambios("medidor", medidor.id, { condicion: medidor.condicion }, { condicion: actualizado.condicion }, usuarioId);
}

// Un cotitular no tiene un Medidor propio (Medidor.suscriptorId apunta siempre al titular) pero
// SÍ se le mide y factura consumo real a través del medidor COMPARTIDO — así que para efectos de
// "¿este suscriptor tiene medición activa?" cuenta igual que si fuera su propio medidor. Sin
// esto, un cotitular queda atascado en "sin_medidor" para siempre aunque comparta lectura real
// con el titular (ver Cotitular).
async function tieneMedicionActiva(suscriptorId: number): Promise<boolean> {
  const [propio, comoCotitular] = await Promise.all([
    prisma.medidor.count({ where: { suscriptorId, activo: true } }),
    prisma.cotitular.count({ where: { suscriptorId, medidor: { activo: true } } }),
  ]);
  return propio + comoCotitular > 0;
}

// Reglas de coherencia compartidas entre el PUT general y el PUT acotado de estado de
// facturación: "sin_medidor" implica que no tiene medidor activo, y los estados que requieren
// medición ("instalado_prueba"/"facturando") implican que sí lo tiene (propio o compartido como
// cotitular).
async function validarCoherenciaEstado(
  suscriptorId: number,
  estadoFacturacion: string | undefined,
  estadoPredio: string | undefined
): Promise<string | null> {
  if (estadoPredio === undefined && estadoFacturacion === undefined) return null;
  const tieneMedidorActivo = await tieneMedicionActiva(suscriptorId);

  if (estadoPredio === "inactivo" && tieneMedidorActivo) {
    return "No se puede marcar el predio como inactivo: primero hay que quitarle el medidor asignado.";
  }
  if (estadoFacturacion === "sin_medidor" && tieneMedidorActivo) {
    return 'No se puede poner "Sin medidor": este suscriptor tiene un medidor asignado. Quítaselo primero.';
  }
  if (estadoFacturacion && ["instalado_prueba", "facturando"].includes(estadoFacturacion) && !tieneMedidorActivo) {
    return "No se puede poner ese estado: este suscriptor todavía no tiene un medidor asignado.";
  }
  return null;
}

suscriptoresRouter.put("/:id/estado-facturacion", puedeEditarEstadoFacturacion, async (req, res) => {
  const id = Number(req.params.id);
  const { estadoFacturacion } = req.body;
  if (!estadoFacturacion) return res.status(400).json({ error: "estadoFacturacion es requerido" });

  const errorCoherencia = await validarCoherenciaEstado(id, estadoFacturacion, undefined);
  if (errorCoherencia) return res.status(400).json({ error: errorCoherencia });

  const antes = await prisma.suscriptor.findUnique({ where: { id }, include: { barrioCat: true, estratoCat: true } });
  if (!antes) return res.status(404).json({ error: "No encontrado" });

  const suscriptor = await prisma.suscriptor.update({
    where: { id },
    data: { estadoFacturacion },
    include: { barrioCat: true, estratoCat: true },
  });
  await registrarCambios("suscriptor", suscriptor.id, camposSuscriptor(antes), camposSuscriptor(suscriptor), req.usuario?.id);
  await sincronizarCondicionMedidor(id, estadoFacturacion, req.usuario?.id);
  res.json(suscriptor);
});

// Alta de un suscriptor (predio) desde el formulario «Nuevo suscriptor». Antes solo se podían crear
// por el import de Excel o desde Integrasoft; un acueducto que empieza de cero los registra uno a uno.
// El titular es un Tercero: el elegido (terceroId), el que ya tiene ese documento, o uno nuevo con los
// datos del formulario. Entra como «Sin medidor»: el medidor se le asigna después desde Medidores.
suscriptoresRouter.post("/", soloAvanzado, async (req, res) => {
  const validado = validarNuevoSuscriptor(req.body ?? {});
  if ("error" in validado) return res.status(400).json({ error: validado.error });
  const d = validado.datos;

  const [existente, barrio, estrato] = await Promise.all([
    prisma.suscriptor.findUnique({ where: { codigo: d.codigo }, select: { nombre: true } }),
    d.barrioId ? prisma.barrio.findUnique({ where: { id: d.barrioId } }) : null,
    d.estratoId ? prisma.estrato.findUnique({ where: { id: d.estratoId } }) : null,
  ]);
  if (existente) return res.status(400).json({ error: `Ya existe un suscriptor con el NUID ${d.codigo} (${existente.nombre}).` });
  if (d.barrioId && !barrio) return res.status(400).json({ error: "El barrio elegido no existe en el catálogo." });
  if (d.estratoId && !estrato) return res.status(400).json({ error: "El estrato elegido no existe en el catálogo." });

  let tercero = null;
  if (d.terceroId) {
    tercero = await prisma.tercero.findUnique({ where: { id: d.terceroId } });
    if (!tercero) return res.status(400).json({ error: "El titular elegido ya no existe." });
  } else if (d.numeroDocumento) {
    tercero = await prisma.tercero.findUnique({ where: { numeroDocumento: d.numeroDocumento } });
  }
  // Con un titular ya registrado, el predio queda con SU nombre (el del tercero), no con lo escrito.
  const nombre = tercero?.nombre ?? d.nombre;
  if (!nombre) return res.status(400).json({ error: "Falta el nombre del titular." });

  // Un suscriptor creado con el formulario es un alta de HOY (día de Colombia): cuenta en el informe SUI 51 desde este mes.
  const diaAlta = fechaArchivoColombia();

  try {
    const creado = await prisma.$transaction(async (tx) => {
      const titular =
        tercero ??
        (await tx.tercero.create({
          data: {
            tipoDocumento: d.tipoDocumento,
            numeroDocumento: d.numeroDocumento,
            nombre,
            telefono: d.telefono,
            email: d.email,
          },
        }));
      return tx.suscriptor.create({
        data: {
          codigo: d.codigo,
          nombre,
          identificacion: titular.numeroDocumento,
          terceroId: titular.id,
          direccion: d.direccion,
          barrioId: d.barrioId,
          estratoId: d.estratoId,
          ruta: d.ruta,
          tieneAcueducto: d.tieneAcueducto,
          tieneAlcantarillado: d.tieneAlcantarillado,
          numeroPredialNacional: d.numeroPredialNacional,
          fechaAlta: fechaDeDia(diaAlta),
        },
        include: { barrioCat: true, estratoCat: true, tercero: true },
      });
    });
    // En el Historial de cambios: quién lo creó y con qué datos (cada campo «— → valor»).
    await registrarCambios(
      "suscriptor",
      creado.id,
      {},
      { Registro: "Creado con el formulario «Nuevo suscriptor»", ...camposSuscriptor(creado), "Fecha de alta": fechaLegibleDia(diaAlta) },
      req.usuario?.id
    );
    res.status(201).json(creado);
  } catch (err: any) {
    // Dos personas creando a la vez el mismo NUID o el mismo documento: gana la primera.
    if (err?.code === "P2002") {
      const campos = String(err?.meta?.target ?? "");
      return res.status(400).json({
        error: campos.includes("numeroDocumento")
          ? "Ya existe un tercero con ese número de documento. Vuelve a escribirlo para tomarlo como titular."
          : `Ya existe un suscriptor con el NUID ${d.codigo}.`,
      });
    }
    throw err;
  }
});

suscriptoresRouter.put("/:id", soloAvanzado, async (req, res) => {
  const {
    nombre,
    codigo,
    ruta,
    identificacion,
    barrioId,
    direccion,
    direccionComercial,
    estratoId,
    latitud,
    longitud,
    estadoFacturacion,
    estadoPredio,
    tieneAcueducto,
    tieneAlcantarillado,
    consumoPredeterminadoM3,
    consumoPredeterminadoAlcantarilladoM3,
    condicionPropiedadPredioIgac,
    numeroPredialNacional20,
    numeroPredialNacional,
  } = req.body;

  if (estadoPredio !== undefined && !["activo", "inactivo"].includes(estadoPredio)) {
    return res.status(400).json({ error: "estadoPredio inválido" });
  }

  // El Número Predial Nacional del IGAC es un código de exactamente 30 dígitos desde 2014
  // (reemplazó al código catastral anterior, de longitud variable por municipio). Se valida acá
  // en vez de en la BD porque el histórico importado puede traer predios sin este dato todavía.
  if (numeroPredialNacional && !/^\d{30}$/.test(String(numeroPredialNacional).trim())) {
    return res.status(400).json({ error: "El Número Predial Nacional debe tener exactamente 30 dígitos" });
  }
  // Código catastral clásico (pre-2014), de 20 dígitos, vigente en paralelo al NPN de 30 en
  // registros históricos — ver el comentario del campo en schema.prisma.
  if (numeroPredialNacional20 && !/^\d{20}$/.test(String(numeroPredialNacional20).trim())) {
    return res.status(400).json({ error: "El NPN de 20 dígitos debe tener exactamente 20 dígitos" });
  }

  // El consumo predeterminado (acueducto o alcantarillado) solo tiene sentido para un
  // suscriptor SIN lectura real (sin_medidor / instalado_prueba): si ya factura por medición,
  // su consumo lo da la lectura del medidor, no un valor fijo — no se le deja escribir uno.
  if (consumoPredeterminadoM3 !== undefined || consumoPredeterminadoAlcantarilladoM3 !== undefined) {
    const estadoActual =
      estadoFacturacion ??
      (await prisma.suscriptor.findUnique({ where: { id: Number(req.params.id) }, select: { estadoFacturacion: true } }))
        ?.estadoFacturacion;
    if (estadoActual === "facturando") {
      return res.status(400).json({
        error: "Este suscriptor factura por medición: su consumo lo da la lectura del medidor, no se le puede fijar un consumo predeterminado.",
      });
    }
  }

  if (estadoPredio === "inactivo" || estadoFacturacion !== undefined) {
    const tieneMedidorActivo = await tieneMedicionActiva(Number(req.params.id));

    if (estadoPredio === "inactivo" && tieneMedidorActivo) {
      return res.status(400).json({
        error: "No se puede marcar el predio como inactivo: primero hay que quitarle el medidor asignado.",
      });
    }

    // El estado de facturación tiene que ser coherente con si el suscriptor de verdad
    // tiene un medidor asignado: "sin_medidor" implica que no lo tiene, y los estados que
    // requieren medición implican que sí.
    if (estadoFacturacion === "sin_medidor" && tieneMedidorActivo) {
      return res.status(400).json({
        error: "No se puede poner \"Sin medidor\": este suscriptor tiene un medidor asignado. Quítaselo primero.",
      });
    }
    if (["instalado_prueba", "facturando"].includes(estadoFacturacion) && !tieneMedidorActivo) {
      return res.status(400).json({
        error: "No se puede poner ese estado: este suscriptor todavía no tiene un medidor asignado.",
      });
    }
  }

  const antes = await prisma.suscriptor.findUnique({
    where: { id: Number(req.params.id) },
    include: { barrioCat: true, estratoCat: true },
  });
  if (!antes) return res.status(404).json({ error: "No encontrado" });

  // undefined = no tocar el campo; "" o null = limpiar la relación; número = enlazar ese id
  const [barrioCat, estratoCat] = await Promise.all([
    barrioId ? prisma.barrio.findUnique({ where: { id: Number(barrioId) } }) : null,
    estratoId ? prisma.estrato.findUnique({ where: { id: Number(estratoId) } }) : null,
  ]);
  if (barrioId && !barrioCat) return res.status(400).json({ error: "El barrio indicado no existe en el catálogo" });
  if (estratoId && !estratoCat) return res.status(400).json({ error: "El estrato indicado no existe en el catálogo" });

  const suscriptor = await prisma.suscriptor.update({
    where: { id: Number(req.params.id) },
    data: {
      nombre,
      codigo,
      ruta,
      identificacion,
      barrioId: barrioId !== undefined ? barrioCat?.id ?? null : undefined,
      direccion,
      direccionComercial,
      estratoId: estratoId !== undefined ? estratoCat?.id ?? null : undefined,
      latitud,
      longitud,
      estadoFacturacion,
      estadoPredio,
      tieneAcueducto: tieneAcueducto === undefined ? undefined : Boolean(tieneAcueducto),
      tieneAlcantarillado: tieneAlcantarillado === undefined ? undefined : Boolean(tieneAlcantarillado),
      consumoPredeterminadoM3: consumoPredeterminadoM3 === undefined ? undefined : Number(consumoPredeterminadoM3),
      consumoPredeterminadoAlcantarilladoM3:
        consumoPredeterminadoAlcantarilladoM3 === undefined ? undefined : Number(consumoPredeterminadoAlcantarilladoM3),
      condicionPropiedadPredioIgac,
      numeroPredialNacional20: numeroPredialNacional20 === undefined ? undefined : String(numeroPredialNacional20).trim() || null,
      numeroPredialNacional: numeroPredialNacional === undefined ? undefined : String(numeroPredialNacional).trim() || null,
    },
    include: { barrioCat: true, estratoCat: true },
  });

  await registrarCambios("suscriptor", suscriptor.id, camposSuscriptor(antes), camposSuscriptor(suscriptor), req.usuario?.id);
  if (estadoFacturacion !== undefined) {
    await sincronizarCondicionMedidor(suscriptor.id, estadoFacturacion, req.usuario?.id);
  }

  res.json(suscriptor);
});

// Importa/actualiza suscriptores desde un Excel. La clave siempre es el NUID:
// si el NUID ya existe se actualizan solo los campos que vengan llenos en la fila,
// si no existe se crea un suscriptor nuevo con lo que traiga la fila.
// Sirve para cargas masivas; uno a uno se crean con el formulario (POST /, arriba).

// Valida el archivo ANTES de importarlo de verdad (no escribe nada en la base). Por ahora solo
// chequea que el NUID venga lleno y que el BARRIO (si viene) coincida con el catálogo existente
// (comparación sin tildes/mayúsculas). Si hay filas con problemas, arma un Excel igual al subido
// con una columna OBSERVACIONES al final para que el usuario corrija y vuelva a subir.
suscriptoresRouter.post("/import/validar", soloAvanzado, upload.single("archivo"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "Falta el archivo (campo 'archivo')" });

  const wb = await leerLibroDesdeBuffer(req.file.buffer);
  const sheet = wb.worksheets[0];
  const rows: any[][] = hojaAFilas(sheet);
  if (rows.length === 0) return res.status(400).json({ error: "El archivo está vacío" });

  const headers = rows[0].map((h) => String(h ?? ""));
  const iCodigo = (() => {
    const i = colIndexContains(headers, "NUID");
    return i >= 0 ? i : colIndexContains(headers, "CODIGO");
  })();
  const iBarrio = colIndexContains(headers, "BARRIO");
  const iEstrato = colIndexContains(headers, "ESTRATO");
  const iEstadoPredio = colIndexContains(headers, "ESTADO", "PREDIO");

  if (iCodigo < 0) return res.status(400).json({ error: "El archivo no tiene columna de NUID" });

  const [barriosCatalogo, { resolver: resolverEstrato }] = await Promise.all([
    prisma.barrio.findMany(),
    cargarResolutorEstrato(),
  ]);
  const barriosValidos = new Set(barriosCatalogo.map((b) => norm(b.nombre)));

  const filas = rows.slice(1);
  const nuidsVistos = new Set<string>();
  let filasConProblemas = 0;

  const observacionesPorFila = filas.map((row) => {
    const problemas: string[] = [];
    const codigo = valor(row, iCodigo);
    const barrio = valor(row, iBarrio);
    const estrato = valor(row, iEstrato);
    const estadoPredio = valor(row, iEstadoPredio);

    if (!codigo) {
      problemas.push("Falta el NUID");
    } else if (nuidsVistos.has(codigo)) {
      problemas.push("NUID repetido en el archivo");
    } else {
      nuidsVistos.add(codigo);
    }

    if (barrio && !barriosValidos.has(norm(barrio))) {
      problemas.push(`El barrio "${barrio}" no coincide con ningún barrio del catálogo`);
    }

    if (estrato && !resolverEstrato(estrato)) {
      problemas.push(`El estrato "${estrato}" no existe en el catálogo`);
    }

    if (estadoPredio && !["1", "0", "ACTIVO", "INACTIVO"].includes(norm(estadoPredio))) {
      problemas.push(`El estado predio "${estadoPredio}" no es válido (usa Activo/Inactivo o 1/0)`);
    }

    if (problemas.length > 0) filasConProblemas++;
    return problemas.join(" | ");
  });

  const totalFilas = filas.length;

  if (filasConProblemas === 0) {
    return res.json({ ok: true, totalFilas, filasConProblemas: 0 });
  }

  const columnas = headers.map((h, i) => ({ titulo: h || `Columna ${i + 1}`, clave: `c${i}`, ancho: 18 }));
  columnas.push({ titulo: "OBSERVACIONES", clave: "observaciones", ancho: 45 });

  const filasSalida = filas.map((row, idx) => {
    const obj: Record<string, unknown> = {};
    headers.forEach((_, i) => {
      obj[`c${i}`] = row[i] ?? "";
    });
    obj.observaciones = observacionesPorFila[idx];
    return obj;
  });

  const buffer = await crearPlantillaImportExport("Suscriptores", columnas, filasSalida);

  res.json({
    ok: false,
    totalFilas,
    filasConProblemas,
    reporteBase64: buffer.toString("base64"),
  });
});

suscriptoresRouter.post("/import", soloAvanzado, upload.single("archivo"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "Falta el archivo (campo 'archivo')" });

  const wb = await leerLibroDesdeBuffer(req.file.buffer);
  const sheet = wb.worksheets[0];
  const rows: any[][] = hojaAFilas(sheet);
  if (rows.length === 0) return res.status(400).json({ error: "El archivo está vacío" });

  const headers = rows[0].map((h) => String(h ?? ""));
  // Acepta "NUID" (nombre actual de la columna) o "CODIGO" (plantillas antiguas)
  const iCodigo = (() => {
    const i = colIndexContains(headers, "NUID");
    return i >= 0 ? i : colIndexContains(headers, "CODIGO");
  })();
  const iNombre = colIndexContains(headers, "NOMBRE");
  const iIdentificacion = colIndexContains(headers, "IDENTIFICACION");
  const iBarrio = colIndexContains(headers, "BARRIO");
  const iDireccionComercial = colIndexContains(headers, "DIRECCION", "COMERCIAL");
  const iDireccion = headers.findIndex(
    (h, idx) => norm(h).includes("DIRECCION") && !norm(h).includes("COMERCIAL") && idx !== iDireccionComercial
  );
  const iRuta = colIndexContains(headers, "RUTA");
  const iEstadoPredio = colIndexContains(headers, "ESTADO", "PREDIO");
  const iEstrato = colIndexContains(headers, "ESTRATO");
  const iNpn20 = colIndexContains(headers, "NPN", "20");
  const iNpn30 = colIndexContains(headers, "NPN", "30");

  if (iCodigo < 0) return res.status(400).json({ error: "El archivo no tiene columna de NUID" });

  // Solo reconoce Activo/Inactivo (o 1/0): antes cualquier texto que no empezara con "INACTIV"
  // se tomaba como "activo" por defecto, así que un valor mal escrito (ej. "3") se colaba como
  // activo sin avisar. Ahora un valor no reconocido se ignora (undefined) y se marca en el reporte.
  function normalizarEstadoPredio(raw: string | undefined): "activo" | "inactivo" | undefined {
    if (!raw) return undefined;
    const n = norm(raw);
    if (n === "1" || n === "ACTIVO") return "activo";
    if (n === "0" || n === "INACTIVO") return "inactivo";
    return undefined;
  }

  let creados = 0;
  let actualizados = 0;
  let omitidos = 0;

  const filas = rows.slice(1);
  const codigos = [...new Set(filas.map((row) => valor(row, iCodigo)).filter((c): c is string => !!c))];

  const suscriptoresExistentes = await prisma.suscriptor.findMany({ where: { codigo: { in: codigos } } });
  const suscriptorPorCodigo = new Map(suscriptoresExistentes.map((s) => [s.codigo, s]));

  // Los catálogos de barrios y estratos NO se tocan desde este import: solo se usan si el valor
  // de la fila coincide (sin tildes/mayúsculas) con uno ya creado. Si no coincide, la fila se
  // importa igual pero sin tocar ese campo, y queda marcada en el reporte para corregirla a mano.
  const [barriosCatalogo, { resolver: resolverEstrato }] = await Promise.all([
    prisma.barrio.findMany(),
    cargarResolutorEstrato(),
  ]);
  const barrioPorNorm = new Map(barriosCatalogo.map((b) => [norm(b.nombre), b]));

  const medidoresActivos = await prisma.medidor.groupBy({
    by: ["suscriptorId"],
    where: { suscriptorId: { in: suscriptoresExistentes.map((s) => s.id) }, activo: true },
    _count: { _all: true },
  });
  const medidorActivoPorSuscriptor = new Map(medidoresActivos.map((m) => [m.suscriptorId, m._count._all]));

  // Cada fila con identificación (cédula/NIT) se asocia a un Tercero: si ya existe uno con ese
  // numeroDocumento se enlaza (así dos NUID de la misma persona —varios predios— quedan bajo el
  // mismo Tercero), si no existe se crea uno nuevo. El mapa arranca con lo que ya hay en la BD y
  // se completa sobre la marcha con lo creado en ESTA importación, para que dos filas seguidas
  // con la misma cédula compartan el Tercero recién creado en vez de duplicarlo.
  const identificaciones = [
    ...new Set(filas.map((row) => valor(row, iIdentificacion)?.trim()).filter((v): v is string => !!v)),
  ];
  const tercerosExistentes = identificaciones.length
    ? await prisma.tercero.findMany({ where: { numeroDocumento: { in: identificaciones } } })
    : [];
  const terceroPorDocumento = new Map(tercerosExistentes.map((t) => [t.numeroDocumento!, t.id]));

  const observacionesPorFila: string[] = [];

  for (const row of filas) {
    const codigo = valor(row, iCodigo);
    if (!codigo) {
      omitidos++;
      observacionesPorFila.push("Omitido: falta el NUID");
      continue;
    }

    const nombre = valor(row, iNombre);
    const identificacion = valor(row, iIdentificacion);
    const barrioArchivo = valor(row, iBarrio);
    const direccion = valor(row, iDireccion);
    const direccionComercial = valor(row, iDireccionComercial);
    const ruta = valor(row, iRuta);
    const estratoArchivo = valor(row, iEstrato);
    const estadoPredioArchivo = valor(row, iEstadoPredio);
    const estadoPredio = normalizarEstadoPredio(estadoPredioArchivo);
    const npn20Archivo = valor(row, iNpn20);
    const npn30Archivo = valor(row, iNpn30);

    const observaciones: string[] = [];
    if (estadoPredioArchivo && !estadoPredio) {
      observaciones.push(`Estado predio "${estadoPredioArchivo}" no es válido (usa Activo/Inactivo o 1/0): no se cambió`);
    }
    if (npn20Archivo && !/^\d{20}$/.test(npn20Archivo.trim())) {
      observaciones.push(`NPN 20 dígitos "${npn20Archivo}" no tiene 20 dígitos: no se cambió`);
    }
    if (npn30Archivo && !/^\d{30}$/.test(npn30Archivo.trim())) {
      observaciones.push(`NPN 30 dígitos "${npn30Archivo}" no tiene 30 dígitos: no se cambió`);
    }
    const numeroPredialNacional20 = npn20Archivo && /^\d{20}$/.test(npn20Archivo.trim()) ? npn20Archivo.trim() : undefined;
    const numeroPredialNacional = npn30Archivo && /^\d{30}$/.test(npn30Archivo.trim()) ? npn30Archivo.trim() : undefined;
    let barrioId: number | undefined;
    if (barrioArchivo) {
      const barrioCat = barrioPorNorm.get(norm(barrioArchivo));
      if (barrioCat) {
        barrioId = barrioCat.id;
      } else {
        observaciones.push(`Barrio "${barrioArchivo}" no existe en el catálogo: no se asignó`);
      }
    }

    let estratoId: number | undefined;
    if (estratoArchivo) {
      const resuelto = resolverEstrato(estratoArchivo);
      if (resuelto) {
        estratoId = resuelto.id;
      } else {
        observaciones.push(`Estrato "${estratoArchivo}" no existe en el catálogo: no se asignó`);
      }
    }

    const existente = suscriptorPorCodigo.get(codigo);

    // Resuelve el Tercero de esta fila por cédula/NIT, si trae una y todavía no tiene uno
    // asignado — si el suscriptor ya existía y ya tenía un Tercero, ese vínculo NO se toca
    // (podría ser un tercero distinto asignado a mano, ej. el predio quedó a nombre de otra
    // persona). Reutiliza el mismo Tercero para dos filas seguidas con la misma cédula (varios
    // predios de una misma persona) en vez de crear uno duplicado por cada NUID.
    let terceroId: number | undefined;
    if (identificacion && !existente?.terceroId) {
      const yaAsignado = terceroPorDocumento.get(identificacion);
      if (yaAsignado) {
        terceroId = yaAsignado;
      } else {
        const nuevoTercero = await prisma.tercero.create({
          data: { numeroDocumento: identificacion, nombre: nombre ?? existente?.nombre ?? `Suscriptor ${codigo}` },
        });
        terceroPorDocumento.set(identificacion, nuevoTercero.id);
        terceroId = nuevoTercero.id;
        observaciones.push(`Tercero nuevo creado (cédula/NIT ${identificacion})`);
      }
    }

    if (existente) {
      // Un predio inactivo no puede tener medidor: si la fila lo marca inactivo pero el
      // suscriptor ya tiene uno asignado, se ignora ese cambio puntual (el resto de la fila
      // sí se aplica) en vez de tumbar toda la importación con un error.
      const medidorActivo =
        estadoPredio === "inactivo" ? medidorActivoPorSuscriptor.get(existente.id) ?? 0 : 0;
      if (estadoPredio === "inactivo" && medidorActivo > 0) {
        observaciones.push("No se marcó como inactivo: el suscriptor todavía tiene un medidor asignado");
      }

      await prisma.suscriptor.update({
        where: { codigo },
        data: {
          nombre: nombre ?? undefined,
          identificacion: identificacion ?? undefined,
          barrioId: barrioId ?? undefined,
          direccion: direccion ?? undefined,
          direccionComercial: direccionComercial ?? undefined,
          ruta: ruta ?? undefined,
          estratoId: estratoId ?? undefined,
          estadoPredio: medidorActivo > 0 ? undefined : estadoPredio,
          terceroId,
          numeroPredialNacional20,
          numeroPredialNacional,
        },
      });
      actualizados++;
      observacionesPorFila.push(observaciones.length > 0 ? `Actualizado. ${observaciones.join(" | ")}` : "Actualizado correctamente");
    } else {
      if (!nombre) {
        omitidos++;
        observacionesPorFila.push("Omitido: es un NUID nuevo pero no trae nombre");
        continue;
      }
      const creado = await prisma.suscriptor.create({
        data: {
          codigo,
          nombre,
          identificacion,
          barrioId: barrioId ?? null,
          direccion,
          direccionComercial,
          ruta,
          estratoId: estratoId ?? null,
          estadoPredio: estadoPredio ?? "activo",
          terceroId,
          numeroPredialNacional20,
          numeroPredialNacional,
        },
      });
      suscriptorPorCodigo.set(codigo, creado);
      creados++;
      observacionesPorFila.push(observaciones.length > 0 ? `Creado. ${observaciones.join(" | ")}` : "Creado correctamente");
    }
  }

  const columnas = headers.map((h, i) => ({ titulo: h || `Columna ${i + 1}`, clave: `c${i}`, ancho: 18 }));
  columnas.push({ titulo: "OBSERVACIONES", clave: "observaciones", ancho: 45 });
  const filasReporte = filas.map((row, idx) => {
    const obj: Record<string, unknown> = {};
    headers.forEach((_, i) => {
      obj[`c${i}`] = row[i] ?? "";
    });
    obj.observaciones = observacionesPorFila[idx];
    return obj;
  });
  const reporteBuffer = await crearPlantillaImportExport("Suscriptores", columnas, filasReporte);

  res.json({ creados, actualizados, omitidos, reporteBase64: reporteBuffer.toString("base64") });
});

suscriptoresRouter.delete("/:id", soloAvanzado, async (req, res) => {
  await prisma.suscriptor.delete({ where: { id: Number(req.params.id) } });
  res.status(204).send();
});
