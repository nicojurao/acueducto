import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { readFileSync } from "node:fs";

// La versión visible de la app sale de frontend/package.json (se sube a mano en cada despliegue, ver
// README › Versiones). La compilación es la fecha-hora del build: identifica un build concreto
// aunque se despliegue dos veces con el mismo número de versión.
const version: string = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf-8")).version;
const compilacion = new Date().toISOString();

export default defineConfig({
  // Constantes disponibles en el código (ver src/lib/version.ts).
  define: {
    __APP_VERSION__: JSON.stringify(version),
    __APP_COMPILACION__: JSON.stringify(compilacion),
  },
  plugins: [
    react(),
    // Publica /version.json junto al build: la app lo consulta cuando detecta una versión nueva para
    // poder decir "versión 1.2.0" en el aviso. No entra al precaché del service worker (el glob de
    // abajo no incluye .json) y nginx lo sirve sin caché, así que siempre es el de la última subida.
    {
      name: "fluvi-version-json",
      generateBundle() {
        this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify({ version, compilacion }) });
      },
    },
    // Cachea el app shell (HTML/JS/CSS) para poder abrir la app sin conexión. Solo tiene efecto
    // real en un build de producción (`vite build`) — en `vite --host` (modo desarrollo, que es
    // como corre el contenedor hoy) el plugin no genera un service worker instalable, queda
    // preparado para cuando se pase a servir el build.
    VitePWA({
      // "prompt": el service worker nuevo se queda ESPERANDO en vez de activarse solo; la app avisa con
      // una cuenta regresiva y es ella quien le da la orden (ver src/lib/actualizacion.ts). Antes
      // ("autoUpdate") se activaba al instante y la pantalla se recargaba sin aviso, y la gente creía que
      // era una falla.
      registerType: "prompt",
      // El registro NO lo inyecta el plugin (el "auto" solo hacía un `register()` sencillo, sin
      // revisar nunca si hay una versión nueva): se hace a mano en src/lib/actualizacion.ts, que
      // además revisa cada pocos segundos si hay una versión nueva y avisa.
      injectRegister: false,
      manifest: {
        name: "Fluvi — Gestión de Acueducto",
        short_name: "Fluvi",
        theme_color: "#00487f",
        background_color: "#0f172a",
        display: "standalone",
        // Los hace el backend con el logo de la empresa configurada, así cada acueducto ve el suyo al
        // instalar la app (antes eran archivos fijos con el logo de ACBUM).
        icons: [
          { src: "/api/publico/empresa/icono/192", sizes: "192x192", type: "image/png" },
          { src: "/api/publico/empresa/icono/512", sizes: "512x512", type: "image/png" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,ico}"],
        navigateFallbackDenylist: [/^\/api\//, /^\/uploads\//],
        // El logo de la entidad se pide por URL (con ?v=<actualizadoEn>, así que un logo nuevo es
        // otra entrada de caché). El backend lo manda con max-age=3600: pasada esa hora, sin
        // internet el navegador ya no lo reutiliza y el menú/login mostraban una imagen rota. Con
        // CacheFirst queda disponible sin conexión mientras no cambie el logo.
        runtimeCaching: [
          {
            urlPattern: /\/api\/publico\/empresa\/logo/,
            handler: "CacheFirst",
            options: {
              cacheName: "logo-empresa",
              expiration: { maxEntries: 5 },
              cacheableResponse: { statuses: [200] },
            },
          },
          // Íconos de la app (favicon y los del manifest): su URL no cambia cuando cambia el logo, así
          // que no sirve CacheFirst (se quedaría con el viejo para siempre). Sin conexión se usa el
          // guardado; con conexión también, pero se actualiza por detrás para la próxima vez.
          {
            urlPattern: /\/api\/publico\/empresa\/icono\//,
            handler: "StaleWhileRevalidate",
            options: {
              cacheName: "iconos-app",
              expiration: { maxEntries: 8 },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
        // skipWaiting en false: un service worker nuevo NO se activa solo. Mientras espera, el viejo
        // sigue sirviendo SU propia versión completa (JS y CSS consistentes); si se activara de golpe,
        // la pantalla abierta seguiría con el JS viejo pero pidiendo archivos que ya no existen, y
        // cualquier página aún no visitada fallaría. La app (src/lib/actualizacion.ts) detecta que hay
        // uno esperando, muestra la cuenta regresiva y le manda "SKIP_WAITING" cuando toca. En cambio
        // clientsClaim sí queda en true: la primera vez que se instala toma control de la página sin
        // esperar a una recarga.
        skipWaiting: false,
        clientsClaim: true,
        // public/sw-extra.js: solo para el paso de la versión anterior (que se activaba sola) a esta.
        // Va fuera de la lista de precaché porque el navegador lo pide directo al instalar el worker.
        importScripts: ["sw-extra.js"],
        globIgnores: ["sw-extra.js"],
      },
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        // React y el router van en su propio archivo. Sin esto quedaban dentro del archivo principal,
        // que cambia en cada versión (trae la versión, la fecha de compilación y los nombres de todas
        // las pantallas), y como las librerías grandes (gráficas, etc.) importan React desde ahí, también
        // cambiaban: cada actualización bajaba casi toda la app de nuevo (~450 KB comprimidos, casi un
        // minuto con internet lento de celular). Separado, una actualización que toca una pantalla baja
        // ~290 KB: las librerías quedan iguales y el navegador las reutiliza.
        manualChunks(id) {
          if (/[\\/]node_modules[\\/](react|react-dom|scheduler|react-router|react-router-dom|@remix-run)[\\/]/.test(id)) {
            return "vendor-react";
          }
        },
      },
    },
  },
  server: {
    host: true,
    port: 5173,
    allowedHosts: ["operativo.acbum.com.co"],
    // Desactivado a propósito: en el celular, abrir la cámara para tomar la foto de la
    // lectura manda la pestaña a segundo plano y corta el WebSocket de HMR; al volver,
    // Vite lo detecta como desconexión y fuerza un location.reload(), perdiendo la foto
    // recién tomada. Los cambios de código igual se aplican reiniciando el contenedor.
    hmr: false,
    proxy: {
      "/api": "http://backend:3001",
      "/uploads": "http://backend:3001",
    },
  },
});
