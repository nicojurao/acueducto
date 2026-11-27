import { describe, it, expect } from "vitest";
import { etiquetaEvento, historialVisible, resumenEntrega, urlAvisos } from "./correoSeguimiento";

describe("resumenEntrega", () => {
  it("sin avisos de Brevo: aceptado, sin confirmación", () => {
    const r = resumenEntrega({ entrega: null, abiertoEn: null });
    expect(r.tono).toBe("neutro");
    expect(r.texto).toContain("sin confirmación");
  });

  it("entregado, y entregado y abierto", () => {
    expect(resumenEntrega({ entrega: "entregado", abiertoEn: null })).toMatchObject({ tono: "exito", texto: "Entregado" });
    expect(resumenEntrega({ entrega: "entregado", abiertoEn: "2026-11-27T12:00:00Z" }).texto).toBe("Entregado y abierto");
  });

  it("los rebotes definitivos piden llamar al ciudadano", () => {
    for (const entrega of ["rebotado", "invalido", "bloqueado", "error"] as const) {
      const r = resumenEntrega({ entrega, abiertoEn: null });
      expect(r.tono).toBe("error");
      expect(r.texto.startsWith("No llegó")).toBe(true);
      expect(r.consejo).toContain("Llama al ciudadano");
    }
  });

  it("los aplazamientos son un aviso, no un error", () => {
    expect(resumenEntrega({ entrega: "aplazado", abiertoEn: null }).tono).toBe("aviso");
    expect(resumenEntrega({ entrega: "rebote_temporal", abiertoEn: null }).tono).toBe("aviso");
  });
});

describe("historialVisible", () => {
  const eventos = [
    { evento: "hard_bounce", destinatario: "juan@gmial.com", fecha: "2026-11-27T11:00:00Z", detalle: "550", vigente: false },
    { evento: "delivered", destinatario: "juan@gmail.com", fecha: "2026-11-27T12:00:00Z", detalle: null, vigente: true },
    { evento: "delivered", destinatario: "pqrs@acbum.com.co", fecha: "2026-11-27T12:00:01Z", detalle: null, vigente: true },
    { evento: "opened", destinatario: "juan@gmail.com", fecha: "2026-11-27T12:30:00Z", detalle: null, vigente: true },
  ];

  it("oculta los avisos de la copia oculta y conserva los de una dirección anterior", () => {
    const h = historialVisible({ copiaOculta: "PQRS@acbum.com.co", eventos });
    expect(h.map((e) => e.evento + ":" + e.destinatario)).toEqual(["hard_bounce:juan@gmial.com", "delivered:juan@gmail.com", "opened:juan@gmail.com"]);
  });

  it("sin copia oculta muestra todo", () => {
    expect(historialVisible({ copiaOculta: null, eventos })).toHaveLength(4);
  });
});

describe("etiquetaEvento", () => {
  it("traduce los avisos conocidos y no se rompe con uno nuevo", () => {
    expect(etiquetaEvento("hard_bounce")).toBe("Rebotó: la dirección no existe");
    expect(etiquetaEvento("unique_proxy_open")).toContain("Apple Mail");
    expect(etiquetaEvento("algo_nuevo")).toBe("Aviso «algo_nuevo»");
  });
});

describe("urlAvisos", () => {
  it("usa el dominio público si está configurado, si no el de la página", () => {
    expect(urlAvisos({ ruta: "/api/publico/correo-eventos/abc", dominio: "pqrs.acbum.com.co" }, "http://localhost:5173")).toBe(
      "https://pqrs.acbum.com.co/api/publico/correo-eventos/abc"
    );
    expect(urlAvisos({ ruta: "/api/publico/correo-eventos/abc", dominio: null }, "https://operativo.x.co")).toBe("https://operativo.x.co/api/publico/correo-eventos/abc");
    expect(urlAvisos({ ruta: null, dominio: "x" }, "y")).toBeNull();
  });
});
