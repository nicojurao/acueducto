# Cambios por versión

Formato `MAYOR.MENOR.PARCHE` (ver README › Versiones y actualizaciones de la app). La versión vive en
`frontend/package.json` y se muestra al final de la barra lateral.

## 1.1.1 — 2026-11-19

- La cuenta regresiva del aviso de actualización pasa de 30 a 15 segundos.

## 1.1.0 — 2026-11-19

Primera versión numerada. Agrupa lo entregado desde el 2026-11-04.

- **Versión visible y actualización con aviso:** la versión aparece al final de la barra lateral. Cuando hay una versión nueva sale un aviso con cuenta regresiva de 30 s («Actualizar ahora» / «Esperar 5 min») y la app se actualiza sola; antes se recargaba de golpe y sin aviso.
- **Búsqueda por palabras** (en cualquier orden y sin importar tildes) en Suscriptores, Toma de lecturas, Facturas, Cartera, PQRS y Actas.
- **Sin internet:** abrir la app sin conexión ya no manda al asistente de configuración inicial; el logo también se ve sin conexión.
- **Inicio de sesión:** se quitó el límite de intentos por IP («Demasiados intentos»).
- **Suspensiones del servicio (SUI):** pantalla por año con una tarjeta por mes, formulario con buscador de barrios y exportación del CSV del SUI.

## 1.0.0

Versión inicial (anterior al control de versiones).
