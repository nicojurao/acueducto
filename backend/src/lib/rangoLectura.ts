// Un medidor solo avanza: la lectura de un periodo nunca puede quedar por debajo de la del periodo
// anterior (ni de la lectura inicial del medidor, si es la primera). Cuando pasa, casi siempre es un
// número mal digitado (ej. NUID 1571 en 2026-11: 33.788 → 4.928, consumo de −28.860). Si el medidor
// de verdad marca menos (lo cambiaron sin registrarlo, gira al revés, dio la vuelta), lo que
// corresponde es registrar una novedad, no la lectura.
//
// Y al revés: si ya hay lectura de un periodo posterior (el histórico a veces se captura del mes más
// reciente hacia atrás, ver recalcularConsumoSiguiente en routes/comercial/lecturas.ts), la nueva
// tampoco puede pasarla, o el consumo de esa siguiente quedaría negativo.

export interface LecturaVecina {
  valor: number;
  // null = no hay lectura anterior y la base es la lectura inicial del medidor
  periodo: Date | null;
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

// Los periodos se guardan como el día 1 del mes a medianoche UTC.
function mesTexto(periodo: Date): string {
  return `${MESES[periodo.getUTCMonth()]} de ${periodo.getUTCFullYear()}`;
}

function numero(n: number): string {
  return n.toLocaleString("es-CO", { maximumFractionDigits: 2 });
}

// Devuelve el mensaje de error para el usuario, o null si la lectura está bien.
export function errorDeRangoLectura(
  valor: number,
  anterior: LecturaVecina | null,
  siguiente: (LecturaVecina & { periodo: Date }) | null
): string | null {
  if (!Number.isFinite(valor) || valor < 0) return "La lectura debe ser un número igual o mayor que cero.";
  if (anterior && valor < anterior.valor) {
    const deDonde = anterior.periodo ? `la de ${mesTexto(anterior.periodo)}` : "la lectura inicial del medidor";
    return (
      `La lectura (${numero(valor)}) no puede ser menor que la anterior (${numero(anterior.valor)}, ${deDonde}). ` +
      "Revisa el número; si el medidor de verdad marca menos (lo cambiaron o gira al revés), registra una novedad en vez de la lectura."
    );
  }
  if (siguiente && valor > siguiente.valor) {
    return (
      `La lectura (${numero(valor)}) no puede ser mayor que la de ${mesTexto(siguiente.periodo)} ` +
      `(${numero(siguiente.valor)}), que ya está registrada.`
    );
  }
  return null;
}
