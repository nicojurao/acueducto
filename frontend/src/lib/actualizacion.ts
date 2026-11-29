import { VERSION_APP } from "./version";

// Actualización de la app con aviso. El navegador baja en segundo plano una versión nueva (service
// worker) y la deja ESPERANDO (ver skipWaiting en vite.config.ts). Acá se detecta ese momento, se
// avisa con una cuenta regresiva (components/ActualizacionBanner.tsx) y, cuando termina o el usuario
// pulsa "Actualizar ahora", se le manda "SKIP_WAITING" al worker; al activarse, el navegador avisa
// (controllerchange) y la página se recarga con la versión nueva.

export interface AvisoActualizacion {
  // Cambia cada vez que se detecta una versión (otra aún más nueva reinicia la cuenta regresiva).
  id: number;
  // Número de la versión publicada ("1.2.0"); null si no se pudo consultar o es la misma de siempre.
  versionNueva: string | null;
  // false mientras el navegador todavía la está bajando: el aviso sale apenas se detecta (con internet
  // lento de celular la descarga tomaba casi un minuto y hasta entonces no se veía nada). true cuando
  // quedó lista y esperando: recién ahí corre la cuenta regresiva.
  lista: boolean;
}

let aviso: AvisoActualizacion | null = null;
// Lo único que se necesita del service worker en espera es poder mandarle un mensaje.
interface TrabajadorEnEspera {
  postMessage(mensaje: unknown): void;
}

let trabajadorEnEspera: TrabajadorEnEspera | null = null;
let contadorAvisos = 0;
// Ya se le mandó la orden de activarse al worker que espera (no repetirla).
let actualizacionPedida = false;
// Ya se disparó la recarga de la página (nunca hacerla dos veces).
let recargando = false;
let recargarPagina: () => void = () => window.location.reload();

function recargarUnaVez() {
  if (recargando) return;
  recargando = true;
  recargarPagina();
}
const oyentes = new Set<() => void>();

function notificar() {
  oyentes.forEach((fn) => fn());
}

// Para useSyncExternalStore.
export function obtenerAviso(): AvisoActualizacion | null {
  return aviso;
}
export function suscribirAviso(fn: () => void): () => void {
  oyentes.add(fn);
  return () => {
    oyentes.delete(fn);
  };
}

// Pregunta qué versión está publicada ahora. /version.json lo genera el build y nginx lo sirve sin
// caché; si falla (sin conexión, un build viejo que no lo trae y devuelve el index.html) no pasa
// nada: el aviso sale igual, solo que sin el número.
async function leerVersionPublicada(): Promise<string | null> {
  try {
    const r = await fetch(`/version.json?t=${Date.now()}`, { cache: "no-store" });
    if (!r.ok) return null;
    const datos = await r.json();
    return typeof datos?.version === "string" ? datos.version : null;
  } catch {
    return null;
  }
}

// Completa el número de la versión nueva en el aviso (si todavía no lo tiene). Solo se muestra si es
// distinto del que ya está corriendo (si no, "actualizar a la 1.1.0" estando en la 1.1.0 confunde) y
// si no llegó otro aviso mientras se consultaba.
async function completarNumero(id: number): Promise<void> {
  if (aviso?.versionNueva) return;
  const publicada = await leerVersionPublicada();
  if (aviso && id === contadorAvisos && publicada && publicada !== VERSION_APP) {
    aviso = { ...aviso, versionNueva: publicada };
    notificar();
  }
}

// El navegador detectó una versión nueva y la está bajando: el aviso sale ya, sin cuenta regresiva.
// Si ya había una lista esperando (con su cuenta corriendo), no se interrumpe: cuando la más nueva
// termine de bajar, avisarNuevaVersion la reemplaza.
export async function avisarDescarga(): Promise<void> {
  if (aviso?.lista) return;
  const id = ++contadorAvisos;
  aviso = { id, versionNueva: aviso?.versionNueva ?? null, lista: false };
  notificar();
  await completarNumero(id);
}

// La descarga falló (sin conexión a mitad de camino, por ejemplo): se quita el aviso de "bajando". El
// navegador lo vuelve a intentar en la próxima revisión.
export function descargaFallida(): void {
  if (!aviso || aviso.lista) return;
  aviso = null;
  notificar();
}

// Un service worker nuevo terminó de instalarse y está esperando: el aviso pasa a "lista" y empieza la
// cuenta regresiva. Si ya había uno esperando y llega otro más nuevo, reemplaza al anterior y la cuenta
// vuelve a empezar (id nuevo).
export async function avisarNuevaVersion(trabajador: TrabajadorEnEspera): Promise<void> {
  trabajadorEnEspera = trabajador;
  const id = ++contadorAvisos;
  aviso = { id, versionNueva: aviso && !aviso.lista ? aviso.versionNueva : null, lista: true };
  notificar();
  await completarNumero(id);
}

// Actualiza ya: le da la orden al worker que espera y la recarga ocurre cuando toma el control. Si por
// algo esa señal no llega (o no había worker), se recarga igual pasados unos segundos.
export function aplicarActualizacion(): void {
  if (actualizacionPedida) return;
  actualizacionPedida = true;
  if (trabajadorEnEspera) {
    trabajadorEnEspera.postMessage({ type: "SKIP_WAITING" });
    // La recarga normal la dispara "controllerchange" (abajo) en cuanto el worker toma el control;
    // esto es solo la red de seguridad por si esa señal no llegara.
    setTimeout(recargarUnaVez, 4000);
  } else {
    recargarUnaVez();
  }
}

// Registra el service worker y vigila versiones nuevas. Se llama UNA vez al arrancar (main.tsx).
export function iniciarVigilanciaDeVersion(): void {
  if (!("serviceWorker" in navigator)) return;
  // Solo se recarga por "controllerchange" si la página ya estaba controlada por un worker: la primera
  // vez que se instala (clientsClaim) también dispara ese evento y recargar ahí sería innecesario.
  const habiaControlador = !!navigator.serviceWorker.controller;

  navigator.serviceWorker.register("/sw.js", { scope: "/" }).then((registro) => {
    // Una versión que se bajó en una visita anterior y quedó esperando.
    if (registro.waiting && navigator.serviceWorker.controller) void avisarNuevaVersion(registro.waiting);

    registro.addEventListener("updatefound", () => {
      const nuevo = registro.installing;
      if (!nuevo) return;
      // Con un controlador ya activo = es una actualización (no la primera instalación): se avisa ya,
      // mientras baja.
      if (navigator.serviceWorker.controller) void avisarDescarga();
      nuevo.addEventListener("statechange", () => {
        if (nuevo.state === "installed" && navigator.serviceWorker.controller) void avisarNuevaVersion(nuevo);
        if (nuevo.state === "redundant") descargaFallida();
      });
    });

    const revisar = () => {
      registro.update().catch(() => {
        // Sin conexión un instante: se reintenta en el próximo intervalo, no hay nada que hacer acá.
      });
    };
    // El navegador solo revisa sw.js al cargar la página completa, y esto es una SPA: sin este intervalo
    // una pestaña que se queda abierta todo el día nunca se enteraría de una versión nueva.
    setInterval(revisar, 10_000);
    // Y cuando la pestaña vuelve a primer plano (se bloqueó el celular, se cambió de app).
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") revisar();
    });
  });

  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!habiaControlador) return;
    recargarUnaVez();
  });
}

// Solo para pruebas: deja la lógica como recién arrancada y permite no recargar de verdad.
export function _reiniciarParaPruebas(recarga?: () => void): void {
  aviso = null;
  trabajadorEnEspera = null;
  contadorAvisos = 0;
  actualizacionPedida = false;
  recargando = false;
  recargarPagina = recarga ?? (() => window.location.reload());
  oyentes.clear();
}
