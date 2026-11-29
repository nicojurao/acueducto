// Gira una foto en múltiplos de 90° (botón «Girar» de la cámara, para la foto del medidor que quedó
// de lado o al revés cuando no se pudo tomar derecha). Siempre se gira desde la foto ORIGINAL con el
// total acumulado, nunca la ya girada otra vez, para no perder calidad con cada toque.

// 0, 90, 180 o 270 (sentido horario).
export function siguienteGiro(actual: number): number {
  return (((actual + 90) % 360) + 360) % 360;
}

// Tamaño del lienzo después de girar: a 90° y 270° se intercambian ancho y alto.
export function dimensionesGiradas(ancho: number, alto: number, grados: number): { ancho: number; alto: number } {
  return grados % 180 === 0 ? { ancho, alto } : { ancho: alto, alto: ancho };
}

export async function rotarImagen(original: Blob, grados: number, calidad = 0.92): Promise<Blob> {
  if (grados % 360 === 0) return original;
  const bitmap = await createImageBitmap(original);
  try {
    const { ancho, alto } = dimensionesGiradas(bitmap.width, bitmap.height, grados);
    const canvas = document.createElement("canvas");
    canvas.width = ancho;
    canvas.height = alto;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("No se pudo girar la foto");
    ctx.translate(ancho / 2, alto / 2);
    ctx.rotate((grados * Math.PI) / 180);
    ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
    const girada = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", calidad));
    if (!girada) throw new Error("No se pudo girar la foto");
    return girada;
  } finally {
    bitmap.close();
  }
}
