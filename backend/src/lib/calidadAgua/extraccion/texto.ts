// Utilidades de lectura de PDF (poppler: pdftotext / pdfinfo, instalados en la imagen del backend) y de
// texto en "layout" (columnas conservadas), más helpers para interpretar valores de laboratorio.
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { Confianza } from "./tipos.js";

const ejecutar = promisify(execFile);

export class ErrorPdf extends Error {}

// El PDF se escribe en un directorio temporal propio (nombre aleatorio, sin usar nunca el nombre del
// archivo subido) y se borra siempre al terminar. Los comandos se ejecutan SIN shell, con argumentos fijos.
export async function conArchivoTemporal<T>(buffer: Buffer, fn: (ruta: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(path.join(tmpdir(), "calidad-pdf-"));
  try {
    const ruta = path.join(dir, "entrada.pdf");
    await writeFile(ruta, buffer);
    return await fn(ruta);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function correr(cmd: string, args: string[], opciones: { timeout?: number } = {}): Promise<string> {
  try {
    const { stdout } = await ejecutar(cmd, args, { timeout: opciones.timeout ?? 30_000, maxBuffer: 32 * 1024 * 1024, encoding: "utf8" });
    return stdout;
  } catch (err: any) {
    if (err?.code === "ENOENT") throw new Error(`Falta el programa "${cmd}" en el servidor (poppler-utils)`);
    throw new ErrorPdf("No se pudo leer el archivo: no parece un PDF válido");
  }
}

export async function numeroPaginas(buffer: Buffer): Promise<number> {
  return conArchivoTemporal(buffer, async (ruta) => {
    const salida = await correr("pdfinfo", [ruta]);
    const m = salida.match(/^Pages:\s+(\d+)/m);
    if (!m) throw new ErrorPdf("No se pudo leer el archivo: no parece un PDF válido");
    return Number(m[1]);
  });
}

// Texto con las columnas conservadas (-layout). Las páginas quedan separadas por \f.
export async function textoPdf(buffer: Buffer): Promise<{ texto: string; paginas: number }> {
  return conArchivoTemporal(buffer, async (ruta) => {
    const info = await correr("pdfinfo", [ruta]);
    const m = info.match(/^Pages:\s+(\d+)/m);
    if (!m) throw new ErrorPdf("No se pudo leer el archivo: no parece un PDF válido");
    const texto = await correr("pdftotext", ["-layout", "-enc", "UTF-8", ruta, "-"]);
    return { texto, paginas: Number(m[1]) };
  });
}

// Menos de este promedio de caracteres por página = el PDF es una imagen escaneada, no tiene texto.
export const MIN_CARACTERES_POR_PAGINA = 50;

export function esEscaneado(texto: string, paginas: number): boolean {
  const caracteres = texto.replace(/[\s\f]/g, "").length;
  return caracteres < MIN_CARACTERES_POR_PAGINA * Math.max(1, paginas);
}

// ── Interpretación del texto ────────────────────────────────────────────────────────────────────

export const sinAcentos = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");
export const norm = (s: string) => sinAcentos(s).toLowerCase().replace(/\s+/g, " ").trim();

export type Celda = { texto: string; col: number };

// Una "celda" es un tramo de texto con espacios simples; dos o más espacios separan celdas. Con -layout,
// eso reproduce las columnas visuales de la tabla/formulario.
export function celdas(linea: string): Celda[] {
  return [...linea.matchAll(/\S+(?: \S+)*/g)].map((m) => ({ texto: m[0], col: m.index ?? 0 }));
}

export type ValorLeido = { valor: string | null; confianza: Confianza; advertencia?: string };

// Un resultado de laboratorio como texto → número normalizado (punto decimal) o null.
//  · "No determinado" / vacío → null (celda vacía en el CSV del SUI)
//  · "<1" en coliformes / E. coli → 0 (así se reporta al SUI); "Ausencia" también
//  · cualquier otro "<x" → null con aviso: "menor que x" no es un valor y no se inventa
export function interpretarResultado(crudo: string, microbiologico: boolean): ValorLeido {
  const t = crudo.trim();
  if (t === "" || /^no\s+determinad/i.test(t) || /^n\/?d$/i.test(t)) return { valor: null, confianza: "alta" };
  if (/^(ausencia|ausente)$/i.test(t)) {
    return microbiologico
      ? { valor: "0", confianza: "alta" }
      : { valor: null, confianza: "baja", advertencia: `El laboratorio reportó "${t}": ingrese el valor a mano` };
  }
  const menor = t.match(/^<\s*(\d+(?:[.,]\d+)?)$/);
  if (menor) {
    if (microbiologico && Number(menor[1].replace(",", ".")) === 1) return { valor: "0", confianza: "alta" };
    return { valor: null, confianza: "baja", advertencia: `El laboratorio reportó "${t}": ingrese el valor a mano` };
  }
  const numero = t.match(/^(\d+(?:[.,]\d+)?)$/);
  if (numero) return { valor: numero[1].replace(",", "."), confianza: "alta" };
  return { valor: null, confianza: "baja", advertencia: `No se entendió el valor "${t}": ingréselo a mano` };
}

export const esNumeroLike = (s: string) => /^[<>]?\s*\d+(?:[.,]\d+)?$/.test(s.trim()) || /^no\s+determinad/i.test(s.trim()) || /^(ausencia|ausente)$/i.test(s.trim());

export function aIso(anio: string, mes: string, dia: string): string | null {
  const iso = `${anio}-${mes.padStart(2, "0")}-${dia.padStart(2, "0")}`;
  const d = new Date(`${iso}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso ? null : iso;
}

// Nombre del parámetro (como lo escribe el informe) → campo de la muestra.
export function campoDeParametro(nombre: string): { campo: "ph" | "cloroResidual" | "alcalinidad" | "conductividad" | "turbiedad" | "coliformesTotales" | "eColi"; micro: boolean } | null {
  const n = norm(nombre);
  if (/^ph\b/.test(n)) return { campo: "ph", micro: false };
  if (/^cloro residual libre/.test(n)) return { campo: "cloroResidual", micro: false };
  if (/^alcalinidad total/.test(n)) return { campo: "alcalinidad", micro: false };
  if (/^conductividad/.test(n)) return { campo: "conductividad", micro: false };
  if (/^turbiedad/.test(n)) return { campo: "turbiedad", micro: false };
  if (/^coliformes totales/.test(n)) return { campo: "coliformesTotales", micro: true };
  if (/^(coliformes fecales|e\.? ?coli|escherichia)/.test(n)) return { campo: "eColi", micro: true };
  return null;
}
