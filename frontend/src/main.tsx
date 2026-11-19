import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "leaflet/dist/leaflet.css";
import "leaflet.markercluster/dist/MarkerCluster.css";
import "leaflet.markercluster/dist/MarkerCluster.Default.css";
import "./index.css";
import { cargarEmpresaPublica } from "./lib/empresaRuntime";
import { aplicarColorMarca } from "./lib/colorMarca";
import { iniciarVigilanciaDeVersion } from "./lib/actualizacion";

// Registro del service worker y vigilancia de versiones nuevas (aviso con cuenta regresiva y
// actualización): ver src/lib/actualizacion.ts. Se usa el registro nativo directo, sin
// virtual:pwa-register/workbox-window: esa librería tiraba "InvalidStateError: Failed to update a
// ServiceWorker... object is in an invalid state" al llamar registration.update() poco después de
// registrar, y con eso el registro entero fallaba en silencio.
iniciarVigilanciaDeVersion();

// Se espera este fetch ANTES de montar React: App.tsx necesita saber a qué dominio corresponde
// el hostname actual (operativo/pqrs/calidad) para decidir qué sitio renderizar, y el color de
// marca hay que inyectarlo antes del primer pintado para no ver un parpadeo del azul de ACBUM
// seguido del color real del cliente. Si el backend no responde a tiempo, cargarEmpresaPublica()
// ya resuelve con valores por defecto (ver empresaRuntime.ts) en vez de colgar el arranque.
cargarEmpresaPublica().then((empresa) => {
  aplicarColorMarca(empresa.colorMarca);
  ReactDOM.createRoot(document.getElementById("root")!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
});
