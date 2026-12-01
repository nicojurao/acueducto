-- El rol del sistema ("admin") tiene TODOS los permisos: cada migración que crea un permiso se lo da
-- (ver p. ej. 20261124171741_integra_sincronizacion). Dos no lo hicieron:
--   · 20260909165439_documentos_sgc        → documentos_sgc_ver, documentos_sgc_avanzado
--   · 20260715060000_permiso_estado_facturacion → suscriptores_estado_facturacion
-- En ACBUM se asignaron a mano desde Roles, así que no se notó; en una instalación nueva el admin no
-- veía «Documentos SGC» en el menú. Si el admin ya los tiene (ACBUM), no hace nada.
INSERT INTO "RolPermiso" ("rolId", "permisoId")
SELECT r.id, p.id
FROM "Rol" r
CROSS JOIN "Permiso" p
WHERE r."esSistema" = true
  AND p.clave IN ('documentos_sgc_ver', 'documentos_sgc_avanzado', 'suscriptores_estado_facturacion')
ON CONFLICT DO NOTHING;
