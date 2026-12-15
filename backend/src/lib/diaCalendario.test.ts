import { describe, it, expect } from "vitest";
import { diaDeFecha, fechaDeDia, fechaLegibleDia } from "./diaCalendario";

describe("diaCalendario", () => {
  it("fechaLegibleDia pasa «AAAA-MM-DD» a «DD/MM/AAAA»", () => {
    expect(fechaLegibleDia("2025-07-29")).toBe("29/07/2025");
    expect(fechaLegibleDia(null)).toBeNull();
  });

  it("una fecha guardada como DATE vuelve a su día sin correrse por la zona horaria", () => {
    expect(diaDeFecha(fechaDeDia("2026-01-01"))).toBe("2026-01-01");
    expect(diaDeFecha(fechaDeDia("2026-12-31"))).toBe("2026-12-31");
    expect(diaDeFecha(fechaDeDia("2028-02-29"))).toBe("2028-02-29");
    expect(diaDeFecha(null)).toBeNull();
    expect(diaDeFecha(undefined)).toBeNull();
  });

  it("fechaDeDia es medianoche UTC (como Prisma guarda las columnas DATE)", () => {
    expect(fechaDeDia("2025-07-29").toISOString()).toBe("2025-07-29T00:00:00.000Z");
  });
});
