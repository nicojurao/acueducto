// Carga el histórico de suspensiones del servicio desde el volcado SQL de la página anterior.
// Uso: npm run cargar-interrupciones -- <archivo.sql> [--simular]
//
// Solo lee la tabla `suspensiones` del volcado (la de usuarios de esa página no se toca). Idempotente:
// cada fila se identifica por su id de entonces (InterrupcionServicio.idLegado) y las que ya están NO se
// modifican, así que se puede volver a correr sin duplicar ni pisar lo editado después en Fluvi. Con
// --simular solo informa. Si la entidad todavía no tiene NUSH configurado, lo toma del volcado (si todas
// las filas traen el mismo).
import fs from "node:fs";
import { prisma } from "../src/lib/prisma.js";
import { invalidarEmpresaCache } from "../src/lib/empresaCache.js";
import { TIPOS_INTERRUPCION, HORAS_MAXIMAS } from "../src/lib/interrupciones.js";
import { leerVolcadoSuspensiones } from "../src/lib/interrupcionesVolcado.js";

async function main() {
  const args = process.argv.slice(2);
  const simular = args.includes("--simular");
  const archivo = args.find((a) => !a.startsWith("--"));
  if (!archivo || !fs.existsSync(archivo)) {
    console.error("Uso: npm run cargar-interrupciones -- <archivo.sql> [--simular]");
    process.exit(1);
  }

  const filas = leerVolcadoSuspensiones(fs.readFileSync(archivo, "utf-8"));
  const invalidas = filas.filter(
    (f) => !TIPOS_INTERRUPCION.some((t) => t.codigo === f.tipo) || f.afectados < 1 || f.horas <= 0 || f.horas > HORAS_MAXIMAS || Number.isNaN(new Date(f.fecha).getTime())
  );
  if (invalidas.length > 0) {
    console.error("Filas con datos inválidos, no se carga nada:");
    for (const f of invalidas) console.error("  ", JSON.stringify(f));
    process.exit(1);
  }

  const yaCargadas = new Set(
    (await prisma.interrupcionServicio.findMany({ where: { idLegado: { in: filas.map((f) => f.idLegado) } }, select: { idLegado: true } })).map((i) => i.idLegado)
  );
  const nuevas = filas.filter((f) => !yaCargadas.has(f.idLegado));

  console.log(`${simular ? "[simulación] " : ""}Filas en el volcado: ${filas.length} · ya cargadas: ${yaCargadas.size} · por cargar: ${nuevas.length}`);
  const topes = filas.filter((f) => f.horas === 9.9);
  if (topes.length > 0) {
    console.log(
      `Atención: ${topes.length} filas tienen 9.9 horas (ids ${topes.map((f) => f.idLegado).join(", ")}). La página anterior no admitía más de 9.9, así que la duración real pudo ser mayor: revísalas.`
    );
  }

  if (!simular) {
    for (const f of nuevas) {
      await prisma.interrupcionServicio.create({
        data: {
          fecha: new Date(`${f.fecha}T00:00:00.000Z`),
          tipo: f.tipo,
          afectados: f.afectados,
          horas: f.horas,
          observaciones: "Importada de la página anterior de suspensiones",
          idLegado: f.idLegado,
        },
      });
    }
  }

  const nushs = new Set(filas.map((f) => f.nush));
  const empresa = await prisma.empresa.findUnique({ where: { id: 1 } });
  if (nushs.size === 1 && !empresa?.nush) {
    const nush = [...nushs][0];
    console.log(`${simular ? "[simulación] " : ""}La entidad no tenía NUSH: se configura ${nush} (el del volcado).`);
    if (!simular) {
      await prisma.empresa.upsert({ where: { id: 1 }, create: { id: 1, nush }, update: { nush } });
      invalidarEmpresaCache();
    }
  } else if (nushs.size > 1) {
    console.log(`Atención: el volcado trae más de un NUSH (${[...nushs].join(", ")}); no se configuró ninguno.`);
  }

  console.log(simular ? "Simulación terminada, no se guardó nada." : `Cargadas: ${nuevas.length}.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
