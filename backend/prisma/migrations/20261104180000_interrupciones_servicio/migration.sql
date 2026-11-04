-- NUSH de la entidad (columna `nush` del archivo de suspensiones del servicio del SUI).
ALTER TABLE "Empresa" ADD COLUMN "nush" TEXT NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "InterrupcionServicio" (
    "id" SERIAL NOT NULL,
    "fecha" DATE NOT NULL,
    "tipo" INTEGER NOT NULL,
    "afectados" INTEGER NOT NULL,
    "horas" DECIMAL(4,1) NOT NULL,
    "observaciones" TEXT,
    "idLegado" INTEGER,
    "creadoPorId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InterrupcionServicio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InterrupcionBarrio" (
    "interrupcionId" INTEGER NOT NULL,
    "barrioId" INTEGER NOT NULL,
    "suscriptores" INTEGER NOT NULL,

    CONSTRAINT "InterrupcionBarrio_pkey" PRIMARY KEY ("interrupcionId","barrioId")
);

-- CreateIndex
CREATE UNIQUE INDEX "InterrupcionServicio_idLegado_key" ON "InterrupcionServicio"("idLegado");

-- CreateIndex
CREATE INDEX "InterrupcionServicio_fecha_idx" ON "InterrupcionServicio"("fecha");

-- CreateIndex
CREATE INDEX "InterrupcionBarrio_barrioId_idx" ON "InterrupcionBarrio"("barrioId");

-- AddForeignKey
ALTER TABLE "InterrupcionServicio" ADD CONSTRAINT "InterrupcionServicio_creadoPorId_fkey" FOREIGN KEY ("creadoPorId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InterrupcionBarrio" ADD CONSTRAINT "InterrupcionBarrio_interrupcionId_fkey" FOREIGN KEY ("interrupcionId") REFERENCES "InterrupcionServicio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InterrupcionBarrio" ADD CONSTRAINT "InterrupcionBarrio_barrioId_fkey" FOREIGN KEY ("barrioId") REFERENCES "Barrio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- El módulo que ya existía como "Suspensión del servicio" es la suspensión de UN suscriptor por mora o
-- mutuo acuerdo: se renombra para que no se confunda con las suspensiones del servicio que se reportan
-- al SUI (cortes de agua por barrio), que son el módulo nuevo.
UPDATE "Permiso"
SET "nombre" = 'Suspensión por mora', "descripcion" = 'Ver los avisos y suspensiones por mora o mutuo acuerdo de cada suscriptor'
WHERE "clave" = 'suspensiones_ver';

UPDATE "Permiso"
SET "nombre" = 'Suspensión por mora (avanzado)', "descripcion" = 'Crear avisos, aprobar/ejecutar/reactivar suspensiones por mora o mutuo acuerdo'
WHERE "clave" = 'suspensiones_avanzado';

-- Catálogo de permisos: mismo patrón ver/avanzado que el resto de módulos.
INSERT INTO "Permiso" ("clave", "nombre", "descripcion") VALUES
    ('interrupciones_ver', 'Suspensiones del servicio', 'Ver las suspensiones del servicio de acueducto (cortes de agua) y descargar el archivo del SUI'),
    ('interrupciones_avanzado', 'Suspensiones del servicio (avanzado)', 'Registrar, editar y borrar suspensiones del servicio');

-- Solo el rol admin (esSistema) recibe los permisos nuevos por defecto.
INSERT INTO "RolPermiso" ("rolId", "permisoId")
SELECT r.id, p.id
FROM "Rol" r
CROSS JOIN "Permiso" p
WHERE p.clave IN ('interrupciones_ver', 'interrupciones_avanzado') AND r."esSistema" = true
ON CONFLICT DO NOTHING;
