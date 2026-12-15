-- Fecha de alta del suscriptor (el día en que el predio se hizo suscriptor), para el informe SUI 51: cuántos
-- suscriptores había abastecidos en cada mes. NULL = «ya existía» desde antes de empezar a usar Fluvi (carga
-- inicial o migración desde otro software, que no trae la fecha real), así que cuenta en todos los meses.
-- Las filas existentes quedan en NULL: la sincronización con Integrasoft llena la fecha real de las altas
-- posteriores a la carga inicial, y «Nuevo suscriptor» la pone en el día del registro.
ALTER TABLE "Suscriptor" ADD COLUMN "fechaAlta" DATE;
