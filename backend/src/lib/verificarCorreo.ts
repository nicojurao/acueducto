import { promises as dns } from "node:dns";
import { domainToASCII } from "node:url";

// Revisión del correo que escribe el ciudadano al radicar una PQR (formulario público), para atajar
// antes de enviar los errores que harían que nunca le llegue nada:
//   - un dominio que no existe o no recibe correo («juan@gmial.co»): se rechaza;
//   - un error de escritura en un proveedor conocido («juan@hotmal.com»): se le sugiere la corrección,
//     sin obligarlo (el dominio podría ser real).
// No hay forma de saber si el BUZÓN existe sin mandarle algo: eso lo dice después el aviso de rebote
// de Brevo (eventosCorreo.ts).

const PROVEEDORES = [
  "gmail.com",
  "hotmail.com",
  "hotmail.es",
  "outlook.com",
  "outlook.es",
  "live.com",
  "msn.com",
  "yahoo.com",
  "yahoo.es",
  "yahoo.com.co",
  "icloud.com",
  "me.com",
  "mail.com",
  "aol.com",
  "protonmail.com",
  "proton.me",
];

// Admite dominios con tildes o eñe (se consultan en su forma ASCII, «xn--…»).
const FORMATO = /^[^\s@<>()",;:]+@([\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?(?:\.[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?)+)$/iu;

export function dominioDe(correo: string): string | null {
  const m = correo.trim().match(FORMATO);
  return m ? m[1].toLowerCase() : null;
}

// Cuántas letras hay que cambiar, agregar, quitar o intercambiar con la vecina («gmial» → «gmail» es 1).
function distancia(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const costo = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + costo);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

// «juan@gmial.com» → «juan@gmail.com». null si el dominio es uno conocido o no se parece a ninguno.
// Con los dominios cortos (me.com, aol.com) se exige más parecido: si no, «gmx.com» (real) saldría
// corregido a «me.com».
export function sugerirCorreo(correo: string): string | null {
  const dominio = dominioDe(correo);
  if (!dominio || PROVEEDORES.includes(dominio) || dominio.length < 5) return null;
  let mejor: { dominio: string; d: number } | null = null;
  for (const p of PROVEEDORES) {
    const d = distancia(dominio, p);
    const maximo = p.length <= 7 ? 1 : 2;
    if (d <= maximo && (!mejor || d < mejor.d)) mejor = { dominio: p, d };
  }
  if (!mejor) return null;
  return `${correo.trim().slice(0, correo.trim().lastIndexOf("@"))}@${mejor.dominio}`;
}

export type RecibeCorreo = "si" | "no" | "desconocido";

const DEFINITIVOS = new Set(["ENOTFOUND", "ENODATA"]);

// ¿El dominio puede recibir correo? «no» solo cuando el DNS lo dice con certeza (el dominio no existe,
// o no tiene servidor de correo ni dirección); ante cualquier duda (sin internet, DNS lento) «desconocido»,
// que no bloquea nada.
export async function dominioRecibeCorreo(dominioEscrito: string, esperaMs = 4000): Promise<RecibeCorreo> {
  const dominio = domainToASCII(dominioEscrito);
  if (!dominio) return "no";
  const resolver = new dns.Resolver({ timeout: 2000, tries: 2 });
  const consulta = (async (): Promise<RecibeCorreo> => {
    try {
      const mx = await resolver.resolveMx(dominio);
      // «MX 0 .» (RFC 7505): el dominio declara que no recibe correo.
      if (mx.length === 1 && (mx[0].exchange === "" || mx[0].exchange === ".")) return "no";
      return mx.length ? "si" : "no";
    } catch (err) {
      const codigo = (err as NodeJS.ErrnoException).code ?? "";
      if (codigo === "ENOTFOUND") return "no";
      if (codigo !== "ENODATA") return "desconocido";
    }
    // Sin MX pero el dominio existe: por norma se le puede entregar a su dirección (A/AAAA).
    const direcciones = await Promise.allSettled([resolver.resolve4(dominio), resolver.resolve6(dominio)]);
    if (direcciones.some((r) => r.status === "fulfilled" && r.value.length > 0)) return "si";
    const todosDefinitivos = direcciones.every(
      (r) => r.status === "rejected" && DEFINITIVOS.has((r.reason as NodeJS.ErrnoException)?.code ?? "")
    );
    return todosDefinitivos ? "no" : "desconocido";
  })();
  const tiempo = new Promise<RecibeCorreo>((resolve) => setTimeout(() => resolve("desconocido"), esperaMs).unref());
  return Promise.race([consulta, tiempo]).catch(() => "desconocido" as const);
}

export interface RevisionCorreo {
  valido: boolean;
  motivo: string | null;
  sugerencia: string | null;
}

export async function revisarCorreo(correo: string, resolver: (dominio: string) => Promise<RecibeCorreo> = dominioRecibeCorreo): Promise<RevisionCorreo> {
  const dominio = dominioDe(correo);
  if (!dominio) return { valido: false, motivo: "El correo no tiene un formato válido.", sugerencia: null };
  const sugerencia = sugerirCorreo(correo);
  const recibe = await resolver(dominio);
  if (recibe === "no") {
    return {
      valido: false,
      motivo: `El dominio «${dominio}» no existe o no recibe correos. Revisa que esté bien escrito.`,
      sugerencia,
    };
  }
  return { valido: true, motivo: null, sugerencia };
}
