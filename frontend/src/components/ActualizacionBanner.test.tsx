import { describe, it, expect, beforeEach, afterEach, vi, type Mock } from "vitest";
import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import ActualizacionBanner, { SEGUNDOS_CUENTA, ESPERA_POSPUESTA_MS } from "./ActualizacionBanner";
import { avisarDescarga, avisarNuevaVersion, _reiniciarParaPruebas } from "../lib/actualizacion";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function ponerVisibilidad(estado: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => estado });
}
const boton = (contenedor: HTMLElement, texto: string) =>
  [...contenedor.querySelectorAll("button")].find((b) => b.textContent?.includes(texto)) as HTMLButtonElement | undefined;

describe("ActualizacionBanner", () => {
  let contenedor: HTMLDivElement;
  let raiz: Root;
  let trabajador: { postMessage: Mock<(mensaje: unknown) => void> };

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ version: "9.9.9" }), { status: 200 })));
    _reiniciarParaPruebas(() => {});
    ponerVisibilidad("visible");
    trabajador = { postMessage: vi.fn<(mensaje: unknown) => void>() };
    contenedor = document.createElement("div");
    document.body.appendChild(contenedor);
    raiz = createRoot(contenedor);
    await act(async () => {
      raiz.render(<ActualizacionBanner />);
    });
  });
  afterEach(async () => {
    await act(async () => raiz.unmount());
    contenedor.remove();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  const detectar = () =>
    act(async () => {
      await avisarNuevaVersion(trabajador);
    });
  const pasar = (ms: number) =>
    act(async () => {
      vi.advanceTimersByTime(ms);
    });

  it("no se ve nada mientras no hay versión nueva", () => {
    expect(contenedor.textContent).toBe("");
  });

  it("al detectar una versión nueva muestra el número y la cuenta desde el máximo", async () => {
    await detectar();
    expect(contenedor.textContent).toContain("Hay una versión nueva (v9.9.9)");
    expect(contenedor.textContent).toContain(`${SEGUNDOS_CUENTA} s`);
    expect(boton(contenedor, "Actualizar ahora")).toBeDefined();
  });

  it("mientras la versión nueva baja, avisa sin cuenta ni botones; al quedar lista empieza la cuenta", async () => {
    await act(async () => {
      await avisarDescarga();
    });
    expect(contenedor.textContent).toContain("Hay una versión nueva (v9.9.9)");
    expect(contenedor.textContent).toContain("Descargándola");
    expect(boton(contenedor, "Actualizar ahora")).toBeUndefined();
    await pasar(60_000); // no se actualiza sola mientras baja
    expect(trabajador.postMessage).not.toHaveBeenCalled();
    await detectar();
    expect(contenedor.textContent).toContain(`${SEGUNDOS_CUENTA} s`);
    await pasar(SEGUNDOS_CUENTA * 1000);
    expect(trabajador.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
  });

  it("la cuenta baja un segundo por segundo", async () => {
    await detectar();
    await pasar(5000);
    expect(contenedor.textContent).toContain(`${SEGUNDOS_CUENTA - 5} s`);
    expect(trabajador.postMessage).not.toHaveBeenCalled();
  });

  it("al llegar a cero actualiza sola (le manda SKIP_WAITING al worker)", async () => {
    await detectar();
    await pasar(SEGUNDOS_CUENTA * 1000);
    expect(trabajador.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
    expect(contenedor.textContent).toContain("Actualizando…");
  });

  it("con la pantalla en segundo plano (ej. la cámara abierta) la cuenta se detiene", async () => {
    await detectar();
    await pasar(5000);
    ponerVisibilidad("hidden");
    await pasar(60_000); // un minuto escondida: antes de esto ya habría llegado a cero
    expect(trabajador.postMessage).not.toHaveBeenCalled();
    expect(contenedor.textContent).toContain(`${SEGUNDOS_CUENTA - 5} s`);

    ponerVisibilidad("visible");
    await pasar(1000);
    expect(contenedor.textContent).toContain(`${SEGUNDOS_CUENTA - 6} s`);
  });

  it("«Actualizar ahora» actualiza al instante", async () => {
    await detectar();
    await act(async () => boton(contenedor, "Actualizar ahora")!.click());
    expect(trabajador.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
  });

  it("«Esperar 5 min» esconde el aviso y lo vuelve a mostrar, con la cuenta desde cero, a los 5 min", async () => {
    await detectar();
    await pasar(10_000);
    await act(async () => boton(contenedor, "Esperar 5 min")!.click());
    expect(contenedor.textContent).toBe("");

    await pasar(ESPERA_POSPUESTA_MS - 1000);
    expect(contenedor.textContent).toBe("");
    expect(trabajador.postMessage).not.toHaveBeenCalled();

    await pasar(1000);
    expect(contenedor.textContent).toContain("Hay una versión nueva");
    expect(contenedor.textContent).toContain(`${SEGUNDOS_CUENTA} s`);
  });

  it("si sale una versión aún más nueva durante la cuenta, la cuenta vuelve a empezar", async () => {
    await detectar();
    await pasar((SEGUNDOS_CUENTA - 5) * 1000);
    expect(contenedor.textContent).toContain("en 5 s");
    await detectar();
    expect(contenedor.textContent).toContain(`${SEGUNDOS_CUENTA} s`);
  });
});
