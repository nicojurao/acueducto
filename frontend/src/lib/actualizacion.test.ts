import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { avisarDescarga, descargaFallida, avisarNuevaVersion, aplicarActualizacion, iniciarVigilanciaDeVersion, obtenerAviso, suscribirAviso, _reiniciarParaPruebas } from "./actualizacion";

function trabajadorFalso() {
  return { postMessage: vi.fn() };
}
function respuestaVersion(version: string) {
  return new Response(JSON.stringify({ version, compilacion: "2026-11-19T00:00:00.000Z" }), { status: 200 });
}

describe("actualizacion", () => {
  let recargar: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    recargar = vi.fn();
    _reiniciarParaPruebas(recargar as unknown as () => void);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("sin aviso al arrancar", () => {
    expect(obtenerAviso()).toBeNull();
  });

  it("al detectar una versión nueva avisa y completa el número publicado", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(respuestaVersion("9.9.9")));
    const avisos: unknown[] = [];
    suscribirAviso(() => avisos.push(obtenerAviso()));

    await avisarNuevaVersion(trabajadorFalso());

    expect(avisos.length).toBe(2); // primero sin número, luego con número
    expect(obtenerAviso()?.versionNueva).toBe("9.9.9");
  });

  it("si no se puede consultar la versión (sin red) el aviso sale igual, sin número", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await avisarNuevaVersion(trabajadorFalso());
    expect(obtenerAviso()).not.toBeNull();
    expect(obtenerAviso()?.versionNueva).toBeNull();
  });

  it("si /version.json devuelve otra cosa (ej. el index.html de un build viejo) no rompe", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html></html>", { status: 200 })));
    await avisarNuevaVersion(trabajadorFalso());
    expect(obtenerAviso()?.versionNueva).toBeNull();
  });

  it("si la versión publicada es la misma que ya corre, no muestra número", async () => {
    // En pruebas la versión en ejecución es "dev".
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(respuestaVersion("dev")));
    await avisarNuevaVersion(trabajadorFalso());
    expect(obtenerAviso()?.versionNueva).toBeNull();
  });

  it("una versión aún más nueva reemplaza el aviso (id distinto → la cuenta vuelve a empezar)", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(respuestaVersion("1.5.0")));
    await avisarNuevaVersion(trabajadorFalso());
    const primero = obtenerAviso()!.id;
    await avisarNuevaVersion(trabajadorFalso());
    expect(obtenerAviso()!.id).toBeGreaterThan(primero);
  });

  it("apenas se detecta, avisa mientras baja (sin cuenta) y al quedar lista conserva el número", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(respuestaVersion("9.9.9")));
    await avisarDescarga();
    expect(obtenerAviso()).toMatchObject({ lista: false, versionNueva: "9.9.9" });
    const idBajando = obtenerAviso()!.id;
    await avisarNuevaVersion(trabajadorFalso());
    expect(obtenerAviso()).toMatchObject({ lista: true, versionNueva: "9.9.9" });
    expect(obtenerAviso()!.id).toBeGreaterThan(idBajando); // id nuevo → empieza la cuenta
  });

  it("si la descarga falla, se quita el aviso de «bajando»", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("x")));
    await avisarDescarga();
    descargaFallida();
    expect(obtenerAviso()).toBeNull();
  });

  it("una descarga nueva no interrumpe una versión que ya está lista con su cuenta corriendo", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(respuestaVersion("9.9.9")));
    await avisarNuevaVersion(trabajadorFalso());
    const lista = obtenerAviso();
    await avisarDescarga();
    descargaFallida();
    expect(obtenerAviso()).toBe(lista);
  });

  it("aplicarActualizacion le manda SKIP_WAITING al worker que espera, una sola vez", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("x")));
    const trabajador = trabajadorFalso();
    await avisarNuevaVersion(trabajador);

    aplicarActualizacion();
    aplicarActualizacion();

    expect(trabajador.postMessage).toHaveBeenCalledTimes(1);
    expect(trabajador.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
    expect(recargar).not.toHaveBeenCalled(); // la recarga la dispara controllerchange
  });

  it("si el worker no toma el control, recarga igual a los 4 s", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("x")));
    await avisarNuevaVersion(trabajadorFalso());
    aplicarActualizacion();

    vi.advanceTimersByTime(3900);
    expect(recargar).not.toHaveBeenCalled();
    vi.advanceTimersByTime(200);
    expect(recargar).toHaveBeenCalledTimes(1);
  });

  it("sin worker en espera, recarga de una vez", () => {
    aplicarActualizacion();
    expect(recargar).toHaveBeenCalledTimes(1);
  });
});

// Simula navigator.serviceWorker para comprobar CUÁNDO se recarga la página al cambiar de worker.
describe("recarga al tomar el control un worker nuevo (controllerchange)", () => {
  let recargar: ReturnType<typeof vi.fn>;
  let manejadores: Record<string, () => void>;

  function simularServiceWorker(conControladorPrevio: boolean) {
    manejadores = {};
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: {
        controller: conControladorPrevio ? {} : null,
        register: () => new Promise(() => {}), // nunca resuelve: acá solo importa controllerchange
        addEventListener: (tipo: string, fn: () => void) => {
          manejadores[tipo] = fn;
        },
      },
    });
    iniciarVigilanciaDeVersion();
  }

  beforeEach(() => {
    recargar = vi.fn();
    _reiniciarParaPruebas(recargar as unknown as () => void);
  });
  afterEach(() => {
    delete (navigator as unknown as { serviceWorker?: unknown }).serviceWorker;
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("tras «actualizar», en cuanto el worker nuevo toma el control recarga AL INSTANTE (no espera el plazo de seguridad)", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("x")));
    simularServiceWorker(true);
    await avisarNuevaVersion(trabajadorFalso());

    aplicarActualizacion();
    expect(recargar).not.toHaveBeenCalled();
    manejadores.controllerchange();

    expect(recargar).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(10_000); // el plazo de seguridad no vuelve a recargar
    expect(recargar).toHaveBeenCalledTimes(1);
  });

  it("si otra pestaña activó la versión nueva, esta también se recarga", () => {
    simularServiceWorker(true);
    manejadores.controllerchange();
    expect(recargar).toHaveBeenCalledTimes(1);
  });

  it("la primera instalación (no había worker previo) NO recarga la página", () => {
    simularServiceWorker(false);
    manejadores.controllerchange();
    expect(recargar).not.toHaveBeenCalled();
  });
});
