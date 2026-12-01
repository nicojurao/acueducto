-- Una instalación NUEVA de Fluvi (otro acueducto, base vacía) heredaba datos propios de ACBUM que
-- sembraron migraciones anteriores: 3 puntos de muestreo de calidad de agua de Mocoa
-- (20261021152315_calidad_agua) y los encabezados de los correos de PQRS, que nombran a ACBUM
-- (20260909140908_pqr_parametrizacion y 20260909142608_pqr_encabezados_por_tipo).
--
-- Se limpian SOLO en una base nueva: la empresa todavía no pasó por el asistente inicial (en una
-- instalación desde cero todas las migraciones corren al primer arranque, antes de que nadie entre)
-- y no hay ningún suscriptor. La base de ACBUM (empresa configurada, miles de suscriptores) no se toca.

DELETE FROM "PuntoMuestreo" p
WHERE p."nspm" IN (117385, 117387, 117389)
  AND NOT EXISTS (SELECT 1 FROM "Empresa" e WHERE e."configuradoEn" IS NOT NULL)
  AND NOT EXISTS (SELECT 1 FROM "Suscriptor")
  AND NOT EXISTS (SELECT 1 FROM "MuestraAgua" m WHERE m."puntoId" = p."id");

UPDATE "PqrConfiguracion" SET
  "encabezadoRadicacion" = CASE WHEN "encabezadoRadicacion" LIKE '%Barrios Unidos de Mocoa%'
    THEN 'Gracias por comunicarte con nosotros. En los próximos días estaremos revisando tu caso.'
    ELSE "encabezadoRadicacion" END,
  "encabezadoRespuesta" = CASE WHEN "encabezadoRespuesta" LIKE '%Barrios Unidos de Mocoa%'
    THEN 'En atención a tu Petición, Queja, Reclamo o Sugerencia, nos permitimos informarte lo siguiente:'
    ELSE "encabezadoRespuesta" END,
  "encabezadoCierre" = CASE WHEN "encabezadoCierre" LIKE '%Barrios Unidos de Mocoa%'
    THEN 'En atención a tu Petición, Queja, Reclamo o Sugerencia, nos permitimos informarte lo siguiente:'
    ELSE "encabezadoCierre" END
WHERE "id" = 1
  AND NOT EXISTS (SELECT 1 FROM "Empresa" e WHERE e."configuradoEn" IS NOT NULL)
  AND NOT EXISTS (SELECT 1 FROM "Suscriptor");
