-- Permiso para eliminar una PQR de forma permanente (catálogo en backend/src/lib/permisos.ts).
INSERT INTO "Permiso" ("clave", "nombre", "descripcion") VALUES
    ('pqrs_eliminar', 'PQRS (eliminar)', 'Eliminar una PQR de forma permanente (con sus mensajes y archivos). Solo administradores');

-- Solo el rol admin (esSistema) lo recibe.
INSERT INTO "RolPermiso" ("rolId", "permisoId")
SELECT r.id, p.id
FROM "Rol" r
CROSS JOIN "Permiso" p
WHERE p.clave = 'pqrs_eliminar' AND r."esSistema" = true
ON CONFLICT DO NOTHING;
