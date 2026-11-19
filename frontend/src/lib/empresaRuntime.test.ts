import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

// empresaRuntime guarda su estado en variables de módulo: cada prueba lo importa de cero.
async function cargarModulo() {
  vi.resetModules();
  return import("./empresaRuntime");
}

const EMPRESA_CONFIGURADA = {
  nombre: "Asociación de Usuarios Demo",
  nombreCorto: "Demo",
  colorMarca: "#112233",
  tieneLogo: true,
  dominioPqrs: "pqrs.demo.test",
  configurado: true,
  actualizadoEn: "2026-11-01T00:00:00.000Z",
};

function respuestaJson(cuerpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });
}

describe("cargarEmpresaPublica", () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("con el servidor responde: usa los datos, los marca verificados y deja una copia", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(respuestaJson(EMPRESA_CONFIGURADA)));
    const { cargarEmpresaPublica } = await cargarModulo();

    const empresa = await cargarEmpresaPublica();

    expect(empresa.verificada).toBe(true);
    expect(empresa.configurado).toBe(true);
    expect(empresa.nombre).toBe("Asociación de Usuarios Demo");
    expect(JSON.parse(localStorage.getItem("medidores_empresa_publica")!).nombre).toBe("Asociación de Usuarios Demo");
  });

  it("sin internet y con copia guardada: conserva la identidad y sigue configurada (no vuelve al wizard)", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(respuestaJson(EMPRESA_CONFIGURADA)));
    await (await cargarModulo()).cargarEmpresaPublica();

    // Segunda apertura de la app, sin red.
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const { cargarEmpresaPublica } = await cargarModulo();
    const empresa = await cargarEmpresaPublica();

    expect(empresa.verificada).toBe(false);
    expect(empresa.configurado).toBe(true);
    expect(empresa.nombre).toBe("Asociación de Usuarios Demo");
    expect(empresa.colorMarca).toBe("#112233");
    expect(empresa.dominioPqrs).toBe("pqrs.demo.test");
  });

  it("sin internet y sin copia: valores por defecto pero NO verificada (así no se muestra el wizard)", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const { cargarEmpresaPublica } = await cargarModulo();

    const empresa = await cargarEmpresaPublica();

    expect(empresa.verificada).toBe(false);
    expect(empresa.configurado).toBe(false);
    expect(empresa.colorMarca).toBe("#00487f");
  });

  it("un error del servidor (ej. 530 del túnel) se trata como sin respuesta y no pisa la copia", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(respuestaJson(EMPRESA_CONFIGURADA)));
    await (await cargarModulo()).cargarEmpresaPublica();

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("tunnel error", { status: 530 })));
    const { cargarEmpresaPublica } = await cargarModulo();
    const empresa = await cargarEmpresaPublica();

    expect(empresa.verificada).toBe(false);
    expect(empresa.nombre).toBe("Asociación de Usuarios Demo");
    expect(JSON.parse(localStorage.getItem("medidores_empresa_publica")!).configurado).toBe(true);
  });

  it("un servidor que no responde no deja la app colgada: corta a los 4 s y usa la copia", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(respuestaJson(EMPRESA_CONFIGURADA)));
    await (await cargarModulo()).cargarEmpresaPublica();

    vi.useFakeTimers();
    // Se cuelga hasta que se aborta la petición, como un wifi sin internet.
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init?: RequestInit) => {
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
        });
      })
    );
    const { cargarEmpresaPublica } = await cargarModulo();
    const promesa = cargarEmpresaPublica();
    await vi.advanceTimersByTimeAsync(4000);
    const empresa = await promesa;

    expect(empresa.verificada).toBe(false);
    expect(empresa.nombre).toBe("Asociación de Usuarios Demo");
  });

  it("si el servidor SÍ dice que no está configurado, queda verificada y sin configurar (el wizard sí aplica)", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(respuestaJson({ configurado: false })));
    const { cargarEmpresaPublica } = await cargarModulo();

    const empresa = await cargarEmpresaPublica();

    expect(empresa.verificada).toBe(true);
    expect(empresa.configurado).toBe(false);
  });

  it("una copia dañada en localStorage se ignora sin romper el arranque", async () => {
    localStorage.setItem("medidores_empresa_publica", "{no es json");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const { cargarEmpresaPublica } = await cargarModulo();

    const empresa = await cargarEmpresaPublica();

    expect(empresa.verificada).toBe(false);
    expect(empresa.configurado).toBe(false);
  });
});
