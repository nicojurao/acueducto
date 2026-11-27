-- Bandeja de salida de correos con reintentos (lib/colaCorreos.ts).
CREATE TABLE "CorreoSaliente" (
    "id" SERIAL NOT NULL,
    "tipo" TEXT NOT NULL,
    "pqrId" INTEGER,
    "destinatario" TEXT NOT NULL,
    "asunto" TEXT NOT NULL,
    "texto" TEXT NOT NULL,
    "html" TEXT NOT NULL,
    "adjuntos" JSONB,
    "estado" TEXT NOT NULL DEFAULT 'pendiente',
    "intentos" INTEGER NOT NULL DEFAULT 0,
    "ultimoError" TEXT,
    "proximoIntento" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "enviadoEn" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CorreoSaliente_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "CorreoSaliente_estado_proximoIntento_idx" ON "CorreoSaliente"("estado", "proximoIntento");
CREATE INDEX "CorreoSaliente_pqrId_idx" ON "CorreoSaliente"("pqrId");

ALTER TABLE "CorreoSaliente" ADD CONSTRAINT "CorreoSaliente_pqrId_fkey" FOREIGN KEY ("pqrId") REFERENCES "Pqr"("id") ON DELETE CASCADE ON UPDATE CASCADE;
