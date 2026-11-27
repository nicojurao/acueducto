import { describe, it, expect } from "vitest";
import {
  aplicarEvento,
  esDelEnvioVigente,
  identificadorEnvio,
  leerEventosBrevo,
  normalizarEvento,
  type ResumenEntrega,
} from "./eventosCorreo";

const VACIO: ResumenEntrega = { entrega: null, entregaDetalle: null, entregaEn: null, abiertoEn: null };
const t = (min: number) => new Date(Date.UTC(2026, 10, 27, 12, min));
const ev = (evento: string, min: number, detalle: string | null = null) => ({ evento, fecha: t(min), detalle });

// Aplica una secuencia de avisos y devuelve el estado final.
function secuencia(...avisos: ReturnType<typeof ev>[]): ResumenEntrega {
  let r = { ...VACIO };
  for (const a of avisos) r = { ...r, ...(aplicarEvento(r, a) ?? {}) };
  return r;
}

describe("leerEventosBrevo", () => {
  const cuerpo = {
    event: "hard_bounce",
    email: "Juan@Gmial.com",
    id: 1,
    date: "2026-11-27 07:00:00",
    ts_event: 1795000000,
    "message-id": "<fluvi.42.a1b2c3@acbum.com.co>",
    "X-Mailin-custom": "fluvi:42:a1b2c3",
    reason: "550 5.1.1 The email account that you tried to reach does not exist",
  };

  it("lee un aviso suelto: evento, destinatario en minúsculas, fecha, correo y envío", () => {
    const [e] = leerEventosBrevo(cuerpo);
    expect(e.evento).toBe("hard_bounce");
    expect(e.destinatario).toBe("juan@gmial.com");
    expect(e.fecha.getTime()).toBe(1795000000 * 1000);
    expect(e.messageId).toBe("fluvi.42.a1b2c3@acbum.com.co");
    expect(e.correoId).toBe(42);
    expect(e.envio).toBe("a1b2c3");
    expect(e.detalle).toContain("does not exist");
  });

  it("acepta listas y { events: [...] }, y descarta lo que no entiende", () => {
    expect(leerEventosBrevo([cuerpo, cuerpo])).toHaveLength(2);
    expect(leerEventosBrevo({ events: [cuerpo] })).toHaveLength(1);
    expect(leerEventosBrevo([{ event: "delivered" }, "x", null, { email: "a@b.co" }])).toHaveLength(0);
    expect(leerEventosBrevo("basura")).toHaveLength(0);
  });

  it("sin la cabecera propia, saca el correo del Message-ID; sin ninguno de los dos queda sin identificar", () => {
    const [a] = leerEventosBrevo({ event: "delivered", email: "a@b.co", "message-id": "<fluvi.7.ff00@acbum.com.co>" });
    expect([a.correoId, a.envio]).toEqual([7, "ff00"]);
    const [b] = leerEventosBrevo({ event: "delivered", email: "a@b.co", "message-id": "<otro@brevo.com>" });
    expect([b.correoId, b.envio, b.messageId]).toEqual([null, null, "otro@brevo.com"]);
  });

  it("si no trae una marca de tiempo usable, usa la hora de llegada", () => {
    const ahora = new Date("2026-11-27T15:00:00Z");
    const [e] = leerEventosBrevo({ event: "opened", email: "a@b.co", date: "2026-11-27 10:00:00" }, ahora);
    expect(e.fecha).toEqual(ahora);
    const [m] = leerEventosBrevo({ event: "opened", email: "a@b.co", ts_epoch: 1795000000123 }, ahora);
    expect(m.fecha.getTime()).toBe(1795000000123);
  });

  it("normaliza los nombres de evento que usa Brevo en distintos lugares", () => {
    expect(normalizarEvento("Hard Bounce")).toBe("hard_bounce");
    expect(normalizarEvento("softBounce".replace("B", " B"))).toBe("soft_bounce");
    expect(normalizarEvento("invalid")).toBe("invalid_email");
    expect(normalizarEvento("complaint")).toBe("spam");
    expect(normalizarEvento("First Opening")).toBe("unique_opened");
    expect(normalizarEvento("")).toBeNull();
    expect(normalizarEvento(3)).toBeNull();
  });
});

describe("esDelEnvioVigente", () => {
  const { messageId } = identificadorEnvio(42, "acbum.com.co", "a1b2c3");

  it("el identificador de un envío tiene el Message-ID y la cabecera que se cruzan después", () => {
    expect(identificadorEnvio(42, "acbum.com.co", "a1b2c3")).toEqual({ messageId: "fluvi.42.a1b2c3@acbum.com.co", cabecera: "fluvi:42:a1b2c3" });
  });

  it("el aviso del envío actual es vigente; el de un envío anterior del mismo correo no", () => {
    expect(esDelEnvioVigente(messageId, { correoId: 42, envio: "a1b2c3", messageId: null })).toBe(true);
    expect(esDelEnvioVigente(messageId, { correoId: 42, envio: "000000", messageId: null })).toBe(false);
  });

  it("sin la cabecera propia, compara el Message-ID completo", () => {
    expect(esDelEnvioVigente("x@brevo.com", { correoId: null, envio: null, messageId: "x@brevo.com" })).toBe(true);
    expect(esDelEnvioVigente("x@brevo.com", { correoId: null, envio: null, messageId: "y@brevo.com" })).toBe(false);
    expect(esDelEnvioVigente(null, { correoId: 42, envio: "a1b2c3", messageId: null })).toBe(false);
  });
});

describe("aplicarEvento (estado de entrega)", () => {
  it("entregado y después abierto", () => {
    const r = secuencia(ev("request", 0), ev("delivered", 1), ev("opened", 30));
    expect(r).toEqual({ entrega: "entregado", entregaDetalle: null, entregaEn: t(1), abiertoEn: t(30) });
  });

  it("rebote definitivo con el motivo, y un «entregado» tardío no lo tapa", () => {
    const r = secuencia(ev("hard_bounce", 2, "550 no existe"), ev("delivered", 3));
    expect(r.entrega).toBe("rebotado");
    expect(r.entregaDetalle).toBe("550 no existe");
  });

  it("correo inválido y bloqueado también son fallos definitivos", () => {
    expect(secuencia(ev("invalid_email", 1)).entrega).toBe("invalido");
    expect(secuencia(ev("blocked", 1, "en lista de bloqueo")).entrega).toBe("bloqueado");
  });

  it("aplazado y después entregado: queda entregado y se borra el motivo del aplazamiento", () => {
    const r = secuencia(ev("deferred", 1, "421 intente luego"), ev("delivered", 20));
    expect([r.entrega, r.entregaDetalle, r.entregaEn]).toEqual(["entregado", null, t(20)]);
  });

  it("entre aplazamientos manda el más reciente, aunque lleguen en desorden", () => {
    const r = secuencia(ev("soft_bounce", 10, "buzón lleno"), ev("deferred", 5, "viejo"));
    expect([r.entrega, r.entregaDetalle]).toEqual(["rebote_temporal", "buzón lleno"]);
  });

  it("si se abrió, llegó (aunque el «entregado» llegue después); la entrega queda con la hora más temprana", () => {
    const r = secuencia(ev("opened", 30), ev("delivered", 1));
    expect([r.entrega, r.entregaEn, r.abiertoEn]).toEqual(["entregado", t(1), t(30)]);
  });

  it("la apertura automática de Apple Mail prueba la entrega pero no cuenta como apertura", () => {
    const r = secuencia(ev("unique_proxy_open", 2));
    expect([r.entrega, r.abiertoEn]).toEqual(["entregado", null]);
  });

  it("guarda la PRIMERA apertura; un clic también cuenta como apertura", () => {
    expect(secuencia(ev("opened", 40), ev("opened", 35), ev("opened", 50)).abiertoEn).toEqual(t(35));
    expect(secuencia(ev("click", 12)).abiertoEn).toEqual(t(12));
  });

  it("los avisos que no cambian nada devuelven null", () => {
    expect(aplicarEvento(VACIO, ev("request", 0))).toBeNull();
    expect(aplicarEvento(VACIO, ev("unsubscribed", 0))).toBeNull();
    const entregado = secuencia(ev("delivered", 1));
    expect(aplicarEvento(entregado, ev("delivered", 5))).toBeNull();
    expect(aplicarEvento(entregado, ev("deferred", 6))).toBeNull();
  });
});
