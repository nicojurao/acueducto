import { describe, it, expect } from "vitest";
import { comparadorPqrs, leerOrdenPqrs } from "./ordenPqrs";

const pqr = (id: string, estado: string, dia: number, extra: { nombre?: string; documento?: string | null; numeroRadicado?: string | null } = {}) => ({
  id,
  estado,
  createdAt: new Date(Date.UTC(2026, 10, dia, 12)),
  numeroRadicado: extra.numeroRadicado === undefined ? `PQR-202611${String(dia).padStart(2, "0")}001` : extra.numeroRadicado,
  nombre: extra.nombre ?? "Ana",
  documento: extra.documento === undefined ? "100" : extra.documento,
});

const ids = (lista: { id: string }[]) => lista.map((p) => p.id);

describe("orden de PQRS", () => {
  const lista = [
    pqr("resuelta-vieja", "resuelta", 2),
    pqr("radicada-vieja", "radicada", 3),
    pqr("cerrada", "cerrada", 20),
    pqr("proceso", "en_proceso", 10),
    pqr("radicada-nueva", "radicada", 25),
    pqr("resuelta-nueva", "resuelta", 22),
  ];

  it("por defecto: radicadas, en proceso, resueltas y cerradas, la más reciente primero en cada una", () => {
    const { columna, direccion } = leerOrdenPqrs(undefined, undefined);
    expect(ids([...lista].sort(comparadorPqrs(columna, direccion)))).toEqual([
      "radicada-nueva",
      "radicada-vieja",
      "proceso",
      "resuelta-nueva",
      "resuelta-vieja",
      "cerrada",
    ]);
  });

  it("por fecha arranca en las más recientes, y se puede invertir", () => {
    const { columna, direccion } = leerOrdenPqrs("fecha", undefined);
    expect(direccion).toBe("desc");
    expect(ids([...lista].sort(comparadorPqrs(columna, direccion)))[0]).toBe("radicada-nueva");
    expect(ids([...lista].sort(comparadorPqrs("fecha", "asc")))[0]).toBe("resuelta-vieja");
  });

  it("por nombre sin importar tildes ni mayúsculas; empates con la más reciente primero", () => {
    const nombres = [pqr("b", "radicada", 1, { nombre: "Óscar" }), pqr("a2", "radicada", 5, { nombre: "ana" }), pqr("a1", "radicada", 9, { nombre: "Ana" }), pqr("c", "radicada", 2, { nombre: "Nubia" })];
    expect(ids([...nombres].sort(comparadorPqrs("nombre", "asc")))).toEqual(["a1", "a2", "c", "b"]);
  });

  it("sin documento o sin radicado van al final en las dos direcciones", () => {
    const docs = [pqr("sin", "radicada", 9, { documento: null }), pqr("9", "radicada", 1, { documento: "9" }), pqr("10", "radicada", 2, { documento: "10" })];
    expect(ids([...docs].sort(comparadorPqrs("documento", "asc")))).toEqual(["9", "10", "sin"]);
    expect(ids([...docs].sort(comparadorPqrs("documento", "desc")))).toEqual(["10", "9", "sin"]);
    const rads = [pqr("sin", "radicada", 9, { numeroRadicado: null }), pqr("x", "radicada", 1)];
    expect(ids([...rads].sort(comparadorPqrs("radicado", "desc")))).toEqual(["x", "sin"]);
  });

  it("una columna desconocida vuelve al orden por estado", () => {
    expect(leerOrdenPqrs("contraseña", "desc")).toEqual({ columna: "estado", direccion: "desc" });
    expect(leerOrdenPqrs("nombre", "cualquiera")).toEqual({ columna: "nombre", direccion: "asc" });
  });
});
