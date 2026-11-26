import { describe, it, expect, vi } from "vitest";
import CODIGO from "../../public/sw-extra.js?raw";

// public/sw-extra.js corre dentro del service worker: acá se ejecuta con un `self` y un `caches`
// falsos (como parámetros de una función, que tapan a los globales) para comprobar cuándo se activa
// solo y cuándo espera.

function cargarServiceWorker(cachesExistentes: string[], hostname = "operativo.acbum.com.co") {
  const nombres = new Set(cachesExistentes);
  const caches = {
    has: vi.fn(async (n: string) => nombres.has(n)),
    open: vi.fn(async (n: string) => {
      nombres.add(n);
      return {};
    }),
  };
  const manejadores: Record<string, (e: unknown) => void> = {};
  const self = {
    addEventListener: (tipo: string, fn: (e: unknown) => void) => {
      manejadores[tipo] = fn;
    },
    skipWaiting: vi.fn(async () => {}),
    location: { hostname },
  };
  new Function("self", "caches", CODIGO)(self, caches);
  // Dispara un evento del ciclo de vida y espera lo que el worker pidió con waitUntil.
  async function disparar(tipo: "install" | "activate") {
    let pendiente: Promise<unknown> = Promise.resolve();
    manejadores[tipo]({ waitUntil: (p: Promise<unknown>) => (pendiente = p) });
    await pendiente;
  }
  return { self, caches, nombres, disparar };
}

describe("sw-extra.js (paso de la versión que se activaba sola a la de cuenta regresiva)", () => {
  it("sin marca (el worker anterior era el viejo): al instalarse se activa de inmediato", async () => {
    const sw = cargarServiceWorker([]);
    await sw.disparar("install");
    expect(sw.self.skipWaiting).toHaveBeenCalledTimes(1);
  });

  it("con marca (ya corrió uno de esta generación): al instalarse ESPERA, no se activa solo", async () => {
    const sw = cargarServiceWorker(["fluvi-actualizacion-gradual"]);
    await sw.disparar("install");
    expect(sw.self.skipWaiting).not.toHaveBeenCalled();
  });

  it("al activarse deja la marca", async () => {
    const sw = cargarServiceWorker([]);
    await sw.disparar("activate");
    expect(sw.nombres.has("fluvi-actualizacion-gradual")).toBe(true);
  });

  it("en los sitios públicos (pqrs, calidad) NUNCA se activa a la fuerza, aunque no haya marca", async () => {
    // Caso real: el formulario de radicar PQR se recargaba solo mientras el ciudadano escribía la cédula.
    for (const sitio of ["pqrs.acbum.com.co", "calidad.acbum.com.co", "PQRS.otro-acueducto.co"]) {
      const sw = cargarServiceWorker([], sitio);
      await sw.disparar("install");
      expect(sw.self.skipWaiting).not.toHaveBeenCalled();
    }
  });

  it("en la app operativa sí hace la transición (se activa una vez si no hay marca)", async () => {
    const sw = cargarServiceWorker([], "operativo.acbum.com.co");
    await sw.disparar("install");
    expect(sw.self.skipWaiting).toHaveBeenCalledTimes(1);
  });

  it("en un sitio público, al activarse (cuando el visitante cerró la página) igual deja la marca", async () => {
    const sw = cargarServiceWorker([], "pqrs.acbum.com.co");
    await sw.disparar("activate");
    expect(sw.nombres.has("fluvi-actualizacion-gradual")).toBe(true);
  });

  it("recorrido completo: la 1.ª versión se activa sola y deja la marca; la 2.ª espera", async () => {
    // Misma "base de datos de cachés" para las dos versiones, como en el navegador.
    const compartidos = new Set<string>();
    const primera = cargarServiceWorker([]);
    await primera.disparar("install");
    await primera.disparar("activate");
    primera.nombres.forEach((n) => compartidos.add(n));

    const segunda = cargarServiceWorker([...compartidos]);
    await segunda.disparar("install");
    expect(primera.self.skipWaiting).toHaveBeenCalledTimes(1);
    expect(segunda.self.skipWaiting).not.toHaveBeenCalled();
  });
});
