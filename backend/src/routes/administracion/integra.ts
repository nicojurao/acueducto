import { Router } from "express";
import { prisma } from "../../lib/prisma.js";
import { requirePermiso } from "../../middleware/auth.js";
import { estadoIntegra, sincronizarSuscriptores, SincronizacionEnCurso } from "../../lib/integra/sincronizacion.js";

// Sincronización de suscriptores con Integrasoft (ControlBlue). Montado en index.ts bajo /api/integra con
// integra_ver o integra_avanzado; sincronizar y simular piden el avanzado. La lógica está en
// lib/integra/ (mapeo.ts = reglas, conexion.ts = lectura de Integrasoft, sincronizacion.ts = aplicar).
export const integraRouter = Router();
const permisoAvanzado = requirePermiso("integra_avanzado");

// Estado: si está configurada, cada cuánto corre, cuándo fue la última revisión y el último cambio.
integraRouter.get("/estado", async (_req, res) => {
  res.json(await estadoIntegra());
});

// Corre una sincronización ahora. Con { simular: true } solo informa qué cambiaría, sin tocar nada.
// Responde con el resumen y el detalle (cambios por suscriptor, altas, solo en Fluvi, problemas).
integraRouter.post("/sincronizar", permisoAvanzado, async (req, res) => {
  const simulacion = req.body?.simular === true;
  const usuario = await prisma.usuario.findUnique({ where: { id: req.usuario!.id }, select: { nombre: true } });
  try {
    res.json(await sincronizarSuscriptores({ origen: "manual", simulacion, usuarioNombre: usuario?.nombre }));
  } catch (err) {
    if (err instanceof SincronizacionEnCurso) return res.status(409).json({ error: err.message });
    throw err;
  }
});

// Historial de corridas guardadas (las manuales, las simulaciones y las automáticas que cambiaron algo
// o fallaron), de la más reciente a la más antigua. Sin el detalle (pesa); ver /corridas/:id.
integraRouter.get("/corridas", async (req, res) => {
  const pagina = Math.max(1, Number(req.query.page) || 1);
  const limite = Math.min(100, Math.max(1, Number(req.query.limit) || 10));
  const [total, data] = await Promise.all([
    prisma.sincronizacionIntegra.count(),
    prisma.sincronizacionIntegra.findMany({
      orderBy: { inicio: "desc" },
      skip: (pagina - 1) * limite,
      take: limite,
      select: {
        id: true,
        inicio: true,
        fin: true,
        origen: true,
        simulacion: true,
        estado: true,
        leidos: true,
        creados: true,
        actualizados: true,
        sinCambios: true,
        soloEnFluvi: true,
        problemas: true,
        mensaje: true,
        usuarioNombre: true,
      },
    }),
  ]);
  res.json({ data, total, page: pagina, limit: limite });
});

integraRouter.get("/corridas/:id", async (req, res) => {
  const corrida = await prisma.sincronizacionIntegra.findUnique({ where: { id: Number(req.params.id) } });
  if (!corrida) return res.status(404).json({ error: "Corrida no encontrada" });
  res.json(corrida);
});
