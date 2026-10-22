// Informe "Resultado para Agua de Consumo Humano" (FT-LAB-015, Gobernación del Putumayo; 1 página).
//
// El texto llega en modo -layout: cada fila del formulario es una línea con celdas separadas por 2+ espacios,
// y en la misma línea pueden ir DOS pares etiqueta/valor (columna izquierda y derecha). Algunas versiones
// no traen las filas de turbiedad ni de coliformes. Los decimales vienen con coma. NO trae hora de toma.
import { aIso, campoDeParametro, celdas, esNumeroLike, interpretarResultado, norm, type Celda } from "./texto.js";
import { camposVacios, type ResultadoParseo } from "./tipos.js";

const ETIQUETAS = new Set(
  [
    "Numero Radicado Muestra",
    "Solicitante",
    "Municipio",
    "Acueducto",
    "Fuente Abastecimiento",
    "Muestra Tomada Por",
    "Objeto de Analisis",
    "Punto Toma Muestra",
    "Fecha Toma Muestra",
    "Fecha Analisis",
    "Fecha Recepción",
    "Fecha Emision Resultado",
    "Temperatura de Análisis (°C)",
  ].map(norm)
);

export function parsearFormatoA(textoCompleto: string): ResultadoParseo {
  const texto = textoCompleto.split("\f")[0]; // una sola página
  const filas = texto.split("\n").map(celdas);
  const campos = camposVacios();
  const advertencias: string[] = [];

  const esEtiqueta = (c?: Celda) => !!c && ETIQUETAS.has(norm(c.texto));

  // Celda a la derecha de una etiqueta (si esa celda no es, a su vez, otra etiqueta).
  function valorDe(etiqueta: string): { celda: Celda; fila: number } | null {
    for (let i = 0; i < filas.length; i++) {
      const f = filas[i];
      for (let j = 0; j < f.length; j++) {
        if (norm(f[j].texto) === etiqueta && f[j + 1] && !esEtiqueta(f[j + 1])) return { celda: f[j + 1], fila: i };
      }
    }
    return null;
  }

  const radicado = valorDe("numero radicado muestra");
  if (radicado && /^\w[\w-]*$/.test(radicado.celda.texto)) {
    campos.radicado.valor = radicado.celda.texto;
    campos.codigoMuestra.valor = radicado.celda.texto; // este formato no trae «Muestra No.»: el código es el radicado
  } else {
    advertencias.push("No se encontró el número de radicado");
  }

  for (const [campo, etiqueta, nombre] of [
    ["fechaToma", "fecha toma muestra", "la fecha de toma"],
    ["fechaRecepcion", "fecha recepcion", "la fecha de recepción"],
  ] as const) {
    const v = valorDe(etiqueta);
    const m = v?.celda.texto.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const iso = m ? aIso(m[1], m[2], m[3]) : null;
    if (iso) campos[campo].valor = iso;
    else advertencias.push(`No se encontró ${nombre}`);
  }

  const tomadaPor = valorDe("muestra tomada por");
  if (tomadaPor) campos.tomadaPor.valor = tomadaPor.celda.texto;

  // El punto es un texto largo que se parte en varias líneas, con la etiqueta en el medio:
  //   (línea de arriba)  AVENIDA SAN FRANCISCO INSTITUTO COLOMBIANO DE BIENESTAR FAMILIAR
  //   Punto Toma Muestra                       Fecha Toma Muestra   2025-04-29
  //   (línea de abajo)   GRIFO EXTERNO
  // Se junta lo que está en la columna de los valores en la línea de la etiqueta y las dos vecinas.
  let puntoTexto: string | null = null;
  const iPunto = filas.findIndex((f) => f[0] && norm(f[0].texto) === "punto toma muestra");
  if (iPunto >= 0) {
    const colValores = (tomadaPor?.celda.col ?? 40) - 2;
    const partes: string[] = [];
    for (const k of [iPunto - 1, iPunto, iPunto + 1]) {
      const f = filas[k];
      if (!f || (k !== iPunto && f[0]?.col === 0 && esEtiqueta(f[0]))) continue; // renglón de otra etiqueta
      f.forEach((c, j) => {
        if (c.col < colValores || esEtiqueta(c)) return;
        if (j > 0 && esEtiqueta(f[j - 1])) return; // es el valor de otra etiqueta (ej. una fecha)
        partes.push(c.texto);
      });
    }
    puntoTexto = partes.length ? partes.join(" ") : null;
  }
  if (!puntoTexto) advertencias.push("No se pudo leer el punto de toma");

  // Tabla de parámetros: Parámetro | Resultado | Valor de referencia | Método
  const iEncabezado = filas.findIndex((f) => f.some((c) => norm(c.texto) === "parametro"));
  if (iEncabezado >= 0) {
    for (const f of filas.slice(iEncabezado + 1)) {
      if (f.length < 2) continue;
      const param = campoDeParametro(f[0].texto);
      if (!param) continue;
      const resultado = f.slice(1).find((c) => esNumeroLike(c.texto));
      if (!resultado) continue;
      const leido = interpretarResultado(resultado.texto, param.micro);
      campos[param.campo] = { valor: leido.valor, confianza: leido.confianza };
      if (leido.advertencia) advertencias.push(`${f[0].texto}: ${leido.advertencia}`);
    }
  } else {
    advertencias.push("No se encontró la tabla de parámetros");
  }

  // «VALOR DEL IRCA PARA LA MUESTRA ANALIZADA»: el valor ("0,00%") queda en una línea vecina a la etiqueta.
  const iIrca = filas.findIndex((f) => f.some((c) => norm(c.texto).startsWith("valor del irca")));
  if (iIrca >= 0) {
    const cerca = filas
      .slice(iIrca, iIrca + 4)
      .map((f) => f.map((c) => c.texto).join(" "))
      .join(" ");
    const m = cerca.match(/(\d+(?:[.,]\d+)?)\s*%/);
    if (m) campos.irca.valor = m[1].replace(",", ".");
  }
  if (campos.irca.valor === null) advertencias.push("No se encontró el IRCA de la muestra");

  return { formato: "A", campos, codigoPuntoIns: null, puntoTexto, advertencias };
}
