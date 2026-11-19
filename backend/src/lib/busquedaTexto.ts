// Búsqueda por palabras para encontrar personas sin acordarse del orden ni de las tildes: cada
// palabra escrita tiene que aparecer en alguna parte del texto, en cualquier orden, sin importar
// mayúsculas ni tildes. Así "gomez maria" o "perez fernanda" encuentran a "MARÍA FERNANDA GÓMEZ PÉREZ".
//
// Es lo mismo que hace frontend/src/lib/busquedaTexto.ts para las listas que se filtran en el
// navegador (lecturas, modo sin conexión): si se cambia una, cambiar la otra.

// "GÓMEZ" -> "gomez", "Peña" -> "pena" (la ñ pierde la tilde igual que cualquier otra letra).
export function normalizarBusqueda(texto: string): string {
  return texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

// Separa por espacios y también por coma o punto y coma, para que "Gómez, María" (apellido, nombre)
// funcione igual que "maria gomez".
export function palabrasDeBusqueda(texto: string): string[] {
  return normalizarBusqueda(texto).split(/[\s,;]+/).filter(Boolean);
}

// true si TODAS las palabras aparecen en el conjunto de campos. Sin palabras no filtra nada.
export function coincideConTodas(campos: Array<string | null | undefined>, palabras: string[]): boolean {
  if (palabras.length === 0) return true;
  const texto = normalizarBusqueda(campos.filter(Boolean).join(" "));
  return palabras.every((p) => texto.includes(p));
}
