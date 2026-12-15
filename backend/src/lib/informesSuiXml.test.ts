import { describe, it, expect } from "vitest";
import { ErrorInformeSui } from "./informesSui";
import { nombreXmlContinuidad, validarInstancia, xmlContinuidad } from "./informesSuiXml";

const xml = xmlContinuidad({ instancia: "1234567", anio: 2026, residenciales: 100, noResidenciales: 5, horas: 713.5 });

describe("XML del informe 51", () => {
  it("lleva el número de instancia, el año y los tres valores en sus celdas", () => {
    expect(xml).toContain("<NumInstancia>1234567</NumInstancia>");
    expect(xml).toContain("<AgnoGeneracion>2026</AgnoGeneracion>");
    const celdas = [...xml.matchAll(/<IdCelda>(\d+)<\/IdCelda>\r\n\s+<Tipo>(\w)<\/Tipo>\r\n\s+<Valor>([^<]*)<\/Valor>/g)].map((m) => m.slice(1, 4));
    expect(celdas).toEqual([
      ["27", "N", "100"],
      ["28", "N", "5"],
      ["29", "R", "713.5"],
    ]);
  });

  it("las horas enteras van sin decimales", () => {
    expect(xmlContinuidad({ instancia: "1", anio: 2026, residenciales: 1, noResidenciales: 0, horas: 736 })).toContain("<Valor>736</Valor>");
  });

  it("conserva el formato de la plataforma: líneas de Windows, espacios finales, sin salto al final y sin declaración XML", () => {
    expect(xml.startsWith("<Estructura> \r\n   <Titulo>p_tac_continuidadOfertaAcueducto</Titulo>\r\n")).toBe(true);
    expect(xml.endsWith("      </Dato>\r\n   </Contenido> \r\n</Estructura> ")).toBe(true);
    expect(xml.split("\r\n")).toHaveLength(25);
    expect(xml.replace(/\r\n/g, "")).not.toContain("\n");
    expect(xml).not.toContain("<?xml");
  });

  it("las etiquetas llevan el carácter U+0096 de la plataforma", () => {
    expect(xml.match(/\u0096/g)).toHaveLength(3);
    expect(xml).toContain("abastecidos \u0096 clkr.");
  });

  it("el nombre del archivo es título + instancia + año", () => {
    expect(nombreXmlContinuidad("1234567", 2026)).toBe("p_tac_continuidadOfertaAcueducto12345672026.xml");
  });
});

describe("validarInstancia", () => {
  it("acepta solo números (con espacios alrededor)", () => {
    expect(validarInstancia(" 8000001 ")).toBe("8000001");
  });

  it("rechaza vacío, letras, signos y cualquier cosa que ensucie el XML o el nombre del archivo", () => {
    for (const malo of [undefined, null, "", "  ", "12a", "-5", "1.5", "1<2", "../1", "1234567890123", ["1"], 123]) {
      expect(() => validarInstancia(malo), String(malo)).toThrow(ErrorInformeSui);
    }
  });
});
