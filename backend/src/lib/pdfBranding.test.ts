import { describe, it, expect } from "vitest";
import { textoParaPdf } from "./pdfBranding";

describe("textoParaPdf", () => {
  it("convierte los saltos de línea de Windows (los que dibujaban «Ð») en saltos normales", () => {
    expect(textoParaPdf("Hola\r\nmundo\rfin")).toBe("Hola\nmundo\nfin");
  });

  it("cambia tabs y otros caracteres de control por espacios", () => {
    expect(textoParaPdf("a\tb\u0007c")).toBe("a b c");
  });

  it("conserva tildes, ñ, comillas tipográficas y guiones largos, y quita lo que la fuente no tiene", () => {
    expect(textoParaPdf("Señora Núñez – «agua» “ya” 👍 listo")).toBe("Señora Núñez – «agua» “ya”  listo");
  });
});
