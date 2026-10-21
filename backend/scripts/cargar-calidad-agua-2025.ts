// Carga inicial del histórico 2025 de calidad de agua (21 muestras ya verificadas).
// Uso: npm run cargar-calidad-agua-2025
// Idempotente: se identifica cada muestra por su código; las que ya existen NO se tocan (así volver a
// correrlo no pisa correcciones hechas después desde la pantalla).
import { prisma } from "../src/lib/prisma.js";
import { HISTORICO_2025 } from "../src/lib/calidadAgua/historico2025.js";

async function main() {
  const puntos = await prisma.puntoMuestreo.findMany();
  const puntoPorNspm = new Map(puntos.map((p) => [p.nspm, p.id]));

  let creadas = 0;
  let existentes = 0;
  for (const f of HISTORICO_2025) {
    const puntoId = puntoPorNspm.get(f.nspm);
    if (!puntoId) throw new Error(`No existe el punto de muestreo NSPM ${f.nspm} (¿corriste las migraciones?)`);

    const fecha = new Date(`${f.fecha}T00:00:00.000Z`);
    const previa = await prisma.muestraAgua.findUnique({ where: { codigoMuestra: f.codigo } });
    if (previa) {
      existentes++;
      continue;
    }
    await prisma.muestraAgua.create({
      data: {
        fechaToma: fecha,
        horaToma: f.hora,
        fechaRecepcion: fecha, // en todas las filas la entrega al laboratorio es el mismo día
        codigoMuestra: f.codigo,
        puntoId,
        turbiedad: f.turbiedad,
        ph: f.ph,
        cloroResidual: f.cloro,
        coliformesTotales: f.coliformes,
        eColi: f.eColi,
        irca: f.irca,
        origenDatos: "historico",
        estado: "confirmada",
      },
    });
    creadas++;
  }
  console.log(`Histórico 2025: ${creadas} muestras creadas, ${existentes} ya existían (de ${HISTORICO_2025.length}).`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
