// Validación del formulario «Nuevo suscriptor» (POST /api/suscriptores). Separada de la ruta para
// poder probarla sin base de datos: aquí solo se revisa y se limpia lo que llega; la ruta resuelve
// después el titular (tercero existente o nuevo), el barrio y el estrato contra la base.

export const TIPOS_DOCUMENTO = ["CC", "NIT", "CE", "TI", "PP"] as const;

export type DatosNuevoSuscriptor = {
  codigo: string;
  // Titular: un tercero ya registrado (terceroId), o los datos para buscarlo por documento o crearlo.
  terceroId: number | null;
  tipoDocumento: string;
  numeroDocumento: string | null;
  nombre: string;
  telefono: string | null;
  email: string | null;
  direccion: string | null;
  barrioId: number | null;
  estratoId: number | null;
  ruta: string | null;
  tieneAcueducto: boolean;
  tieneAlcantarillado: boolean;
  numeroPredialNacional: string | null;
};

function texto(v: unknown): string {
  return typeof v === "string" ? v.trim().replace(/\s+/g, " ") : typeof v === "number" ? String(v) : "";
}

function idOpcional(v: unknown): number | null | "invalido" {
  if (v === undefined || v === null || v === "") return null;
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : "invalido";
}

export function validarNuevoSuscriptor(body: Record<string, unknown>): { datos: DatosNuevoSuscriptor } | { error: string } {
  const codigo = texto(body.codigo);
  if (!codigo) return { error: "Falta el NUID del predio." };
  if (!/^[A-Za-z0-9-]{1,30}$/.test(codigo)) {
    return { error: "El NUID solo puede tener letras, números y guiones (sin espacios), hasta 30 caracteres." };
  }

  const terceroId = idOpcional(body.terceroId);
  if (terceroId === "invalido") return { error: "El titular elegido no es válido." };

  const tipoDocumento = texto(body.tipoDocumento) || "CC";
  if (!(TIPOS_DOCUMENTO as readonly string[]).includes(tipoDocumento)) {
    return { error: `Tipo de documento inválido (${TIPOS_DOCUMENTO.join(", ")}).` };
  }
  // Sin puntos ni espacios: «1.123.456» y «1123456» son la misma cédula, y así se encuentra el tercero
  // que ya existe en vez de crear uno repetido.
  const numeroDocumento = texto(body.numeroDocumento).replace(/[.\s]/g, "") || null;
  if (numeroDocumento && !/^[A-Za-z0-9-]{3,20}$/.test(numeroDocumento)) {
    return { error: "El número de documento solo puede tener letras, números y guiones (entre 3 y 20)." };
  }

  const nombre = texto(body.nombre);
  if (nombre.length > 200) return { error: "El nombre es demasiado largo (máximo 200 caracteres)." };
  // El nombre puede faltar si el titular ya existe (se toma el suyo); si no, la ruta lo exige.
  if (!nombre && !terceroId && !numeroDocumento) return { error: "Falta el nombre del titular." };

  const email = texto(body.email) || null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "El correo del titular no es válido." };

  const barrioId = idOpcional(body.barrioId);
  if (barrioId === "invalido") return { error: "El barrio elegido no es válido." };
  const estratoId = idOpcional(body.estratoId);
  if (estratoId === "invalido") return { error: "El estrato elegido no es válido." };

  const tieneAcueducto = body.tieneAcueducto === undefined ? true : Boolean(body.tieneAcueducto);
  const tieneAlcantarillado = body.tieneAlcantarillado === undefined ? true : Boolean(body.tieneAlcantarillado);
  if (!tieneAcueducto && !tieneAlcantarillado) return { error: "Marca al menos un servicio (acueducto o alcantarillado)." };

  const numeroPredialNacional = texto(body.numeroPredialNacional).replace(/\s/g, "") || null;
  if (numeroPredialNacional && !/^\d{30}$/.test(numeroPredialNacional)) {
    return { error: "El Número Predial Nacional debe tener exactamente 30 dígitos." };
  }

  return {
    datos: {
      codigo,
      terceroId,
      tipoDocumento,
      numeroDocumento,
      nombre,
      telefono: texto(body.telefono) || null,
      email,
      direccion: texto(body.direccion) || null,
      barrioId,
      estratoId,
      ruta: texto(body.ruta) || null,
      tieneAcueducto,
      tieneAlcantarillado,
      numeroPredialNacional,
    },
  };
}
