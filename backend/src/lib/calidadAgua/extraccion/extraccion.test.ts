import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import PDFDocument from "pdfkit";
import { describe, expect, it } from "vitest";
import { detectarFormato, extraerDePdf, extraerDeTexto } from "./extraer.js";
import { parsearFormatoA } from "./formatoA.js";
import { parsearFormatoB } from "./formatoB.js";
import { resolverPunto, vigenteEn } from "./puntos.js";
import { esEscaneado, interpretarResultado, textoPdf } from "./texto.js";
import type { PuntoCatalogo } from "./tipos.js";

const aqui = path.dirname(fileURLToPath(import.meta.url));
// Texto de los dos PDF de ejemplo reales (pdftotext -layout), con el nombre de quien tomó la muestra anonimizado.
const A = readFileSync(path.join(aqui, "fixtures/formatoA.layout.txt"), "utf8");
const B = readFileSync(path.join(aqui, "fixtures/formatoB.layout.txt"), "utf8");

const PUNTOS: PuntoCatalogo[] = [
  { id: 1, nspm: 117385, nombre: "Barrio La Esmeralda – Inicio red de distribución, antigua Cárcel Municipal, grifo externo", codigoPuntoIns: 3100, activo: true },
  { id: 2, nspm: 117387, nombre: "Barrio Luis Carlos Galán – Instituto Tecnológico del Putumayo, grifo externo", codigoPuntoIns: null, activo: true },
  { id: 3, nspm: 117389, nombre: "Avenida San Francisco – ICBF, grifo externo", codigoPuntoIns: 3500, activo: true },
];

const valores = (campos: Record<string, { valor: string | null }>) => Object.fromEntries(Object.entries(campos).map(([k, v]) => [k, v.valor]));

describe("formato A (FT-LAB-015, PDF real de ejemplo: radicado 50)", () => {
  it("se detecta por su texto visible", () => {
    expect(detectarFormato(A)).toBe("A");
    expect(detectarFormato(B)).toBe("B");
  });

  const r = parsearFormatoA(A);

  it("extrae identificación, fechas y parámetros", () => {
    expect(valores(r.campos)).toEqual({
      fechaToma: "2025-04-29",
      horaToma: null, // este formato no trae hora: sale del acta o se digita
      fechaRecepcion: "2025-04-29",
      codigoMuestra: "50", // sin «Muestra No.»: el código es el radicado
      radicado: "50",
      tomadaPor: "NOMBRE APELLIDO PRUEBA",
      turbiedad: null,
      ph: "6.93",
      cloroResidual: "0.90",
      alcalinidad: "21.90",
      conductividad: "50.00",
      coliformesTotales: null,
      eColi: null,
      irca: "0.00",
    });
  });

  it("une el punto que se parte en varias líneas y lo asocia al ICBF (117389)", () => {
    expect(r.puntoTexto).toContain("BIENESTAR FAMILIAR");
    expect(r.puntoTexto).toContain("GRIFO EXTERNO");
    expect(r.puntoTexto).not.toContain("2025"); // no se cuelan los valores de otras etiquetas
    const punto = resolverPunto(PUNTOS, r);
    expect(punto).toEqual({ puntoId: 3, confianza: "baja" });
  });

  it("en el resultado final todo sale con confianza alta salvo el punto deducido por nombre", () => {
    const e = extraerDeTexto(A, 1, PUNTOS);
    expect(e.metodo).toBe("texto_pdf");
    expect(e.puntoId).toBe(3);
    expect(e.puntoConfianza).toBe("baja");
    expect(Object.values(e.campos).every((c) => c.confianza === "alta")).toBe(true);
    expect(e.advertencias).toEqual([]);
  });

  it("lee turbiedad «No determinado», coliformes «<1» y un IRCA de julio (85,71%)", () => {
    const variante = A.replace(
      /(Conductividad \(uS\/cm\).*\n)/,
      "$1       Turbiedad (NTU)                  No determinado                <=2 NTU                  Nefelometrico\n" +
        "       Coliformes Totales (NMP)                <1                       0                       Filtracion\n" +
        "       Coliformes Fecales (NMP)                <1                       0                       Filtracion\n"
    ).replace("0,00%", "85,71%");
    const c = parsearFormatoA(variante).campos;
    expect(c.turbiedad.valor).toBeNull();
    expect(c.coliformesTotales.valor).toBe("0");
    expect(c.eColi.valor).toBe("0");
    expect(c.irca.valor).toBe("85.71");
  });

  it("avisa cuando falta algo y no inventa valores", () => {
    const sinTabla = A.slice(0, A.indexOf("Parámetro"));
    const rr = parsearFormatoA(sinTabla);
    expect(rr.campos.ph.valor).toBeNull();
    expect(rr.advertencias.join(" ")).toMatch(/tabla de parámetros/);
    expect(rr.advertencias.join(" ")).toMatch(/IRCA/);
  });
});

describe("formato B (INS, PDF real de ejemplo: muestra 268087)", () => {
  const r = parsearFormatoB(B);

  it("extrae identificación, hora de toma y parámetros", () => {
    expect(valores(r.campos)).toEqual({
      fechaToma: "2025-05-28",
      horaToma: "11:56",
      fechaRecepcion: "2025-05-28",
      codigoMuestra: "268087", // «Muestra No.»
      radicado: "72", // «Código Laboratorio» (no el «Código: 31» del laboratorio ni el «Código Punto»)
      tomadaPor: "NOMBRE PRUEBA APELLIDO",
      turbiedad: null,
      ph: "7.03",
      cloroResidual: "0.9",
      alcalinidad: "28.9",
      conductividad: "52.5",
      coliformesTotales: null,
      eColi: null,
      irca: "0", // en la página 2, debajo del encabezado «IRCA:»
    });
  });

  it("reconoce el punto por su código del INS (3500 = ICBF) con confianza alta", () => {
    expect(r.codigoPuntoIns).toBe(3500);
    expect(resolverPunto(PUNTOS, r)).toEqual({ puntoId: 3, confianza: "alta" });
  });

  it("no confunde «Características para IRCA: 3» con el IRCA", () => {
    expect(r.campos.irca.valor).toBe("0");
    const soloConteo = B.replace(/^(\s+)0(\s+)0(\s+)0$/m, "");
    expect(parsearFormatoB(soloConteo).campos.irca.valor).toBeNull();
  });

  it("lee el IRCA de julio en la fila de valores (85.7142) y cloro 2.07", () => {
    const julio = B.replace(/(Cloro Residual Libre\s+SM 4500-Cl F\s+)0\.9/, "$12.07").replace(/^(\s+0\s+0\s+)0$/m, "$185.7142");
    const c = parsearFormatoB(julio).campos;
    expect(c.irca.valor).toBe("85.7142");
    expect(c.cloroResidual.valor).toBe("2.07");
  });

  it("también lee «IRCA: 85.7142» cuando el valor viene en la misma línea", () => {
    const mismaLinea = B.replace(/IRCA:[ ]*\n\s+0\s+0\s+0\n/, "IRCA: 85.7142\n");
    expect(parsearFormatoB(mismaLinea).campos.irca.valor).toBe("85.7142");
  });

  it("lee coliformes y E. coli (<1 → 0) y turbiedad cuando el informe los trae", () => {
    const conMicro = B.replace(
      /(Alcalinidad Total.*\n.*\(INDICADOR\)\n)/,
      "$1  Turbiedad                    SM 2130 B                  0.45                 UNT                    0 A 2                  Aceptable\n" +
        "  Coliformes Totales          Filtracion membrana          <1                 UFC/100 mL               0                      Aceptable\n" +
        "  Escherichia coli            Filtracion membrana          <1                 UFC/100 mL               0                      Aceptable\n"
    );
    const c = parsearFormatoB(conMicro).campos;
    expect(c.turbiedad.valor).toBe("0.45");
    expect(c.coliformesTotales.valor).toBe("0");
    expect(c.eColi.valor).toBe("0");
  });

  it("el resultado final trae el punto resuelto y sin advertencias", () => {
    const e = extraerDeTexto(B, 2, PUNTOS);
    expect(e).toMatchObject({ formato: "B", metodo: "texto_pdf", puntoId: 3, puntoConfianza: "alta", advertencias: [] });
  });
});

describe("OCR y texto no reconocido", () => {
  it("el texto leído por OCR se marca entero con confianza baja", () => {
    const e = extraerDeTexto(B, 2, PUNTOS, "ocr");
    expect(e.metodo).toBe("ocr");
    expect(Object.values(e.campos).every((c) => c.confianza === "baja")).toBe(true);
    expect(e.puntoConfianza).toBe("baja");
  });

  it("un texto de otro tipo no se interpreta: extracción vacía con aviso", () => {
    const e = extraerDeTexto("Factura de venta No. 123\nTotal 50.000", 1, PUNTOS);
    expect(e.formato).toBeNull();
    expect(e.metodo).toBe("ninguno");
    expect(Object.values(e.campos).every((c) => c.valor === null)).toBe(true);
    expect(e.advertencias[0]).toMatch(/formato/);
  });
});

describe("resolverPunto", () => {
  it("por nombre: reconoce La Esmeralda y el Instituto Tecnológico", () => {
    expect(resolverPunto(PUNTOS, { codigoPuntoIns: null, puntoTexto: "BARRIO LA ESMERALDA INICIO RED DE DISTRIBUCION GRIFO EXTERNO" }).puntoId).toBe(1);
    expect(resolverPunto(PUNTOS, { codigoPuntoIns: null, puntoTexto: "BARRIO LUIS CARLOS GALAN INSTITUTO TECNOLOGICO DEL PUTUMAYO" }).puntoId).toBe(2);
  });

  it("no adivina: un texto genérico o vacío queda sin resolver", () => {
    expect(resolverPunto(PUNTOS, { codigoPuntoIns: null, puntoTexto: "GRIFO EXTERNO" }).puntoId).toBeNull();
    expect(resolverPunto(PUNTOS, { codigoPuntoIns: null, puntoTexto: null }).puntoId).toBeNull();
    expect(resolverPunto(PUNTOS, { codigoPuntoIns: 9999, puntoTexto: null }).puntoId).toBeNull();
  });

  it("ignora los puntos inactivos al buscar por nombre", () => {
    const sinIcbf = PUNTOS.map((p) => (p.id === 3 ? { ...p, activo: false } : p));
    expect(resolverPunto(sinIcbf, { codigoPuntoIns: null, puntoTexto: "AVENIDA SAN FRANCISCO ICBF" }).puntoId).toBeNull();
  });
});

describe("interpretarResultado", () => {
  it.each([
    ["6,93", false, "6.93"],
    ["0.90", false, "0.90"],
    ["No determinado", false, null],
    ["", false, null],
    ["<1", true, "0"],
    ["< 1", true, "0"],
    ["Ausencia", true, "0"],
  ])("%j (micro=%s) → %j", (crudo, micro, esperado) => {
    expect(interpretarResultado(crudo, micro).valor).toBe(esperado);
  });

  it("un «<x» distinto de <1 no se convierte en número: queda vacío con aviso", () => {
    const r = interpretarResultado("<0,5", false);
    expect(r.valor).toBeNull();
    expect(r.confianza).toBe("baja");
    expect(r.advertencia).toMatch(/<0,5/);
  });
});

// ── Integración con poppler (pdftotext / pdfinfo) ────────────────────────────────────────────────
function hayPoppler(): boolean {
  try {
    execFileSync("pdftotext", ["-v"], { stdio: "ignore" });
    return true;
  } catch (e: any) {
    return e?.status !== undefined && e.code !== "ENOENT";
  }
}

function crearPdf(escribir: (doc: PDFKit.PDFDocument) => void): Promise<Buffer> {
  return new Promise((resolve) => {
    const doc = new PDFDocument({ margin: 40 });
    const partes: Buffer[] = [];
    doc.on("data", (c: Buffer) => partes.push(c));
    doc.on("end", () => resolve(Buffer.concat(partes)));
    escribir(doc);
    doc.end();
  });
}

describe.skipIf(!hayPoppler())("lectura de PDF con poppler", () => {
  it("lee el texto y cuenta las páginas de un PDF con texto", async () => {
    const pdf = await crearPdf((doc) => {
      doc.fontSize(12).text("Informe de prueba de calidad de agua, pagina uno con texto suficiente para no ser un escaneo.");
      doc.addPage().text("Segunda pagina con mas texto de prueba para el conteo de caracteres por pagina.");
    });
    const { texto, paginas } = await textoPdf(pdf);
    expect(paginas).toBe(2);
    expect(texto).toContain("Informe de prueba");
    expect(esEscaneado(texto, paginas)).toBe(false);
  });

  it("un PDF sin texto (como un escaneo) se detecta y devuelve una extracción vacía con aviso", async () => {
    const pdf = await crearPdf((doc) => {
      doc.rect(50, 50, 200, 100).fill("#cccccc"); // solo gráficos, sin una letra
    });
    const { texto, paginas } = await textoPdf(pdf);
    expect(esEscaneado(texto, paginas)).toBe(true);
    const e = await extraerDePdf(pdf, PUNTOS);
    expect(e).toMatchObject({ formato: null, metodo: "ninguno" });
    expect(e.advertencias[0]).toMatch(/escaneado/);
  });

  it("rechaza un archivo que no es PDF", async () => {
    await expect(textoPdf(Buffer.from("esto no es un pdf"))).rejects.toThrow(/PDF/);
  });
});

// ── Puntos que cambian de un año a otro ─────────────────────────────────────────────────────────
describe("resolverPunto con vigencia (los puntos cambian por año)", () => {
  const d = (s: string) => new Date(`${s}T00:00:00.000Z`);
  // 2025-2026: ICBF (NSPM 100). Desde 2027 se muestrea en otro grifo del mismo sitio: NSPM nuevo (200) y el INS le
  // reasigna el MISMO código 3500 al punto nuevo. Un punto de 2024 que hoy está cerrado e inactivo (NSPM 50).
  const POR_ANIOS: PuntoCatalogo[] = [
    { id: 10, nspm: 50, nombre: "Barrio El Progreso – tanque viejo, grifo externo", codigoPuntoIns: 2100, activo: false, vigenteDesde: d("2023-01-01"), vigenteHasta: d("2024-12-31") },
    { id: 11, nspm: 100, nombre: "Avenida San Francisco – ICBF, grifo externo", codigoPuntoIns: 3500, activo: false, vigenteDesde: d("2025-01-01"), vigenteHasta: d("2026-12-31") },
    { id: 12, nspm: 200, nombre: "Avenida San Francisco – ICBF, grifo del patio", codigoPuntoIns: 3500, activo: true, vigenteDesde: d("2027-01-01"), vigenteHasta: null },
  ];

  it("el mismo código del INS se resuelve al punto que estaba vigente en la fecha de la muestra", () => {
    expect(resolverPunto(POR_ANIOS, { codigoPuntoIns: 3500, puntoTexto: null, fecha: "2025-06-10" })).toEqual({ puntoId: 11, confianza: "alta" });
    expect(resolverPunto(POR_ANIOS, { codigoPuntoIns: 3500, puntoTexto: null, fecha: "2027-03-02" })).toEqual({ puntoId: 12, confianza: "alta" });
  });

  it("los extremos de la vigencia son inclusivos", () => {
    expect(resolverPunto(POR_ANIOS, { codigoPuntoIns: 3500, puntoTexto: null, fecha: "2026-12-31" }).puntoId).toBe(11);
    expect(resolverPunto(POR_ANIOS, { codigoPuntoIns: 3500, puntoTexto: null, fecha: "2027-01-01" }).puntoId).toBe(12);
  });

  it("un informe viejo se asocia a un punto de hoy «inactivo»: se busca por vigencia, no por activo", () => {
    expect(resolverPunto(POR_ANIOS, { codigoPuntoIns: null, puntoTexto: "BARRIO EL PROGRESO TANQUE VIEJO GRIFO EXTERNO", fecha: "2024-05-05" })).toEqual({ puntoId: 10, confianza: "baja" });
  });

  it("por nombre, entre dos puntos parecidos gana el que estaba vigente ese año", () => {
    const texto = "AVENIDA SAN FRANCISCO ICBF GRIFO";
    expect(resolverPunto(POR_ANIOS, { codigoPuntoIns: null, puntoTexto: texto, fecha: "2025-09-01" }).puntoId).toBe(11);
    expect(resolverPunto(POR_ANIOS, { codigoPuntoIns: null, puntoTexto: texto, fecha: "2028-01-15" }).puntoId).toBe(12);
  });

  it("sin fecha solo se consideran los puntos activos", () => {
    expect(resolverPunto(POR_ANIOS, { codigoPuntoIns: 3500, puntoTexto: null }).puntoId).toBe(12);
  });

  it("un código que existe pero no estaba vigente ese día se sugiere con baja confianza y un aviso", () => {
    const soloViejo = POR_ANIOS.filter((p) => p.id === 11);
    const r = resolverPunto(soloViejo, { codigoPuntoIns: 3500, puntoTexto: null, fecha: "2028-02-02" });
    expect(r).toMatchObject({ puntoId: 11, confianza: "baja" });
    expect(r.motivo).toMatch(/no estaba vigente/);
  });

  it("si no hay ningún punto vigente en esa fecha, lo dice (hay que crear el punto)", () => {
    const cerrados = POR_ANIOS.filter((p) => p.id !== 12);
    const r = resolverPunto(cerrados, { codigoPuntoIns: null, puntoTexto: null, fecha: "2030-01-01" });
    expect(r.puntoId).toBeNull();
    expect(r.motivo).toMatch(/No hay puntos vigentes/);
  });

  it("dos puntos vigentes con el mismo nombre no se desempatan al azar", () => {
    const iguales: PuntoCatalogo[] = [
      { id: 1, nspm: 1, nombre: "Barrio Centro – tanque principal", codigoPuntoIns: null, activo: true, vigenteDesde: null, vigenteHasta: null },
      { id: 2, nspm: 2, nombre: "Barrio Centro – tanque principal", codigoPuntoIns: null, activo: true, vigenteDesde: null, vigenteHasta: null },
    ];
    expect(resolverPunto(iguales, { codigoPuntoIns: null, puntoTexto: "BARRIO CENTRO TANQUE PRINCIPAL", fecha: "2026-01-01" }).puntoId).toBeNull();
  });

  it("el informe completo usa la fecha de toma extraída para elegir el punto", () => {
    // El formato B trae «Código Punto: 3500» y fecha de toma 2025/05/28: con dos puntos que comparten ese código,
    // el vigente en 2025 es el 11, no el 12 (que arranca en 2027).
    const e = extraerDeTexto(B, 2, POR_ANIOS);
    expect(e.puntoId).toBe(11);
    expect(e.puntoConfianza).toBe("alta");
  });
});

describe("vigenteEn", () => {
  const d = (s: string) => new Date(`${s}T00:00:00.000Z`);
  it("sin fecha o sin límites, siempre vigente", () => {
    expect(vigenteEn({ vigenteDesde: null, vigenteHasta: null }, "2030-01-01")).toBe(true);
    expect(vigenteEn({ vigenteDesde: d("2030-01-01"), vigenteHasta: null }, null)).toBe(true);
  });
  it("respeta desde y hasta", () => {
    const p = { vigenteDesde: d("2025-01-01"), vigenteHasta: d("2025-12-31") };
    expect(vigenteEn(p, "2024-12-31")).toBe(false);
    expect(vigenteEn(p, "2025-01-01")).toBe(true);
    expect(vigenteEn(p, "2025-12-31")).toBe(true);
    expect(vigenteEn(p, "2026-01-01")).toBe(false);
  });
});
