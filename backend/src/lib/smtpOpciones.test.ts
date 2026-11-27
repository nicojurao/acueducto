import { describe, it, expect } from "vitest";
import { opcionesTransporteSmtp } from "./smtpOpciones";

const base = { smtpHost: "smtp.ejemplo.com", smtpUser: "u", smtpPass: "p" };

describe("opcionesTransporteSmtp", () => {
  it("465: TLS implícito (la conexión nace cifrada)", () => {
    const o = opcionesTransporteSmtp({ ...base, smtpPort: 465 });
    expect(o).toMatchObject({ port: 465, secure: true, requireTLS: false });
  });

  it("587: STARTTLS obligatorio", () => {
    expect(opcionesTransporteSmtp({ ...base, smtpPort: 587 })).toMatchObject({ port: 587, secure: false, requireTLS: true });
  });

  it("2525 (servicios de envío como Brevo): STARTTLS obligatorio — antes intentaba TLS implícito y fallaba", () => {
    expect(opcionesTransporteSmtp({ ...base, smtpPort: 2525 })).toMatchObject({ port: 2525, secure: false, requireTLS: true });
  });

  it("sin puerto configurado usa 465 con TLS implícito (como antes)", () => {
    expect(opcionesTransporteSmtp({ ...base, smtpPort: null })).toMatchObject({ port: 465, secure: true });
  });

  it("lleva host, credenciales y tiempos límite", () => {
    const o = opcionesTransporteSmtp({ ...base, smtpPort: 2525 });
    expect(o.host).toBe("smtp.ejemplo.com");
    expect(o.auth).toEqual({ user: "u", pass: "p" });
    expect(o.connectionTimeout).toBeGreaterThan(0);
    expect(o.socketTimeout).toBeGreaterThan(0);
  });
});
