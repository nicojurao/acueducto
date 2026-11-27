import { Router } from "express";
import { randomBytes } from "node:crypto";
import multer from "multer";
import { prisma } from "../../lib/prisma.js";
import { guardarArchivo, borrarArchivo } from "../../lib/storage.js";
import { invalidarEmpresaCache } from "../../lib/empresaCache.js";

// Configuración de la entidad — pantalla de administración (después del wizard de primer uso, o
// para editar cualquiera de esos datos más adelante). Todo lo demás (correos, PDFs, reporte SUI,
// CORS, dominios públicos) lee de esta misma fila vía lib/empresaCache.ts.
export const empresaRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => cb(null, file.mimetype.startsWith("image/")),
});

// Campos que el formulario (wizard o pestaña) puede mandar — todos opcionales acá porque el
// wizard guarda paso a paso, no todo de una vez.
const CAMPOS_TEXTO = [
  "nit", "nitDv", "nombre", "nombreCorto", "direccion", "sitioWeb", "email", "telefonos",
  "colorMarca", "daneDepartamento", "daneMunicipio", "daneCentroPoblado", "nush", "glnGs1",
  "dominioOperativo", "dominioPqrs", "dominioCalidad", "smtpHost", "smtpUser", "smtpPass", "smtpFrom",
] as const;

empresaRouter.get("/", async (_req, res) => {
  const empresa = await prisma.empresa.findUnique({ where: { id: 1 } });
  res.json(empresa ?? { id: 1 });
});

empresaRouter.put("/", async (req, res) => {
  const datos: Record<string, string | number | boolean | undefined> = {};
  for (const campo of CAMPOS_TEXTO) {
    if (req.body[campo] !== undefined) datos[campo] = String(req.body[campo]).trim();
  }
  if (req.body.smtpPort !== undefined) {
    datos.smtpPort = req.body.smtpPort === "" || req.body.smtpPort === null ? undefined : Number(req.body.smtpPort);
  }
  if (typeof req.body.copiaCorreosPqrs === "boolean") datos.copiaCorreosPqrs = req.body.copiaCorreosPqrs;

  const actualizada = await prisma.empresa.upsert({
    where: { id: 1 },
    create: { id: 1, ...datos },
    update: datos,
  });
  invalidarEmpresaCache();
  res.json(actualizada);
});

// Seguimiento de entrega de correos (avisos de Brevo, ver routes/publico/correoEventos.ts). La clave no
// pasa por el PUT de arriba: solo se genera aquí, al azar, o se borra para desactivar el seguimiento.
async function estadoSeguimiento() {
  const empresa = await prisma.empresa.findUnique({
    where: { id: 1 },
    select: { tokenEventosCorreo: true, dominioPqrs: true, dominioOperativo: true },
  });
  const [ultimo, avisos7Dias] = await Promise.all([
    prisma.correoEvento.findFirst({ orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
    prisma.correoEvento.count({ where: { createdAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } } }),
  ]);
  const clave = empresa?.tokenEventosCorreo ?? null;
  return {
    activo: Boolean(clave),
    ruta: clave ? `/api/publico/correo-eventos/${clave}` : null,
    // Un dominio público (Brevo llama desde internet); si no hay, el panel usa el de la página.
    dominio: empresa?.dominioPqrs || empresa?.dominioOperativo || null,
    ultimoAviso: ultimo?.createdAt ?? null,
    avisos7Dias,
  };
}

empresaRouter.get("/eventos-correo", async (_req, res) => {
  res.json(await estadoSeguimiento());
});

empresaRouter.post("/eventos-correo/clave", async (_req, res) => {
  const clave = randomBytes(24).toString("base64url");
  await prisma.empresa.upsert({ where: { id: 1 }, create: { id: 1, tokenEventosCorreo: clave }, update: { tokenEventosCorreo: clave } });
  invalidarEmpresaCache();
  res.json(await estadoSeguimiento());
});

empresaRouter.delete("/eventos-correo/clave", async (_req, res) => {
  await prisma.empresa.updateMany({ where: { id: 1 }, data: { tokenEventosCorreo: null } });
  invalidarEmpresaCache();
  res.json(await estadoSeguimiento());
});

// Acción separada a propósito: guardar un paso del wizard nunca debe cerrar el wizard por
// accidente — solo esto lo hace, de forma explícita.
empresaRouter.post("/finalizar", async (_req, res) => {
  const actualizada = await prisma.empresa.upsert({
    where: { id: 1 },
    create: { id: 1, configuradoEn: new Date() },
    update: { configuradoEn: new Date() },
  });
  invalidarEmpresaCache();
  res.json(actualizada);
});

empresaRouter.post("/logo", upload.single("logo"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "No se recibió ningún archivo" });

  const existente = await prisma.empresa.findUnique({ where: { id: 1 } });
  const logoRuta = await guardarArchivo("empresa", req.file.buffer, req.file.originalname, req.file.mimetype);
  let actualizada;
  try {
    actualizada = await prisma.empresa.upsert({
      where: { id: 1 },
      create: { id: 1, logoRuta },
      update: { logoRuta },
    });
  } catch (err) {
    await borrarArchivo(logoRuta);
    throw err;
  }
  if (existente?.logoRuta) await borrarArchivo(existente.logoRuta);
  invalidarEmpresaCache();
  res.json(actualizada);
});
