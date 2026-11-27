import { describe, it, expect } from "vitest";
import { dominioDe, revisarCorreo, sugerirCorreo, type RecibeCorreo } from "./verificarCorreo";

describe("dominioDe", () => {
  it("saca el dominio en minúsculas de un correo bien formado", () => {
    expect(dominioDe(" Juan.Perez@Gmail.COM ")).toBe("gmail.com");
    expect(dominioDe("a@sub.dominio.com.co")).toBe("sub.dominio.com.co");
    expect(dominioDe("ana@españa.es")).toBe("españa.es");
  });

  it("rechaza lo que no es un correo", () => {
    for (const malo of ["", "juan", "juan@", "@gmail.com", "juan@gmail", "juan @gmail.com", "juan@gmail..com", "juan@-gmail.com"]) {
      expect(dominioDe(malo)).toBeNull();
    }
  });
});

describe("sugerirCorreo (errores de escritura en proveedores conocidos)", () => {
  it("corrige los errores típicos", () => {
    expect(sugerirCorreo("juan@gmial.com")).toBe("juan@gmail.com");
    expect(sugerirCorreo("juan@gmail.co")).toBe("juan@gmail.com");
    expect(sugerirCorreo("juan@gamil.com")).toBe("juan@gmail.com");
    expect(sugerirCorreo("juan@hotmal.com")).toBe("juan@hotmail.com");
    expect(sugerirCorreo("juan@hotmail.con")).toBe("juan@hotmail.com");
    expect(sugerirCorreo("juan@outlok.com")).toBe("juan@outlook.com");
    expect(sugerirCorreo("Juan.P@yahooo.com")).toBe("Juan.P@yahoo.com");
  });

  it("no sugiere nada para proveedores bien escritos ni para dominios que no se parecen", () => {
    for (const bien of ["juan@gmail.com", "juan@hotmail.es", "juan@yahoo.com.co", "juan@mail.com", "pqrs@acbum.com.co", "x@itp.edu.co", "x@gmx.com"]) {
      expect(sugerirCorreo(bien)).toBeNull();
    }
  });
});

describe("revisarCorreo", () => {
  const dns = (r: RecibeCorreo) => async () => r;

  it("dominio que no existe → no válido, con el motivo y la sugerencia si la hay", async () => {
    const r = await revisarCorreo("juan@gmial.co", dns("no"));
    expect(r.valido).toBe(false);
    expect(r.motivo).toContain("gmial.co");
    expect(r.sugerencia).toBe("juan@gmail.com");
  });

  it("si el DNS no responde (sin internet) no bloquea", async () => {
    expect((await revisarCorreo("juan@acbum.com.co", dns("desconocido"))).valido).toBe(true);
  });

  it("dominio real con error de escritura → válido pero con sugerencia (puede ser un dominio comprado para engañar)", async () => {
    expect(await revisarCorreo("juan@hotmal.com", dns("si"))).toEqual({ valido: true, motivo: null, sugerencia: "juan@hotmail.com" });
  });

  it("formato malo → no válido sin consultar el DNS", async () => {
    let consultado = false;
    const r = await revisarCorreo("juan@gmail", async () => ((consultado = true), "si"));
    expect([r.valido, consultado]).toEqual([false, false]);
  });
});
