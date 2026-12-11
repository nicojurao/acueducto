-- Sección «Informes SUI»: los informes que se reportan al SUI se calculan con los datos de Fluvi. El
-- primero es el 51 (Continuidad en la oferta del servicio de acueducto). Permiso propio, de solo
-- lectura (ver y descargar): los informes no escriben nada.
INSERT INTO "Permiso" ("clave", "nombre", "descripcion") VALUES
    ('informes_sui', 'Informes SUI', 'Ver y descargar los informes que se reportan al SUI (por ahora, la continuidad del servicio de acueducto)');

-- Solo el rol admin (esSistema) lo recibe por defecto; los demás roles se asignan desde Panel de administración → Roles.
INSERT INTO "RolPermiso" ("rolId", "permisoId")
SELECT r.id, p.id
FROM "Rol" r
CROSS JOIN "Permiso" p
WHERE p.clave = 'informes_sui' AND r."esSistema" = true
ON CONFLICT DO NOTHING;
