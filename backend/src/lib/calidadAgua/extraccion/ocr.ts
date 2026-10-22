// OCR local (Tesseract, español) para PDF escaneados que no tienen texto. Es un recurso de último momento:
// reconoce bien un informe impreso y escaneado, pero se equivoca con letra manuscrita y con fotos torcidas, por
// eso todo lo que sale de acá se marca con confianza BAJA y la persona lo verifica antes de confirmar.
// Sin servicios externos: todo corre en el servidor (poppler + tesseract + datos del idioma «spa»).
import { execFile } from "node:child_process";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { conArchivoTemporal } from "./texto.js";

const ejecutar = promisify(execFile);

const DPI = 300; // un escaneo normal es de 200-300 dpi; a menos resolución el OCR pierde dígitos
// Los informes de laboratorio tienen 1 o 2 páginas; no se reconocen más para acotar el tiempo.
const MAX_PAGINAS_OCR = 3;

// Dos formas de segmentar la página: --psm 6 (un bloque uniforme: bueno para formularios de campos sueltos) y --psm 4
// (columnas de tamaños distintos: bueno para tablas con líneas). Ninguna gana siempre, así que se devuelven las
// dos lecturas y quien llama se queda con la que más datos permita extraer.
const MODOS_SEGMENTACION = ["6", "4"];

// Una lectura completa del PDF por cada modo (páginas separadas por salto de página), o null si no se pudo.
export async function ocrPdf(buffer: Buffer): Promise<string[] | null> {
  try {
    return await conArchivoTemporal(buffer, async (ruta) => {
      const dir = path.dirname(ruta);
      await ejecutar("pdftoppm", ["-r", String(DPI), "-gray", "-png", "-l", String(MAX_PAGINAS_OCR), ruta, path.join(dir, "pagina")], {
        timeout: 60_000,
      });
      const imagenes = (await readdir(dir)).filter((f) => /^pagina-\d+\.png$/.test(f)).sort();
      if (imagenes.length === 0) return null;

      const lecturas: string[] = [];
      for (const modo of MODOS_SEGMENTACION) {
        const paginas: string[] = [];
        for (const imagen of imagenes) {
          // preserve_interword_spaces mantiene los espacios entre columnas, de los que depende la lectura de las tablas.
          const { stdout } = await ejecutar(
            "tesseract",
            [path.join(dir, imagen), "stdout", "-l", "spa", "--psm", modo, "-c", "preserve_interword_spaces=1"],
            { timeout: 90_000, maxBuffer: 16 * 1024 * 1024, encoding: "utf8" }
          );
          paginas.push(stdout);
        }
        lecturas.push(paginas.join("\f"));
      }
      return lecturas;
    });
  } catch {
    return null;
  }
}
