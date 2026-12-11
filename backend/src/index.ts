// Debe importarse antes que cualquier router: parchea Express para que un error/rechazo dentro
// de un handler async llegue al middleware de errores de abajo en vez de quedar como una
// "unhandled promise rejection" que tumba TODO el proceso de Node (le pasó una vez a un endpoint
// de inventario: un error de Prisma sin capturar bajó el backend completo para todos los
// usuarios hasta el próximo restart manual). Sin esto, cada handler tendría que envolver su
// propio código en try/catch para no arriesgar la caída del servidor entero.
import "express-async-errors";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import pinoHttp from "pino-http";
import { logger } from "./lib/logger.js";
import { respuestaErrorSubida } from "./lib/uploads.js";
import { suscriptoresRouter } from "./routes/comercial/suscriptores.js";
import { medidoresRouter } from "./routes/comercial/medidores.js";
import { lecturasRouter } from "./routes/comercial/lecturas.js";
import { reportesRouter } from "./routes/comercial/reportes.js";
import { dashboardRouter } from "./routes/comercial/dashboard.js";
import {
  marcasRouter,
  modelosRouter,
  diametrosRouter,
  lotesRouter,
  variantesRouter,
} from "./routes/comercial/catalogos.js";
import { actasRouter } from "./routes/comercial/actas.js";
import { facturacionRouter, bufferCodigoBarras, bufferGs1Lineal, bufferGs1DataMatrix } from "./routes/comercial/facturacion.js";
import { contabilidadRouter } from "./routes/comercial/contabilidad.js";
import { suspensionesRouter } from "./routes/comercial/suspensiones.js";
import { interrupcionesRouter } from "./routes/comercial/interrupciones.js";
import { informesSuiRouter } from "./routes/comercial/informesSui.js";
import { tercerosRouter } from "./routes/comercial/terceros.js";
import { offlineRouter } from "./routes/comercial/offline.js";
import { authRouter } from "./routes/auth/auth.js";
import { pqrsPublicoRouter } from "./routes/publico/pqrs.js";
import { pqrsRouter } from "./routes/comercial/pqrs.js";
import { documentosSgcPublicoRouter } from "./routes/publico/documentosSgc.js";
import { documentosSgcRouter } from "./routes/calidad/documentosSgc.js";
import { calidadAguaRouter } from "./routes/calidad/calidadAgua.js";
import { calidadAguaCargasRouter } from "./routes/calidad/calidadAguaCargas.js";
import { empresaPublicoRouter } from "./routes/publico/empresa.js";
import { correoEventosPublicoRouter } from "./routes/publico/correoEventos.js";
import { empresaRouter } from "./routes/administracion/empresa.js";
import { usuariosRouter } from "./routes/administracion/usuarios.js";
import { rolesRouter } from "./routes/administracion/roles.js";
import { barriosRouter } from "./routes/comercial/barrios.js";
import { estratosRouter } from "./routes/comercial/estratos.js";
import { puntosAforoRouter, aforosRouter, aforosKpisRouter } from "./routes/comercial/aforos.js";
import {
  itemsInventarioRouter,
  prestamosInventarioRouter,
  movimientosInventarioRouter,
  inventarioKpisRouter,
} from "./routes/inventario/inventario.js";
import {
  categoriasInventarioRouter,
  ubicacionesInventarioRouter,
  proveedoresInventarioRouter,
} from "./routes/inventario/catalogosInventario.js";
import { historialRouter } from "./routes/administracion/historial.js";
import { auditoriaRouter } from "./routes/administracion/auditoria.js";
import { adminRouter } from "./routes/administracion/admin.js";
import { requireAuth, requireAuthQuery, requirePermiso, requirePermisoCatalogos, requirePermisoVerAvanzado } from "./middleware/auth.js";
import { limiteApi } from "./middleware/rateLimit.js";
import { leerArchivo } from "./lib/storage.js";
import { obtenerEmpresa } from "./lib/empresaCache.js";
import { iniciarCronSnapshotAlmacenamiento } from "./lib/snapshotAlmacenamiento.js";
import { iniciarCronSnapshotPeriodo } from "./lib/snapshotPeriodo.js";
import { iniciarCronIntegra } from "./lib/integra/sincronizacion.js";
import { iniciarColaCorreos } from "./lib/colaCorreos.js";
import { refrescarMarca } from "./lib/marcaEmpresa.js";
import { integraRouter } from "./routes/administracion/integra.js";

// Dominios desde los que se permite llamar a la API por CORS. Las llamadas normales de la app
// (navegador -> mismo origen -> Vite hace de proxy hacia este backend) no pasan por aquí, así
// que esto es solo una capa extra de defensa por si un token se filtrara y se intentara usar
// desde otro sitio. Se arma en dos partes: un fallback fijo (CORS_ORIGINS por env, o localhost
// para desarrollo) MÁS los dominios que la entidad configuró en el wizard/panel de administración
// (Empresa.dominioOperativo/Pqrs/Calidad) — estos últimos se consultan en caliente en cada
// request (con caché, ver lib/empresaCache.ts) para que un cambio de dominio no exija reiniciar
// el backend.
const origenesFallback = (process.env.CORS_ORIGINS ?? "http://localhost:5173")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

const app = express();
// Detrás de cloudflared el request real llega vía proxy local: sin esto, express-rate-limit
// (y cualquier otra cosa que mire req.ip) vería siempre la IP del proxy en vez de la del
// cliente real, y terminaría limitando a todos los usuarios como si fueran uno solo.
app.set("trust proxy", 1);
// contentSecurityPolicy apagado a propósito: este servidor solo devuelve JSON/archivos, no
// páginas HTML (esas las sirve el frontend por separado) — un CSP acá no protege nada y solo
// puede romper la carga de imágenes/fuentes si algún día se ajusta mal.
app.use(helmet({ contentSecurityPolicy: false }));
app.use(
  cors({
    origin: async (origen, callback) => {
      // Sin header Origin (curl, apps móviles, requests server-a-server) o en la whitelist: ok.
      if (!origen || origenesFallback.includes(origen)) return callback(null, true);
      const empresa = await obtenerEmpresa();
      const origenesEmpresa = [empresa.dominioOperativo, empresa.dominioPqrs, empresa.dominioCalidad]
        .filter(Boolean)
        .map((dominio) => `https://${dominio}`);
      if (origenesEmpresa.includes(origen)) return callback(null, true);
      callback(new Error("Origen no permitido por CORS"));
    },
    // Sin esto, un fetch cross-origin no puede LEER headers de respuesta que no sean los
    // "simples" (Content-Type, etc.) aunque el request en sí esté permitido — el navegador los
    // oculta a JS por defecto. X-Total-Bytes-Aprox es el estimado de tamaño para la barra de
    // progreso de los backups (ver routes/admin.ts).
    exposedHeaders: ["X-Total-Bytes-Aprox"],
  })
);
app.use(express.json());
// Avisos de entrega de Brevo (sin sesión, protegidos por una clave en la URL): van ANTES del registro de
// peticiones para que esa clave no quede en los logs. Ver routes/publico/correoEventos.ts.
app.use("/api/publico/correo-eventos", correoEventosPublicoRouter);
app.use(
  pinoHttp({
    logger,
    // El token de sesión no debe quedar en texto plano en los logs (se filtra al log
    // igual que a cualquier otro almacenamiento, y a diferencia de la contraseña ya sí
    // circula en cada request autenticado).
    redact: ["req.headers.authorization", "req.headers.cookie"],
    autoLogging: { ignore: (req) => req.url === "/api/health" },
  })
);

// Las fotos (actas, lecturas, novedades, perfil de usuario) viven en MinIO, no en disco.
// Requieren sesión igual que el resto de la app — como <img src>/<a href> no pueden mandar
// el header Authorization, requireAuthQuery también acepta el token por ?token= (ver
// frontend/src/api/client.ts, función urlFoto, que es la única forma correcta de armar estas URLs).
app.get("/uploads/*", requireAuthQuery, async (req, res) => {
  try {
    const { stream, size, contentType } = await leerArchivo(req.path);
    res.setHeader("Content-Type", contentType ?? "application/octet-stream");
    res.setHeader("Content-Length", String(size));
    // Sin esto, Cloudflare (delante de la app vía cloudflared) cachea la respuesta en su borde
    // por extensión de archivo (.jpg, .png) sin importar la autenticación, y la sirve tal cual
    // a cualquiera que tenga el link mientras dure la caché — exactamente lo que se quería
    // evitar al exigir el token. "private" además evita que un proxy intermedio la guarde.
    res.setHeader("Cache-Control", "private, no-store, no-cache, must-revalidate");
    stream.on("error", () => res.status(404).end());
    stream.pipe(res);
  } catch {
    res.status(404).json({ error: "Archivo no encontrado" });
  }
});

// Vista previa REAL del código de barras/DataMatrix para el editor de plantillas (con datos de
// muestra, no de una factura real) — así lo que se ve al editar (PlantillaFacturaEditor.tsx,
// <img object-fit: contain>) coincide con lo que sale impreso (pdfFacturaPlantilla, doc.image
// con "fit"), en vez del placeholder rayado de antes que no reflejaba el tamaño real. Va acá,
// antes de requireAuth, con el mismo esquema de /uploads/* (token corto por query, ?token=): un
// <img src> no puede mandar el header Authorization.
app.get("/api/facturacion/plantillas/muestra-codigo", requireAuthQuery, async (req, res) => {
  const campo = String(req.query.campo ?? "");
  // El ancho real del marcador (ver PlantillaFacturaEditor.tsx) — bufferCodigoBarras/bufferGs1Lineal
  // calculan la resolución nativa a partir de ESTE valor, así la vista previa del editor sale con
  // la misma nitidez real que va a imprimir, no genérica.
  const ancho = Number(req.query.ancho) || 120;
  try {
    const buffer =
      campo === "numeroBarras"
        ? await bufferCodigoBarras(123456, ancho)
        : campo === "gs1Lineal"
        ? await bufferGs1Lineal(123456, 100000, ancho)
        : campo === "gs1DataMatrix"
        ? await bufferGs1DataMatrix()
        : null;
    if (!buffer) return res.status(400).json({ error: "Campo inválido" });
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "private, no-store");
    res.send(buffer);
  } catch {
    res.status(500).json({ error: "No se pudo generar la muestra" });
  }
});

app.get("/api/health", (_req, res) => res.json({ ok: true }));
app.use("/api/auth", authRouter);
// Módulos públicos del backend (sin login): el formulario de pqrs.acbum.com.co y la consulta de
// documentos SGC de calidad.acbum.com.co. Van antes de requireAuth a propósito, igual que /api/auth.
app.use("/api/publico/pqrs", pqrsPublicoRouter);
app.use("/api/publico/documentos-sgc", documentosSgcPublicoRouter);
// Identidad de la entidad (nombre, logo, color, dominios) — también sin sesión: la necesita el
// login (antes de autenticarse) y los dos sitios públicos de arriba.
app.use("/api/publico/empresa", empresaPublicoRouter);

// Todo lo demás requiere sesión. El acceso a cada módulo depende de los permisos
// del rol del usuario (ver backend/src/lib/permisos.ts y la pantalla de Roles).
app.use(requireAuth);
app.use(limiteApi);

app.use("/api/suscriptores", suscriptoresRouter);
app.use("/api/barrios", requirePermiso("suscriptores_ver", "suscriptores_avanzado"), barriosRouter);
app.use("/api/estratos", requirePermiso("suscriptores_ver", "suscriptores_avanzado"), estratosRouter);
app.use("/api/medidores", requirePermiso("medidores_ver", "medidores_avanzado"), medidoresRouter);
app.use("/api/lecturas", requirePermiso("lecturas"), lecturasRouter);
// Sin requirePermiso acá a propósito: el filtrado real es por SECCIÓN dentro del handler (ver
// offline.ts), según los permisos concretos de quien pide el snapshot — así alguien con un solo
// permiso (ej. solo "lecturas") igual puede llamarlo y recibe el núcleo que le corresponde, sin
// que closures de otros módulos (facturación, inventario) le lleguen sin tener acceso real a eso.
app.use("/api/offline", offlineRouter);
app.use("/api/reportes", reportesRouter);
app.use("/api/dashboard", requirePermiso("dashboard"), dashboardRouter);
// Permisos por ruta ADENTRO del router (ver/avanzado/pagos difieren por endpoint).
app.use("/api/facturacion", facturacionRouter);
app.use("/api/contabilidad", requirePermiso("contabilidad_ver", "contabilidad_avanzado"), contabilidadRouter);
app.use("/api/suspensiones", requirePermiso("suspensiones_ver", "suspensiones_avanzado"), suspensionesRouter);
app.use("/api/interrupciones", requirePermiso("interrupciones_ver", "interrupciones_avanzado"), interrupcionesRouter);
app.use("/api/informes-sui", requirePermiso("informes_sui"), informesSuiRouter);
app.use("/api/integra", requirePermiso("integra_ver", "integra_avanzado"), integraRouter);
app.use("/api/terceros", requirePermiso("suscriptores_ver", "suscriptores_avanzado", "facturacion_ver", "facturacion_avanzado"), tercerosRouter);
app.use("/api/marcas", requirePermisoCatalogos, marcasRouter);
app.use("/api/modelos", requirePermisoCatalogos, modelosRouter);
app.use("/api/diametros", requirePermisoCatalogos, diametrosRouter);
app.use("/api/lotes", requirePermisoCatalogos, lotesRouter);
app.use("/api/variantes", requirePermisoCatalogos, variantesRouter);
app.use("/api/actas", requirePermisoVerAvanzado("actas_ver", "actas_avanzado"), actasRouter);
app.use("/api/pqrs", requirePermisoVerAvanzado("pqrs_ver", "pqrs_avanzado"), pqrsRouter);
app.use("/api/puntos-aforo", requirePermiso("aforos_ver", "aforos_avanzado"), puntosAforoRouter);
app.use("/api/aforos/kpis", requirePermiso("aforos_ver", "aforos_avanzado"), aforosKpisRouter);
app.use("/api/aforos", requirePermiso("aforos_ver", "aforos_avanzado"), aforosRouter);
app.use("/api/inventario/items", requirePermiso("inventario_ver", "inventario_avanzado"), itemsInventarioRouter);
app.use("/api/inventario/prestamos", requirePermiso("inventario_ver", "inventario_avanzado"), prestamosInventarioRouter);
app.use("/api/inventario/movimientos", requirePermiso("inventario_ver", "inventario_avanzado"), movimientosInventarioRouter);
app.use("/api/inventario/kpis", requirePermiso("inventario_ver", "inventario_avanzado"), inventarioKpisRouter);
app.use("/api/inventario/categorias", requirePermiso("inventario_ver", "inventario_avanzado"), categoriasInventarioRouter);
app.use("/api/inventario/ubicaciones", requirePermiso("inventario_ver", "inventario_avanzado"), ubicacionesInventarioRouter);
app.use("/api/inventario/proveedores", requirePermiso("inventario_ver", "inventario_avanzado"), proveedoresInventarioRouter);
app.use("/api/usuarios", requirePermiso("usuarios"), usuariosRouter);
app.use("/api/roles", requirePermiso("roles"), rolesRouter);
app.use("/api/historial", requirePermiso("historial"), historialRouter);
app.use("/api/auditoria", requirePermiso("auditoria"), auditoriaRouter);
app.use("/api/admin", requirePermiso("admin_panel"), adminRouter);
app.use("/api/admin/empresa", requirePermiso("admin_panel"), empresaRouter);
app.use(
  "/api/documentos-sgc",
  requirePermisoVerAvanzado("documentos_sgc_ver", "documentos_sgc_avanzado"),
  documentosSgcRouter
);
app.use("/api/calidad-agua", requirePermisoVerAvanzado("calidad_agua_ver", "calidad_agua_avanzado"), calidadAguaRouter);
app.use("/api/calidad-agua", requirePermisoVerAvanzado("calidad_agua_ver", "calidad_agua_avanzado"), calidadAguaCargasRouter);

// Red de seguridad final: cualquier error que llegue hasta acá (gracias a "express-async-errors")
// se responde como 500 en vez de dejar caer el proceso completo. Debe ir después de todas las
// rutas — Express identifica el middleware de errores por tener 4 argumentos.
app.use((err: any, req: express.Request, res: express.Response, _next: express.NextFunction) => {
  // Archivo demasiado grande / tipo no permitido / demasiados archivos: es culpa del archivo, no
  // del servidor — se avisa con un mensaje claro (y status 4xx) en vez del 500 genérico.
  const errorSubida = respuestaErrorSubida(err);
  if (errorSubida) {
    (req.log ?? logger).warn({ err: err.message, url: req.url }, "Subida de archivo rechazada");
    if (res.headersSent) return;
    return res.status(errorSubida.status).json({ error: errorSubida.mensaje });
  }
  (req.log ?? logger).error({ err }, "Error no capturado en un handler de ruta");
  if (res.headersSent) return;
  res.status(500).json({ error: "Error interno del servidor" });
});

// Respaldo adicional para lo que quede fuera del ciclo de request de Express (ej. una promesa
// suelta en un setInterval/callback). Solo loguea — no intenta seguir "como si nada" porque el
// estado del proceso podría haber quedado inconsistente, pero al menos no lo tumba en caliente.
process.on("unhandledRejection", (err) => logger.error({ err }, "unhandledRejection"));
process.on("uncaughtException", (err) => logger.error({ err }, "uncaughtException"));

const port = process.env.PORT ? Number(process.env.PORT) : 3001;
app.listen(port, () => {
  logger.info(`Backend escuchando en puerto ${port}`);
});

iniciarCronSnapshotAlmacenamiento(logger);
iniciarCronSnapshotPeriodo(logger);
iniciarCronIntegra(logger);
iniciarColaCorreos(logger);
// Logo y color de la empresa en memoria para los PDF (que se dibujan de forma síncrona).
refrescarMarca().catch((err) => logger.error({ err }, "No se pudo cargar la marca de la empresa"));
