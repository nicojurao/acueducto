import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PERMISOS } from "./permisos.js";

// Cada permiso que crea una migración tiene que quedar asignado a algún rol en una migración (al
// "admin" como mínimo): dos migraciones viejas crearon permisos sin dárselos a nadie y, en una
// instalación nueva, el admin no veía «Documentos SGC» (ver 20261201120000_admin_permisos_faltantes).
// En ACBUM no se notó porque se asignaron a mano. Esta prueba revisa el texto de las migraciones.

const CARPETA = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../prisma/migrations");

function migraciones(): string[] {
  return readdirSync(CARPETA, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort()
    .map((nombre) => readFileSync(path.join(CARPETA, nombre, "migration.sql"), "utf-8"));
}

// Bloques «INSERT INTO "Tabla" ... ;» de un archivo SQL.
function bloques(sql: string, tabla: string): string[] {
  const re = new RegExp(`INSERT INTO "${tabla}"[\\s\\S]*?;\\s*(?:\\r?\\n|$)`, "g");
  return sql.match(re) ?? [];
}

describe("permisos en las migraciones", () => {
  const creados = new Set<string>();
  const asignados = new Set<string>();
  // En orden: una asignación que no filtra por clave (la primera migración de roles le da al admin
  // «todos los permisos» con un CROSS JOIN) cubre todos los creados HASTA ese momento.
  for (const sql of migraciones()) {
    for (const b of bloques(sql, "Permiso")) {
      for (const m of b.matchAll(/\(\s*'([a-z_]+)'/g)) creados.add(m[1]);
    }
    for (const b of bloques(sql, "RolPermiso")) {
      if (!/clave/.test(b)) creados.forEach((c) => asignados.add(c));
      else for (const c of creados) if (b.includes(`'${c}'`)) asignados.add(c);
    }
  }

  it("encuentra los permisos creados por las migraciones", () => {
    expect(creados.size).toBeGreaterThan(30);
    expect(creados.has("documentos_sgc_ver")).toBe(true);
  });

  it("cada permiso creado se asigna a algún rol en alguna migración", () => {
    const sinAsignar = [...creados].filter((clave) => !asignados.has(clave));
    expect(sinAsignar).toEqual([]);
  });

  it("todos los permisos del catálogo (permisos.ts) los crea alguna migración", () => {
    const faltan = PERMISOS.map((p) => p.clave).filter((clave) => !creados.has(clave));
    expect(faltan).toEqual([]);
  });
});
