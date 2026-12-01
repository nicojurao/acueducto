import sharp from "sharp";
import { obtenerEmpresa, alCambiarEmpresa } from "./empresaCache.js";
import { leerBuffer } from "./storage.js";

// Marca de la entidad (color y logo) para lo que el backend dibuja: encabezados de PDF, tablas de
// Excel e íconos de la app (favicon, ícono al instalarla en el celular). Antes el logo y el azul de
// ACBUM estaban fijos en el código (assets/logo-acbum.png y "#00487f"), así que cualquier otro
// acueducto que instalara Fluvi sacaba sus PDF con la marca de ACBUM. Ahora todo sale de la empresa
// configurada en el asistente inicial (o en Panel de administración → Empresa).
//
// Los PDF se dibujan de forma síncrona (PDFKit), así que el logo se deja listo en memoria: se carga al
// arrancar y se vuelve a cargar cada vez que cambia la empresa (alCambiarEmpresa). Un PDF generado
// en el mismo instante en que se sube un logo nuevo puede salir todavía con el anterior.

// El mismo valor por defecto de Empresa.colorMarca (schema.prisma), para una base sin configurar.
export const COLOR_MARCA_POR_DEFECTO = "#00487f";

export function colorValido(color: string | null | undefined): string {
  return color && /^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : COLOR_MARCA_POR_DEFECTO;
}

// Mezcla dos colores #rrggbb: t = 0 da `color`, t = 1 da `otro`.
export function mezclarColor(color: string, otro: string, t: number): string {
  const a = colorValido(color);
  const b = colorValido(otro);
  const canal = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  const mezcla = [0, 1, 2].map((i) => Math.round(canal(a, i) * (1 - t) + canal(b, i) * t));
  return `#${mezcla.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

// ExcelJS pide los colores como ARGB ("FF00487F").
export function hexAArgb(color: string): string {
  return `FF${colorValido(color).slice(1).toUpperCase()}`;
}

type Marca = {
  color: string;
  // Fondo muy claro del color de marca (títulos de recuadro en las constancias).
  colorClaro: string;
  // Texto secundario sobre la franja del color de marca (subtítulos del encabezado).
  colorSobreMarca: string;
  // Logo listo para PDFKit (que solo entiende PNG y JPEG; el logo subido puede ser SVG o WebP).
  logoPng: Buffer | null;
  logoRuta: string | null;
};

function marcaDeColor(color: string): Pick<Marca, "color" | "colorClaro" | "colorSobreMarca"> {
  const c = colorValido(color);
  return { color: c, colorClaro: mezclarColor(c, "#ffffff", 0.93), colorSobreMarca: mezclarColor(c, "#ffffff", 0.85) };
}

let marca: Marca = { ...marcaDeColor(COLOR_MARCA_POR_DEFECTO), logoPng: null, logoRuta: null };
let reintento: NodeJS.Timeout | null = null;
const iconos = new Map<string, Buffer>();

export function marcaActual(): Marca {
  return marca;
}

export async function refrescarMarca(): Promise<void> {
  const empresa = await obtenerEmpresa();
  let { logoPng, logoRuta } = marca;
  if (empresa.logoRuta !== logoRuta) {
    logoPng = null;
    logoRuta = null;
    if (empresa.logoRuta) {
      try {
        const original = await leerBuffer(empresa.logoRuta);
        logoPng = await sharp(original).resize(256, 256, { fit: "inside", withoutEnlargement: true }).png().toBuffer();
        logoRuta = empresa.logoRuta;
      } catch (err) {
        // MinIO todavía no responde (arranque) o el archivo no es una imagen: los PDF salen sin logo
        // mientras tanto, y se vuelve a intentar en un minuto.
        console.error("No se pudo cargar el logo de la empresa para los documentos:", err);
        if (!reintento) {
          reintento = setTimeout(() => {
            reintento = null;
            void refrescarMarca().catch(() => {});
          }, 60_000);
          reintento.unref();
        }
      }
    }
  }
  marca = { ...marcaDeColor(empresa.colorMarca), logoPng, logoRuta };
  iconos.clear();
}

alCambiarEmpresa(() => {
  void refrescarMarca().catch((err) => console.error("No se pudo actualizar la marca de los documentos:", err));
});

// Gota de agua en el color de marca: el ícono de la app mientras la empresa no tenga logo.
function svgIconoPorDefecto(color: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <path d="M50 10 C40 27 22 45 22 63 A28 28 0 0 0 78 63 C78 45 60 27 50 10 Z" fill="${color}"/>
  <path d="M36 62 A15 15 0 0 0 48 77" fill="none" stroke="#ffffff" stroke-width="5" stroke-linecap="round" opacity="0.8"/>
</svg>`;
}

export const TAMANOS_ICONO = [32, 180, 192, 512] as const;

// Ícono cuadrado de la app (favicon, apple-touch-icon y los del manifest) hecho con el logo de la
// empresa sobre fondo blanco (iOS no acepta transparencia en el ícono de inicio), con margen para
// que no quede pegado al borde. Sin logo, una gota de agua en el color de marca.
export async function iconoApp(tamano: (typeof TAMANOS_ICONO)[number]): Promise<Buffer> {
  const clave = `${tamano}`;
  const enCache = iconos.get(clave);
  if (enCache) return enCache;

  const interior = Math.round(tamano * (tamano <= 32 ? 0.94 : 0.8));
  const fuente = marca.logoPng ?? Buffer.from(svgIconoPorDefecto(marca.color));
  const dibujo = await sharp(fuente, { density: 300 })
    .resize(interior, interior, { fit: "contain", background: { r: 255, g: 255, b: 255, alpha: 0 } })
    .png()
    .toBuffer();
  const icono = await sharp({
    create: { width: tamano, height: tamano, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } },
  })
    .composite([{ input: dibujo, gravity: "center" }])
    .png()
    .toBuffer();
  iconos.set(clave, icono);
  return icono;
}
