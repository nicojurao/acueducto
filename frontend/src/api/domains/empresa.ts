import { request, requestMultipart } from "../core.js";

export interface EmpresaCompleta {
  id: number;
  nit: string;
  nitDv: string;
  nombre: string;
  nombreCorto: string;
  direccion: string;
  sitioWeb: string;
  email: string;
  telefonos: string;
  colorMarca: string;
  logoRuta: string | null;
  daneDepartamento: string;
  daneMunicipio: string;
  daneCentroPoblado: string;
  nush: string;
  glnGs1: string;
  dominioOperativo: string;
  dominioPqrs: string;
  dominioCalidad: string;
  smtpHost: string;
  smtpPort: number | null;
  smtpUser: string;
  smtpPass: string;
  smtpFrom: string;
  // copia oculta de los correos al ciudadano al buzón del remitente (pqrs@…)
  copiaCorreosPqrs: boolean;
  // clave de la dirección de avisos de Brevo; solo se genera/borra con eventosCorreo* (no con guardar)
  tokenEventosCorreo: string | null;
  configuradoEn: string | null;
  updatedAt: string;
}

export type EmpresaParcial = Partial<Omit<EmpresaCompleta, "id" | "logoRuta" | "configuradoEn" | "updatedAt" | "tokenEventosCorreo">>;

// Seguimiento de entrega de correos (avisos de Brevo). «ruta» incluye la clave secreta.
export interface SeguimientoCorreos {
  activo: boolean;
  ruta: string | null;
  dominio: string | null;
  ultimoAviso: string | null;
  avisos7Dias: number;
}

export const empresaApi = {
  obtener: () => request<EmpresaCompleta>("/api/admin/empresa"),
  guardar: (datos: EmpresaParcial) =>
    request<EmpresaCompleta>("/api/admin/empresa", { method: "PUT", body: JSON.stringify(datos) }),
  finalizar: () => request<EmpresaCompleta>("/api/admin/empresa/finalizar", { method: "POST" }),
  seguimientoCorreos: () => request<SeguimientoCorreos>("/api/admin/empresa/eventos-correo"),
  activarSeguimientoCorreos: () => request<SeguimientoCorreos>("/api/admin/empresa/eventos-correo/clave", { method: "POST" }),
  desactivarSeguimientoCorreos: () => request<SeguimientoCorreos>("/api/admin/empresa/eventos-correo/clave", { method: "DELETE" }),
  subirLogo: (logo: File) => {
    const fd = new FormData();
    fd.set("logo", logo);
    return requestMultipart<EmpresaCompleta>("/api/admin/empresa/logo", fd, "POST");
  },
};
