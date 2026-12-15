import { ErrorInformeSui } from "./informesSui.js";

// El XML que recibe la plataforma del SUI para el informe 51. El formato se copió TAL CUAL de un archivo de la
// plataforma (p_tac_continuidadOfertaAcueducto, enero de 2026): saltos de línea de Windows, sin declaración XML,
// un espacio al final de algunas líneas, sin salto al final y, en las etiquetas, el carácter invisible U+0096 (un
// guion mal convertido). No «arreglarlo»: se entrega igual a lo que el SUI produce.

const TITULO = "p_tac_continuidadOfertaAcueducto";

const ETIQUETA_RESIDENCIALES =
  "Numero de suscriptores Residenciales abastecidos \u0096 clkr. Indique el numero de suscriptores Residenciales que el prestador abastecio de agua potable al sector hidraulico k.esimo.";
const ETIQUETA_NO_RESIDENCIALES =
  "Numero de suscriptores No Residenciales abastecidos \u0096 clknr. Indique el numero de suscriptores No Residenciales que el prestador abastecio de agua potable en el sector hidraulico k.esimo.";
const ETIQUETA_HORAS =
  "Numero de horas al mes que se abastecio al sector k \u0096 Hk. Indique el numero de horas al mes que los suscriptores (Residenciales y No Residenciales) recibieron el servicio de agua potable en el sector hidraulico k.esimo. ";

export interface DatosXmlContinuidad {
  instancia: string; // NumInstancia: el número que da el SUI para el formulario de ese mes
  anio: number; // AgnoGeneracion: el año del mes reportado
  residenciales: number;
  noResidenciales: number;
  horas: number;
}

// El número de instancia lo escribe el usuario (Fluvi no puede saberlo): solo dígitos.
export function validarInstancia(valor: unknown): string {
  const texto = typeof valor === "string" ? valor.trim() : "";
  if (!/^\d{1,12}$/.test(texto)) throw new ErrorInformeSui("Escribe el número de instancia que da el SUI (solo números)");
  return texto;
}

// Mismo nombre que da la plataforma: título + número de instancia + año.
export function nombreXmlContinuidad(instancia: string, anio: number): string {
  return `${TITULO}${instancia}${anio}.xml`;
}

function dato(celda: number, tipo: "N" | "R", valor: number, etiqueta: string): string[] {
  return [
    "      <Dato>",
    `         <IdCelda>${celda}</IdCelda>`,
    `         <Tipo>${tipo}</Tipo>`,
    `         <Valor>${valor}</Valor>`,
    `         <Etiqueta>${etiqueta}</Etiqueta>`,
    "      </Dato>",
  ];
}

export function xmlContinuidad(d: DatosXmlContinuidad): string {
  return [
    "<Estructura> ",
    `   <Titulo>${TITULO}</Titulo>`,
    `   <NumInstancia>${d.instancia}</NumInstancia>`,
    `   <AgnoGeneracion>${d.anio}</AgnoGeneracion>`,
    "   <Contenido> ",
    ...dato(27, "N", d.residenciales, ETIQUETA_RESIDENCIALES),
    ...dato(28, "N", d.noResidenciales, ETIQUETA_NO_RESIDENCIALES),
    ...dato(29, "R", d.horas, ETIQUETA_HORAS),
    "   </Contenido> ",
    "</Estructura> ",
  ].join("\r\n");
}
