-- Seguimiento de entrega de correos (avisos de Brevo) y copia oculta al buzón de PQRS (v1.5.0).
-- Solo agrega columnas/tablas: el código anterior sigue funcionando con este esquema.

-- AlterTable
ALTER TABLE "CorreoSaliente" ADD COLUMN     "abiertoEn" TIMESTAMP(3),
ADD COLUMN     "copiaOculta" TEXT,
ADD COLUMN     "entrega" TEXT,
ADD COLUMN     "entregaDetalle" TEXT,
ADD COLUMN     "entregaEn" TIMESTAMP(3),
ADD COLUMN     "messageId" TEXT;

-- AlterTable
ALTER TABLE "Empresa" ADD COLUMN     "copiaCorreosPqrs" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "tokenEventosCorreo" TEXT;

-- CreateTable
CREATE TABLE "CorreoEvento" (
    "id" SERIAL NOT NULL,
    "correoId" INTEGER NOT NULL,
    "evento" TEXT NOT NULL,
    "destinatario" TEXT NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL,
    "detalle" TEXT,
    "vigente" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CorreoEvento_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CorreoEvento_correoId_idx" ON "CorreoEvento"("correoId");

-- CreateIndex
CREATE UNIQUE INDEX "CorreoEvento_correoId_evento_destinatario_fecha_key" ON "CorreoEvento"("correoId", "evento", "destinatario", "fecha");

-- CreateIndex
CREATE INDEX "CorreoSaliente_messageId_idx" ON "CorreoSaliente"("messageId");

-- AddForeignKey
ALTER TABLE "CorreoEvento" ADD CONSTRAINT "CorreoEvento_correoId_fkey" FOREIGN KEY ("correoId") REFERENCES "CorreoSaliente"("id") ON DELETE CASCADE ON UPDATE CASCADE;
