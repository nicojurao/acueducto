// "Informe de Análisis de la Calidad del Agua para Consumo Humano — IRCA por Muestra" (Instituto Nacional de
// Salud, 2 páginas). Trae la hora de toma, el código del punto y una tabla Característica / Método /
// Resultado / Unidades / Valores aceptables / Diagnóstico. Decimales con punto.
//
// Ojo con tres «Código»: «Código Laboratorio» (el radicado), «Código:» de la sección del laboratorio (31) y
// «Código Punto». Cada uno se busca por su etiqueta completa.
import { aIso, campoDeParametro, celdas, esNumeroLike, interpretarResultado, norm } from "./texto.js";
import { camposVacios, type ResultadoParseo } from "./tipos.js";

const pad2 = (n: string) => n.padStart(2, "0");

export function parsearFormatoB(textoCompleto: string): ResultadoParseo {
  const texto = textoCompleto.replace(/\f/g, "\n");
  const lineas = texto.split("\n");
  const filas = lineas.map(celdas);
  const campos = camposVacios();
  const advertencias: string[] = [];

  const muestra = texto.match(/Muestra No\.?\s*:?\s*(\d+)/i);
  const radicado = texto.match(/C[oó]digo Laboratorio:\s*(\S+)/i);
  if (muestra) campos.codigoMuestra.valor = muestra[1];
  if (radicado) campos.radicado.valor = radicado[1];
  // Si el informe no trae «Muestra No.», el código de la muestra es el radicado.
  if (!muestra && radicado) campos.codigoMuestra.valor = radicado[1];
  if (!muestra && !radicado) advertencias.push("No se encontró el código de la muestra");

  const toma = texto.match(/Fecha de Toma:\s*(\d{4})[/-](\d{1,2})[/-](\d{1,2})(?:\s+(\d{1,2}):(\d{2}))?/i);
  const iso = toma ? aIso(toma[1], toma[2], toma[3]) : null;
  if (iso) campos.fechaToma.valor = iso;
  else advertencias.push("No se encontró la fecha de toma");
  if (toma?.[4] !== undefined) {
    const hora = `${pad2(toma[4])}:${toma[5]}`;
    if (/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) campos.horaToma.valor = hora;
  }

  const recep = texto.match(/Fecha Recep\.?(?:\s*Laboratorio)?:\s*(\d{4})[/-](\d{1,2})[/-](\d{1,2})/i);
  const isoRecep = recep ? aIso(recep[1], recep[2], recep[3]) : null;
  if (isoRecep) campos.fechaRecepcion.valor = isoRecep;
  else advertencias.push("No se encontró la fecha de recepción en el laboratorio");

  // «Muestra Tomada Por: NOMBRE Desinfectante: …» — el nombre puede continuar en la línea siguiente.
  const iTomada = lineas.findIndex((l) => /Muestra Tomada Por:/i.test(l));
  if (iTomada >= 0) {
    const m = lineas[iTomada].match(/Muestra Tomada Por:\s*(.+?)(?=\s+(?:Desinfectante|Coagulante):|\s{2,}|$)/i);
    if (m) {
      let nombre = m[1].trim();
      const siguiente = lineas[iTomada + 1]?.trim() ?? "";
      if (/^[A-ZÁÉÍÓÚÑ ]+$/.test(siguiente) && (filas[iTomada + 1]?.[0]?.col ?? 99) <= 5) nombre += ` ${siguiente}`;
      campos.tomadaPor.valor = nombre;
    }
  }

  const codigoPunto = texto.match(/C[oó]digo Punto:\s*(\d+)/i);
  const nombrePunto = texto.match(/Nombre del Punto:\s*(.+?)(?:\s{2,}|$)/im);
  const lugar = texto.match(/Lugar:\s*(.+?)(?:\s{2,}|$)/im);
  const puntoTexto = [lugar?.[1], nombrePunto?.[1]].filter(Boolean).join(" ") || null;

  // Filas de la tabla: nombre | método | resultado | unidades | valores aceptables | diagnóstico. El resultado
  // es la primera celda numérica a la derecha del nombre (el método, como «SM 2320 B», nunca lo es).
  for (const f of filas) {
    if (f.length < 3) continue;
    const param = campoDeParametro(f[0].texto);
    if (!param) continue;
    const resultado = f.slice(1).find((c) => esNumeroLike(c.texto));
    if (!resultado) continue;
    const leido = interpretarResultado(resultado.texto, param.micro);
    const previo = campos[param.campo];
    if (previo.valor !== null && leido.valor !== null && Number(previo.valor) !== Number(leido.valor)) {
      advertencias.push(`${f[0].texto} aparece dos veces con valores distintos (${previo.valor} y ${leido.valor}): verifique`);
      campos[param.campo] = { valor: previo.valor, confianza: "baja" };
    } else if (previo.valor === null) {
      campos[param.campo] = { valor: leido.valor, confianza: leido.confianza };
    }
    if (leido.advertencia) advertencias.push(`${f[0].texto}: ${leido.advertencia}`);
  }

  // IRCA (página 2). En el informe de ejemplo los valores van DEBAJO de los encabezados:
  //   Características para IRCA: 3     IRCA Básico:     IRCA Especial:     IRCA:
  //                                    0                0                  0
  // pero también se acepta «IRCA: 85.7142» en la misma línea. «Características para IRCA: 3» es el NÚMERO de
  // características analizadas, no el IRCA.
  let irca: string | null = null;
  for (const l of lineas) {
    const m = l.match(/(?<!para\s)(?<![\wáéíóú])IRCA:\s*(\d+(?:[.,]\d+)?)/i);
    if (m) {
      irca = m[1].replace(",", ".");
      break;
    }
  }
  if (irca === null) {
    const iEnc = lineas.findIndex((l) => norm(l).includes("irca basico:") && /IRCA:\s*$/i.test(l.trimEnd()));
    if (iEnc >= 0) {
      const colIrca = lineas[iEnc].toUpperCase().lastIndexOf("IRCA:");
      const siguiente = filas.slice(iEnc + 1, iEnc + 3).find((f) => f.length > 0) ?? [];
      const cercana = siguiente
        .filter((c) => /^\d+(?:[.,]\d+)?$/.test(c.texto))
        .sort((a, b) => Math.abs(a.col - colIrca) - Math.abs(b.col - colIrca))[0];
      if (cercana && Math.abs(cercana.col - colIrca) <= 12) irca = cercana.texto.replace(",", ".");
    }
  }
  if (irca !== null) campos.irca.valor = irca;
  else advertencias.push("No se encontró el IRCA de la muestra");

  return {
    formato: "B",
    campos,
    codigoPuntoIns: codigoPunto ? Number(codigoPunto[1]) : null,
    puntoTexto,
    advertencias,
  };
}
