import { describe, it, expect, beforeEach } from "vitest";
import { aplicarColorMarca } from "./colorMarca";

const metaTema = () => document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');

describe("aplicarColorMarca", () => {
  beforeEach(() => {
    metaTema()?.remove();
  });

  it("pone la escala brand-* como variables CSS", () => {
    aplicarColorMarca("#1a7f3c");
    expect(document.documentElement.style.getPropertyValue("--brand-600")).toMatch(/^\d+ \d+ \d+$/);
  });

  it("pone el color de la empresa como color de la barra del celular (theme-color)", () => {
    aplicarColorMarca("#1a7f3c");
    expect(metaTema()?.content).toBe("#1a7f3c");
    // Al cambiar el color (Panel de administración → Empresa) se reutiliza la misma etiqueta.
    aplicarColorMarca("#00487f");
    expect(document.querySelectorAll('meta[name="theme-color"]').length).toBe(1);
    expect(metaTema()?.content).toBe("#00487f");
  });

  it("con un color inválido no toca la barra", () => {
    aplicarColorMarca("azul");
    expect(metaTema()).toBeNull();
  });
});
