// Tipos de la extracción de datos desde los PDF de resultados de laboratorio.

// "alta": el valor salió de una etiqueta clara del documento. "baja": hay que verificarlo a ojo (lo
// dedujo una heurística, vino de OCR, o el laboratorio lo escribió de forma ambigua). En la pantalla de
// revisión, "baja" y los campos que quedaron vacíos se resaltan en amarillo.
export type Confianza = "alta" | "baja";

export type Campo = { valor: string | null; confianza: Confianza };

export const CAMPOS_EXTRAIDOS = [
  "fechaToma",
  "horaToma",
  "fechaRecepcion",
  "codigoMuestra",
  "radicado",
  "tomadaPor",
  "turbiedad",
  "ph",
  "cloroResidual",
  "alcalinidad",
  "conductividad",
  "coliformesTotales",
  "eColi",
  "irca",
] as const;

export type CampoExtraido = (typeof CAMPOS_EXTRAIDOS)[number];

export type Campos = Record<CampoExtraido, Campo>;

export type FormatoInforme = "A" | "B";

// Lo que devuelve un parser de formato (puro: solo mira el texto).
export type ResultadoParseo = {
  formato: FormatoInforme;
  campos: Campos;
  // El informe del INS (B) trae el código del punto; el de la Gobernación (A) solo el nombre.
  codigoPuntoIns: number | null;
  puntoTexto: string | null;
  advertencias: string[];
};

export type MetodoExtraccion = "texto_pdf" | "ocr" | "ninguno";

// Resultado final de extraer un PDF, ya con el punto resuelto contra el catálogo.
export type ExtraccionPdf = {
  formato: FormatoInforme | null;
  metodo: MetodoExtraccion;
  campos: Campos;
  puntoId: number | null;
  puntoConfianza: Confianza | null;
  codigoPuntoIns: number | null;
  puntoTexto: string | null;
  advertencias: string[];
  paginas: number;
};

export function camposVacios(): Campos {
  return Object.fromEntries(CAMPOS_EXTRAIDOS.map((c) => [c, { valor: null, confianza: "alta" as Confianza }])) as Campos;
}

export type PuntoCatalogo = {
  id: number;
  nspm: number;
  nombre: string;
  codigoPuntoIns: number | null;
  activo: boolean;
  // vigencia del punto (null = sin límite por ese lado)
  vigenteDesde?: Date | null;
  vigenteHasta?: Date | null;
};
