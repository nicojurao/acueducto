-- Vigencia de los puntos de muestreo: los puntos (y sus NSPM) pueden cambiar de un año a otro.
-- NULL = sin límite por ese lado, así que los puntos existentes quedan vigentes siempre hasta que se les cierre.
ALTER TABLE "PuntoMuestreo" ADD COLUMN "vigenteDesde" DATE,
ADD COLUMN "vigenteHasta" DATE;
