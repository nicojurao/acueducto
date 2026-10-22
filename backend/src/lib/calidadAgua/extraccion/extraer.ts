// Orquesta la extracción: PDF → texto → detectar formato → parser → punto del catálogo. Si el PDF no
// tiene texto (escaneado) o no se reconoce, devuelve una extracción vacía con el motivo, para que la
// pantalla de revisión abra el formulario a mano con el PDF al lado. NUNCA inventa valores.
import { esEscaneado, norm, textoPdf } from "./texto.js";
import { parsearFormatoA } from "./formatoA.js";
import { parsearFormatoB } from "./formatoB.js";
import { resolverPunto } from "./puntos.js";
import { camposVacios, CAMPOS_EXTRAIDOS, type ExtraccionPdf, type FormatoInforme, type PuntoCatalogo } from "./tipos.js";

// Se reconoce por VARIAS marcas del documento (no por una sola): un OCR deja un caracter mal leído sin avisar, y
// no debe bastar para perder el formato entero. Con texto digital las marcas salen todas.
const MARCAS_A = [
  "ft-lab-015",
  "gobernacion del putumayo",
  "resultado para agua de consumo humano",
  "numero radicado muestra",
  "punto toma muestra",
  "valor del irca para la muestra",
  "metodo de analisis",
];
const MARCAS_B = [
  "informe de analisis de la calidad del agua para consumo humano",
  "irca por muestra",
  "codigo laboratorio",
  "fecha de toma",
  "nombre del punto",
  "analisis fisicoquimicos",
];

export function detectarFormato(texto: string): FormatoInforme | null {
  const n = norm(texto);
  const a = MARCAS_A.filter((m) => n.includes(m)).length;
  const b = MARCAS_B.filter((m) => n.includes(m)).length;
  if (a >= 2 && a > b) return "A";
  if (b >= 2 && b > a) return "B";
  return null;
}

const vacia = (paginas: number, advertencia: string): ExtraccionPdf => ({
  formato: null,
  metodo: "ninguno",
  campos: camposVacios(),
  puntoId: null,
  puntoConfianza: null,
  codigoPuntoIns: null,
  puntoTexto: null,
  advertencias: [advertencia],
  paginas,
});

export function extraerDeTexto(texto: string, paginas: number, puntos: PuntoCatalogo[], metodo: "texto_pdf" | "ocr" = "texto_pdf"): ExtraccionPdf {
  // El OCR dibuja los bordes de las tablas como "|" y "¦": son ruido, no parte de ningún valor.
  if (metodo === "ocr") texto = texto.replace(/[|¦]/g, " ");
  const formato = detectarFormato(texto);
  if (!formato) return vacia(paginas, "No se reconoció el formato del informe: ingrese los datos a mano");

  const r = formato === "A" ? parsearFormatoA(texto) : parsearFormatoB(texto);
  const punto = resolverPunto(puntos, { codigoPuntoIns: r.codigoPuntoIns, puntoTexto: r.puntoTexto, fecha: r.campos.fechaToma.valor });
  const advertencias = [...r.advertencias];
  if (punto.motivo) advertencias.push(punto.motivo);

  // Texto leído por OCR: todo se marca para verificar (el OCR se equivoca de dígitos sin avisar).
  if (metodo === "ocr") for (const c of CAMPOS_EXTRAIDOS) r.campos[c].confianza = "baja";

  return {
    formato,
    metodo,
    campos: r.campos,
    puntoId: punto.puntoId,
    puntoConfianza: metodo === "ocr" && punto.puntoId !== null ? "baja" : punto.confianza,
    codigoPuntoIns: r.codigoPuntoIns,
    puntoTexto: r.puntoTexto,
    advertencias,
    paginas,
  };
}

export type OpcionesExtraccion = {
  // OCR para PDF escaneados (se agrega aparte): devuelve el texto reconocido o null si no se pudo.
  ocr?: (buffer: Buffer) => Promise<string | string[] | null>;
};

export async function extraerDePdf(buffer: Buffer, puntos: PuntoCatalogo[], opciones: OpcionesExtraccion = {}): Promise<ExtraccionPdf> {
  const { texto, paginas } = await textoPdf(buffer);
  if (!esEscaneado(texto, paginas)) return extraerDeTexto(texto, paginas, puntos, "texto_pdf");

  if (opciones.ocr) {
    const lecturas = [await opciones.ocr(buffer).catch(() => null)].flat().filter((t): t is string => !!t && t.trim().length > 0);
    // Se queda con la lectura que más datos dejó extraer (cada modo de OCR acierta en partes distintas del documento).
    const candidatas = lecturas.map((l) => extraerDeTexto(l, paginas, puntos, "ocr")).filter((r) => r.formato !== null);
    const llenos = (r: ExtraccionPdf) => Object.values(r.campos).filter((c) => c.valor !== null).length + (r.puntoId !== null ? 1 : 0);
    const mejor = candidatas.sort((a, b) => llenos(b) - llenos(a))[0];
    if (mejor) return mejor;
  }
  return vacia(paginas, "El PDF parece escaneado (no tiene texto): ingrese los datos a mano con el PDF al lado");
}

