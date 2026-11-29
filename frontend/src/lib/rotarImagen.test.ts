import { describe, it, expect } from "vitest";
import { dimensionesGiradas, siguienteGiro } from "./rotarImagen";

describe("rotarImagen", () => {
  it("cada toque suma 90° y vuelve a 0 después de 270°", () => {
    expect([0, 90, 180, 270].map(siguienteGiro)).toEqual([90, 180, 270, 0]);
  });

  it("a 90° y 270° se intercambian ancho y alto; a 0° y 180° no", () => {
    expect(dimensionesGiradas(2000, 1500, 90)).toEqual({ ancho: 1500, alto: 2000 });
    expect(dimensionesGiradas(2000, 1500, 270)).toEqual({ ancho: 1500, alto: 2000 });
    expect(dimensionesGiradas(2000, 1500, 180)).toEqual({ ancho: 2000, alto: 1500 });
    expect(dimensionesGiradas(2000, 1500, 0)).toEqual({ ancho: 2000, alto: 1500 });
  });
});
