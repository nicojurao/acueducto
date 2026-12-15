// Días de calendario («AAAA-MM-DD») y su conversión a las columnas DATE de la base, que Prisma entrega y recibe
// como un Date a medianoche UTC. Trabajar con el texto «AAAA-MM-DD» evita que una zona horaria corra el día.

// «AAAA-MM-DD» de una fecha guardada como DATE (medianoche UTC).
export function diaDeFecha(f: Date | null | undefined): string | null {
  return f ? f.toISOString().slice(0, 10) : null;
}

// «AAAA-MM-DD» -> Date a medianoche UTC, como se guardan las columnas DATE.
export function fechaDeDia(dia: string): Date {
  return new Date(`${dia}T00:00:00.000Z`);
}

// «2025-07-29» -> «29/07/2025» (para el historial y los reportes).
export function fechaLegibleDia(dia: string | null): string | null {
  if (!dia) return null;
  const [a, m, d] = dia.split("-");
  return `${d}/${m}/${a}`;
}
