import { prisma } from "../src/lib/prisma.js";

import { esEntidad, limpiar, separar } from "../src/lib/nombres.js";

async function main() {
  const suscriptores = await prisma.suscriptor.findMany({ where: { primerNombre: null } });

  let separados = 0;
  let omitidos = 0;

  for (const s of suscriptores) {
    if (esEntidad(s.nombre)) {
      omitidos++;
      continue;
    }

    const limpio = limpiar(s.nombre);
    const partes = separar(limpio);
    if (!partes) {
      omitidos++;
      continue;
    }

    const [primerNombre, segundoNombre, primerApellido, segundoApellido] = partes;
    await prisma.suscriptor.update({
      where: { id: s.id },
      data: {
        primerNombre: primerNombre || null,
        segundoNombre: segundoNombre || null,
        primerApellido: primerApellido || null,
        segundoApellido: segundoApellido || null,
      },
    });
    separados++;
  }

  console.log(`Nombres separados: ${separados}. Omitidos (entidades o ambiguos): ${omitidos}.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
