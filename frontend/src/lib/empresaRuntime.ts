import { useEffect, useState } from "react";
import { API_URL } from "../api/core";

// Identidad de la entidad, leída en tiempo de ejecución desde GET /api/publico/empresa — antes
// vivía como constante fija (frontend/src/lib/empresa.ts, ya no existe) editada a mano por
// despliegue; ahora un mismo build sirve a cualquier cliente porque esto se resuelve al cargar la
// página, no al construirla. Vive en una variable de módulo (no en un Context de React) a
// propósito: App.tsx necesita leerla de forma SÍNCRONA para decidir qué sitio mostrar por
// hostname, antes de que React llegue a montar nada.
export interface EmpresaPublica {
  nombre: string;
  nombreCorto: string;
  direccion: string;
  sitioWeb: string;
  email: string;
  telefonos: string;
  colorMarca: string;
  tieneLogo: boolean;
  dominioOperativo: string;
  dominioPqrs: string;
  dominioCalidad: string;
  configurado: boolean;
  actualizadoEn: string;
  // true si los suscriptores se sincronizan solos con Integrasoft (ver backend publico/empresa.ts).
  integraActiva: boolean;
  // true solo cuando ESTA carga la respondió el servidor. Si no hubo respuesta (sin internet,
  // túnel caído, timeout) vale false y los demás campos vienen de la última copia guardada o de los
  // valores por defecto: en ese caso "configurado: false" NO significa "falta el wizard", significa
  // "no se pudo averiguar" (ver Enrutador en App.tsx).
  verificada: boolean;
}

const EMPRESA_DEFECTO: EmpresaPublica = {
  nombre: "",
  nombreCorto: "",
  direccion: "",
  sitioWeb: "",
  email: "",
  telefonos: "",
  colorMarca: "#00487f",
  tieneLogo: false,
  dominioOperativo: "",
  dominioPqrs: "",
  dominioCalidad: "",
  configurado: false,
  actualizadoEn: "",
  integraActiva: false,
  verificada: false,
};

// Última respuesta buena del servidor. Sin esto, abrir la app sin internet (el fontanero en campo,
// la app cerrada y vuelta a abrir) dejaba la identidad en blanco y "configurado: false", y el
// administrador caía en el wizard de configuración inicial aunque el sistema ya estuviera listo.
const CLAVE_CACHE = "medidores_empresa_publica";

// Sin respuesta en este tiempo se sigue con la copia guardada: con wifi sin internet el fetch puede
// quedarse colgado mucho rato, y main.tsx espera esta carga antes de pintar la primera pantalla.
const TIMEOUT_MS = 4000;

let estado: EmpresaPublica = EMPRESA_DEFECTO;
let promesaCarga: Promise<EmpresaPublica> | null = null;
const oyentes = new Set<() => void>();

function leerCopiaGuardada(): Partial<EmpresaPublica> | null {
  try {
    const raw = localStorage.getItem(CLAVE_CACHE);
    if (!raw) return null;
    const datos = JSON.parse(raw);
    return datos && typeof datos === "object" ? datos : null;
  } catch {
    return null;
  }
}

function guardarCopia(datos: unknown): void {
  try {
    localStorage.setItem(CLAVE_CACHE, JSON.stringify(datos));
  } catch {
    // localStorage lleno o bloqueado: no es crítico, solo no habrá respaldo sin conexión
  }
}

async function pedirEmpresaPublica(): Promise<EmpresaPublica> {
  const controlador = new AbortController();
  const temporizador = setTimeout(() => controlador.abort(), TIMEOUT_MS);
  try {
    const r = await fetch(`${API_URL}/api/publico/empresa`, { signal: controlador.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const datos = await r.json();
    guardarCopia(datos);
    estado = { ...EMPRESA_DEFECTO, ...datos, verificada: true };
  } catch {
    // Sin respuesta del servidor: la última copia buena si existe, si no los valores por defecto.
    // En ambos casos verificada=false para que nadie lo tome por "el sistema no está configurado".
    estado = { ...EMPRESA_DEFECTO, ...(leerCopiaGuardada() ?? {}), verificada: false };
  } finally {
    clearTimeout(temporizador);
  }
  return estado;
}

// Se llama UNA vez, antes del primer render (ver main.tsx). Si el backend no responde (aún
// arrancando, sin internet) se sigue con la última copia guardada, o los valores por defecto si
// nunca hubo una, en vez de dejar la pantalla en blanco — la app igual funciona.
export async function cargarEmpresaPublica(): Promise<EmpresaPublica> {
  if (!promesaCarga) promesaCarga = pedirEmpresaPublica();
  return promesaCarga;
}

export function obtenerEmpresaCache(): EmpresaPublica {
  return estado;
}

// Vuelve a pedir el registro y avisa a todo componente que use useEmpresa() para que se
// re-renderice — se llama desde el wizard y desde la pestaña de administración después de
// guardar, así el cambio (nombre, logo, color, "ya quedó configurado") se ve de inmediato sin
// recargar la página.
export async function recargarEmpresaPublica(): Promise<void> {
  promesaCarga = null;
  await cargarEmpresaPublica();
  oyentes.forEach((fn) => fn());
}

export function useEmpresa(): EmpresaPublica {
  const [, forzarRender] = useState(0);
  useEffect(() => {
    const fn = () => forzarRender((n) => n + 1);
    oyentes.add(fn);
    return () => {
      oyentes.delete(fn);
    };
  }, []);
  return estado;
}

export function urlLogoEmpresa(): string {
  if (!estado.tieneLogo) return "";
  return `${API_URL}/api/publico/empresa/logo?v=${encodeURIComponent(estado.actualizadoEn)}`;
}
