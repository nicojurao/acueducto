// Carga inicial del histórico de calidad de agua 2022-2025 (106 muestras y los puntos de cada año).
// Uso: npm run cargar-calidad-agua-historico
//
// Idempotente y respetuoso con lo que se haya hecho después desde la pantalla:
//   · puntos: se crean los que falten (por NSPM). En los que ya existen solo se completan la vigencia y el código del
//     INS si están vacíos — nunca se pisa un nombre ni un dato editado a mano.
//   · muestras: se identifican por su código; las que ya existen NO se tocan (salvo completar, en una muestra
//     histórica, el código del laboratorio o el formato/radicado del informe si venían vacíos).
import { prisma } from "../src/lib/prisma.js";
import { CODIGO_LABORATORIO_HISTORICO, HISTORICO, PUNTOS_HISTORICOS } from "../src/lib/calidadAgua/historico.js";

const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

async function main() {
  let puntosCreados = 0;
  let puntosCompletados = 0;
  for (const p of PUNTOS_HISTORICOS) {
    const previo = await prisma.puntoMuestreo.findUnique({ where: { nspm: p.nspm } });
    if (!previo) {
      await prisma.puntoMuestreo.create({
        data: {
          nspm: p.nspm,
          nombre: p.nombre,
          codigoPuntoIns: p.codigoPuntoIns,
          vigenteDesde: dia(p.vigenteDesde),
          vigenteHasta: p.vigenteHasta ? dia(p.vigenteHasta) : null,
          // «activo» = en uso hoy: solo los puntos que siguen vigentes
          activo: p.vigenteHasta === null,
        },
      });
      puntosCreados++;
      continue;
    }
    const completar: Record<string, unknown> = {};
    if (!previo.vigenteDesde) completar.vigenteDesde = dia(p.vigenteDesde);
    if (!previo.vigenteHasta && p.vigenteHasta) completar.vigenteHasta = dia(p.vigenteHasta);
    if (previo.codigoPuntoIns === null && p.codigoPuntoIns !== null) completar.codigoPuntoIns = p.codigoPuntoIns;
    if (Object.keys(completar).length > 0) {
      await prisma.puntoMuestreo.update({ where: { id: previo.id }, data: completar });
      puntosCompletados++;
    }
  }

  const puntos = await prisma.puntoMuestreo.findMany();
  const puntoPorNspm = new Map(puntos.map((p) => [p.nspm, p.id]));

  let creadas = 0;
  let existentes = 0;
  let completadas = 0;
  for (const f of HISTORICO) {
    const puntoId = puntoPorNspm.get(f.nspm);
    if (!puntoId) throw new Error(`No existe el punto de muestreo NSPM ${f.nspm} (¿corriste las migraciones?)`);

    const fecha = dia(f.fecha);
    const laboratorio = f.lab ?? CODIGO_LABORATORIO_HISTORICO;
    const previa = await prisma.muestraAgua.findUnique({ where: { codigoMuestra: f.codigo } });
    if (previa) {
      existentes++;
      if (previa.origenDatos === "historico") {
        const completar: Record<string, unknown> = {};
        if (previa.codigoLaboratorio === null) completar.codigoLaboratorio = laboratorio;
        if (previa.formatoOrigen === null && previa.radicado === null && f.formato) {
          completar.formatoOrigen = f.formato;
          completar.radicado = f.radicado;
        }
        if (Object.keys(completar).length > 0) {
          await prisma.muestraAgua.update({ where: { id: previa.id }, data: completar });
          completadas++;
        }
      }
      continue;
    }
    await prisma.muestraAgua.create({
      data: {
        fechaToma: fecha,
        horaToma: f.hora,
        fechaRecepcion: fecha, // en todas las filas la entrega al laboratorio es el mismo día
        codigoMuestra: f.codigo,
        puntoId,
        // fijo en las históricas: si mañana cambia el laboratorio por defecto, los meses viejos no deben cambiar
        codigoLaboratorio: laboratorio,
        // el informe del que salió (si se tiene): así el mismo PDF subido después se reconoce como duplicado
        formatoOrigen: f.formato,
        radicado: f.radicado,
        turbiedad: f.turbiedad,
        ph: f.ph,
        cloroResidual: f.cloro,
        durezaTotal: f.dureza,
        coliformesTotales: f.coliformes,
        eColi: f.eColi,
        irca: f.irca,
        origenDatos: "historico",
        estado: "confirmada",
      },
    });
    creadas++;
  }
  console.log(`Puntos: ${puntosCreados} creados, ${puntosCompletados} completados (de ${PUNTOS_HISTORICOS.length}).`);
  console.log(
    `Muestras: ${creadas} creadas, ${existentes} ya existían${completadas ? ` (a ${completadas} se les completó el laboratorio o el radicado)` : ""} (de ${HISTORICO.length}).`
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
