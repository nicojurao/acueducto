// Código extra del service worker (lo importa el sw.js que genera Vite/Workbox, ver `importScripts` en
// vite.config.ts). Resuelve UN solo problema: el paso de la versión anterior de la app, cuyo service
// worker se activaba solo, a esta, donde un service worker nuevo debe esperar a que la app lo active
// (la cuenta regresiva).
//
// El problema: las pantallas que hoy están abiertas traen el código viejo, que no sabe mostrar la
// cuenta ni mandar la orden de activar. Si el primer service worker "con espera" se quedara esperando,
// esas pantallas no se actualizarían nunca hasta que el usuario cerrara la app por completo. Por eso
// se usa una MARCA: un caché vacío que solo existe si ya corrió un service worker de esta generación.
//   - al instalarse, si la marca NO existe (el anterior era el viejo) → se activa de inmediato, una
//     última vez, y las pantallas viejas se recargan solas como siempre;
//   - al activarse, deja la marca;
//   - desde la siguiente versión la marca existe → el worker nuevo espera a que la app lo active.
// Una instalación desde cero (sin worker previo) también pasa por el primer caso, sin efecto: ya se
// activaba sola.
const CACHE_MARCA = "fluvi-actualizacion-gradual";

// En los sitios PÚBLICOS (pqrs.* y calidad.*: el formulario de PQR y los documentos) NUNCA se fuerza la
// activación: allá la página vieja se recargaría sola a los pocos segundos de abrirla y el ciudadano
// perdería lo que estaba escribiendo (pasó en el formulario de radicar, 2026-11-26). La versión nueva
// queda esperando y se activa sola cuando el visitante cierra la página. Mismo criterio de nombre que
// App.tsx (esPqrsPublico / esDocumentosSgcPublico) cuando no hay dominios configurados.
const ES_SITIO_PUBLICO = /^(pqrs|calidad)\./i.test(self.location.hostname);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.has(CACHE_MARCA).then((yaHabia) => {
      if (!yaHabia && !ES_SITIO_PUBLICO) return self.skipWaiting();
    })
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.open(CACHE_MARCA));
});
