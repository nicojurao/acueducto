import { describe, it, expect, vi } from "vitest";

// marcaEmpresa importa la caché de empresa (Prisma) y el almacenamiento (MinIO): aquí solo se prueban
// las funciones de color, así que esas dependencias se reemplazan por dobles vacíos.
vi.mock("./empresaCache.js", () => ({ obtenerEmpresa: vi.fn(), alCambiarEmpresa: vi.fn() }));
vi.mock("./storage.js", () => ({ leerBuffer: vi.fn() }));

const { colorValido, mezclarColor, hexAArgb, marcaActual, COLOR_MARCA_POR_DEFECTO } = await import("./marcaEmpresa");

describe("colores de marca", () => {
  it("un color inválido o vacío cae al color por defecto", () => {
    expect(colorValido("#1A7F3C")).toBe("#1a7f3c");
    expect(colorValido("rojo")).toBe(COLOR_MARCA_POR_DEFECTO);
    expect(colorValido("")).toBe(COLOR_MARCA_POR_DEFECTO);
    expect(colorValido(null)).toBe(COLOR_MARCA_POR_DEFECTO);
  });

  it("mezcla dos colores", () => {
    expect(mezclarColor("#000000", "#ffffff", 0)).toBe("#000000");
    expect(mezclarColor("#000000", "#ffffff", 1)).toBe("#ffffff");
    expect(mezclarColor("#000000", "#ffffff", 0.5)).toBe("#808080");
    // El fondo claro del azul de ACBUM queda casi igual al que tenía fijo antes (#eef5fb).
    expect(mezclarColor("#00487f", "#ffffff", 0.93)).toBe("#edf2f6");
  });

  it("pasa a ARGB para ExcelJS", () => {
    expect(hexAArgb("#00487f")).toBe("FF00487F");
    expect(hexAArgb("malo")).toBe("FF00487F");
  });

  it("sin empresa cargada, la marca es la de por defecto y sin logo", () => {
    expect(marcaActual().color).toBe(COLOR_MARCA_POR_DEFECTO);
    expect(marcaActual().logoPng).toBeNull();
  });
});
