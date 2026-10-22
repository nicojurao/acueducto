-- Cargas de PDF de resultados de laboratorio pendientes de revisión (ver CargaPdf en schema.prisma).

-- CreateTable
CREATE TABLE "CargaPdf" (
    "id" SERIAL NOT NULL,
    "archivoUrl" TEXT NOT NULL,
    "nombreOriginal" TEXT NOT NULL,
    "formato" TEXT,
    "metodo" TEXT NOT NULL,
    "extraccion" JSONB NOT NULL,
    "codigoMuestra" TEXT,
    "radicado" TEXT,
    "subidoPorId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CargaPdf_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CargaPdf_codigoMuestra_idx" ON "CargaPdf"("codigoMuestra");

-- AddForeignKey
ALTER TABLE "CargaPdf" ADD CONSTRAINT "CargaPdf_subidoPorId_fkey" FOREIGN KEY ("subidoPorId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;
