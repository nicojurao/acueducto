-- Código del laboratorio por muestra: el laboratorio que analiza cambió con el tiempo y el archivo del SUI lo pide fila a fila.
-- NULL = se usa el de la configuración, así que las muestras existentes no cambian.
ALTER TABLE "MuestraAgua" ADD COLUMN "codigoLaboratorio" INTEGER;
