-- Sincronización de suscriptores con Integrasoft (ControlBlue): registro de cada corrida y permisos.

-- CreateTable
CREATE TABLE "SincronizacionIntegra" (
    "id" SERIAL NOT NULL,
    "inicio" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "fin" TIMESTAMP(3),
    "origen" TEXT NOT NULL,
    "simulacion" BOOLEAN NOT NULL DEFAULT false,
    "estado" TEXT NOT NULL,
    "leidos" INTEGER NOT NULL DEFAULT 0,
    "creados" INTEGER NOT NULL DEFAULT 0,
    "actualizados" INTEGER NOT NULL DEFAULT 0,
    "sinCambios" INTEGER NOT NULL DEFAULT 0,
    "soloEnFluvi" INTEGER NOT NULL DEFAULT 0,
    "problemas" INTEGER NOT NULL DEFAULT 0,
    "mensaje" TEXT,
    "detalle" JSONB,
    "usuarioNombre" TEXT,

    CONSTRAINT "SincronizacionIntegra_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SincronizacionIntegra_inicio_idx" ON "SincronizacionIntegra"("inicio");

-- El historial distingue los cambios automáticos de la sincronización (sin usuario) de los de un usuario eliminado.
ALTER TABLE "HistorialCambio" ADD COLUMN "origen" TEXT;

-- Permisos nuevos (catálogo en backend/src/lib/permisos.ts).
INSERT INTO "Permiso" ("clave", "nombre", "descripcion") VALUES
    ('integra_ver', 'Integrasoft', 'Ver el estado de la sincronización de suscriptores con Integrasoft y su historial'),
    ('integra_avanzado', 'Integrasoft (avanzado)', 'Sincronizar ahora y simular la sincronización de suscriptores con Integrasoft');

-- Solo el rol admin (esSistema) recibe los permisos nuevos por defecto.
INSERT INTO "RolPermiso" ("rolId", "permisoId")
SELECT r.id, p.id
FROM "Rol" r
CROSS JOIN "Permiso" p
WHERE p.clave IN ('integra_ver', 'integra_avanzado') AND r."esSistema" = true
ON CONFLICT DO NOTHING;
