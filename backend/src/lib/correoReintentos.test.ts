import { describe, it, expect } from "vitest";
import { planDespuesDeFallo, MAX_INTENTOS, ESPERAS_MINUTOS, correoParaAvisosInternos } from "./correoReintentos";

const T0 = new Date("2026-11-27T12:00:00Z");
const minutosDesde = (d: Date) => (d.getTime() - T0.getTime()) / 60_000;

describe("planDespuesDeFallo (reintentos de la bandeja de salida)", () => {
  it("tras el 1.er fallo reintenta en 1 minuto", () => {
    const p = planDespuesDeFallo(1, T0);
    expect(p.estado).toBe("pendiente");
    expect(minutosDesde(p.proximoIntento)).toBe(1);
  });

  it("las esperas crecen: 1, 5, 15, 60, 180, 360, 720 minutos", () => {
    const esperas = [1, 2, 3, 4, 5, 6, 7].map((n) => minutosDesde(planDespuesDeFallo(n, T0).proximoIntento));
    expect(esperas).toEqual(ESPERAS_MINUTOS);
  });

  it("son 8 intentos en total, unas 22 horas, y después queda «fallido»", () => {
    expect(MAX_INTENTOS).toBe(8);
    const totalMin = ESPERAS_MINUTOS.reduce((a, b) => a + b, 0);
    expect(totalMin / 60).toBeGreaterThan(20);
    expect(totalMin / 60).toBeLessThan(24);
    expect(planDespuesDeFallo(8, T0).estado).toBe("fallido");
    expect(planDespuesDeFallo(9, T0).estado).toBe("fallido");
  });
});

describe("correoParaAvisosInternos", () => {
  it("usa el correo del remitente («Nombre <correo>»), no el usuario SMTP de Brevo", () => {
    expect(correoParaAvisosInternos({ smtpFrom: "PQRS ACBUM <pqrs@acbum.com.co>", email: "otra@acbum.com.co", smtpUser: "c57b7a001@smtp-brevo.com" })).toBe("pqrs@acbum.com.co");
  });

  it("acepta un remitente que es solo la dirección", () => {
    expect(correoParaAvisosInternos({ smtpFrom: "pqrs@acbum.com.co", smtpUser: "x@smtp-brevo.com" })).toBe("pqrs@acbum.com.co");
  });

  it("sin remitente usa el correo de contacto de la empresa; sin eso, el usuario SMTP", () => {
    expect(correoParaAvisosInternos({ smtpFrom: "", email: "contacto@acbum.com.co", smtpUser: "u@x.co" })).toBe("contacto@acbum.com.co");
    expect(correoParaAvisosInternos({ smtpFrom: null, email: null, smtpUser: "pqrs@acbum.com.co" })).toBe("pqrs@acbum.com.co");
  });

  it("sin nada configurado devuelve null (no se manda el aviso)", () => {
    expect(correoParaAvisosInternos({})).toBeNull();
  });
});
