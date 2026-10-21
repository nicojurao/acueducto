-- Módulo Calidad de Agua (Res. 2115/2007): muestras, puntos de muestreo, configuración del SUI y exportaciones.

-- CreateTable
CREATE TABLE "PuntoMuestreo" (
    "id" SERIAL NOT NULL,
    "nspm" INTEGER NOT NULL,
    "nombre" TEXT NOT NULL,
    "codigoPuntoIns" INTEGER,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PuntoMuestreo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MuestraAgua" (
    "id" SERIAL NOT NULL,
    "fechaToma" DATE NOT NULL,
    "horaToma" TEXT,
    "fechaRecepcion" DATE,
    "codigoMuestra" TEXT NOT NULL,
    "radicado" TEXT,
    "formatoOrigen" TEXT,
    "puntoId" INTEGER NOT NULL,
    "tomadaPor" TEXT,
    "colorAparente" DECIMAL(8,2),
    "turbiedad" DECIMAL(8,2),
    "ph" DECIMAL(6,2),
    "cloroResidual" DECIMAL(6,2),
    "alcalinidad" DECIMAL(8,2),
    "conductividad" DECIMAL(8,2),
    "durezaTotal" DECIMAL(8,2),
    "hierroTotal" DECIMAL(8,2),
    "cloruros" DECIMAL(8,2),
    "coliformesTotales" DECIMAL(10,2),
    "eColi" DECIMAL(10,2),
    "irca" DECIMAL(7,4),
    "origenDatos" TEXT NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'confirmada',
    "creadoPorId" INTEGER,
    "confirmadoPorId" INTEGER,
    "confirmadoEn" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MuestraAgua_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MuestraArchivo" (
    "id" SERIAL NOT NULL,
    "muestraId" INTEGER NOT NULL,
    "tipo" TEXT NOT NULL,
    "formato" TEXT,
    "archivoUrl" TEXT NOT NULL,
    "nombreOriginal" TEXT NOT NULL,
    "metodoExtraccion" TEXT,
    "extraccion" JSONB,
    "subidoPorId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MuestraArchivo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConfigCalidadAgua" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "codigoLaboratorio" INTEGER NOT NULL DEFAULT 31,
    "tipoMuestra" INTEGER NOT NULL DEFAULT 2,
    "clasificacionMuestra" INTEGER NOT NULL DEFAULT 2,
    "tecnicaColiformes" INTEGER NOT NULL DEFAULT 2,
    "tecnicaEcoli" INTEGER NOT NULL DEFAULT 2,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConfigCalidadAgua_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExportacionSui" (
    "id" SERIAL NOT NULL,
    "anio" INTEGER NOT NULL,
    "mes" INTEGER NOT NULL,
    "nombreArchivo" TEXT NOT NULL,
    "filas" INTEGER NOT NULL,
    "generadaPorId" INTEGER,
    "generadaEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExportacionSui_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PuntoMuestreo_nspm_key" ON "PuntoMuestreo"("nspm");

-- CreateIndex
CREATE UNIQUE INDEX "MuestraAgua_codigoMuestra_key" ON "MuestraAgua"("codigoMuestra");

-- CreateIndex
CREATE INDEX "MuestraAgua_fechaToma_idx" ON "MuestraAgua"("fechaToma");

-- CreateIndex
CREATE INDEX "MuestraAgua_puntoId_fechaToma_idx" ON "MuestraAgua"("puntoId", "fechaToma");

-- CreateIndex
CREATE INDEX "MuestraAgua_estado_idx" ON "MuestraAgua"("estado");

-- CreateIndex
CREATE UNIQUE INDEX "MuestraAgua_formatoOrigen_radicado_key" ON "MuestraAgua"("formatoOrigen", "radicado");

-- CreateIndex
CREATE INDEX "MuestraArchivo_muestraId_idx" ON "MuestraArchivo"("muestraId");

-- CreateIndex
CREATE INDEX "ExportacionSui_anio_mes_idx" ON "ExportacionSui"("anio", "mes");

-- AddForeignKey
ALTER TABLE "MuestraAgua" ADD CONSTRAINT "MuestraAgua_puntoId_fkey" FOREIGN KEY ("puntoId") REFERENCES "PuntoMuestreo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MuestraAgua" ADD CONSTRAINT "MuestraAgua_creadoPorId_fkey" FOREIGN KEY ("creadoPorId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MuestraAgua" ADD CONSTRAINT "MuestraAgua_confirmadoPorId_fkey" FOREIGN KEY ("confirmadoPorId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MuestraArchivo" ADD CONSTRAINT "MuestraArchivo_muestraId_fkey" FOREIGN KEY ("muestraId") REFERENCES "MuestraAgua"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MuestraArchivo" ADD CONSTRAINT "MuestraArchivo_subidoPorId_fkey" FOREIGN KEY ("subidoPorId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExportacionSui" ADD CONSTRAINT "ExportacionSui_generadaPorId_fkey" FOREIGN KEY ("generadaPorId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Configuración por defecto del archivo SUI (una sola fila).
INSERT INTO "ConfigCalidadAgua" ("id", "codigoLaboratorio", "tipoMuestra", "clasificacionMuestra", "tecnicaColiformes", "tecnicaEcoli", "updatedAt")
VALUES (1, 31, 2, 2, 2, 2, CURRENT_TIMESTAMP);

-- Puntos de muestreo de la red de distribución (editables desde la pantalla de Calidad de Agua).
INSERT INTO "PuntoMuestreo" ("nspm", "nombre", "codigoPuntoIns", "activo", "updatedAt") VALUES
    (117385, 'Barrio La Esmeralda – Inicio red de distribución, antigua Cárcel Municipal, grifo externo', 3100, true, CURRENT_TIMESTAMP),
    (117387, 'Barrio Luis Carlos Galán – Instituto Tecnológico del Putumayo, grifo externo', NULL, true, CURRENT_TIMESTAMP),
    (117389, 'Avenida San Francisco – ICBF, grifo externo', 3500, true, CURRENT_TIMESTAMP);

-- Catálogo de permisos: calidad_agua_ver (dashboard, muestras e informes) y calidad_agua_avanzado
-- (cargar, confirmar y editar muestras, puntos, configuración y generar el CSV del SUI) — mismo
-- patrón ver/avanzado que el resto de módulos (ver backend/src/lib/permisos.ts).
INSERT INTO "Permiso" ("clave", "nombre", "descripcion") VALUES
    ('calidad_agua_ver', 'Calidad de agua', 'Ver las muestras, el dashboard del IRCA y los informes de calidad de agua'),
    ('calidad_agua_avanzado', 'Calidad de agua (avanzado)', 'Cargar, confirmar y editar muestras, administrar puntos de muestreo y generar el archivo del SUI');

-- Solo el rol admin (esSistema) recibe los permisos nuevos por defecto.
INSERT INTO "RolPermiso" ("rolId", "permisoId")
SELECT r.id, p.id
FROM "Rol" r
CROSS JOIN "Permiso" p
WHERE p.clave IN ('calidad_agua_ver', 'calidad_agua_avanzado') AND r."esSistema" = true
ON CONFLICT DO NOTHING;
