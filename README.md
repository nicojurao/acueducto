# Fluvi — Sistema de Gestión Operativa (Acueducto Comunitario Barrios Unidos de Mocoa, ACBUM)

Aplicación web interna para la gestión operativa y ambiental de un acueducto comunitario. Reemplaza el manejo manual en Excel de suscriptores, medidores y lecturas, y suma módulos de aforos de caudal, inventario general y reportería.

> **Estado de datos (producción, julio 2026):** ~4.308 suscriptores · ~219 medidores instalados · ~3.788 lecturas históricas (2024–2026) · 10 vínculos de cotitular.

---

## Índice

- [Arquitectura y stack](#arquitectura-y-stack)
- [Módulos de la aplicación](#módulos-de-la-aplicación)
- [Modelo de datos](#modelo-de-datos)
- [Roles y permisos](#roles-y-permisos)
- [Puesta en marcha (desarrollo)](#puesta-en-marcha-desarrollo)
- [Despliegue a producción](#despliegue-a-producción)
- [Versiones y actualizaciones de la app](#versiones-y-actualizaciones-de-la-app)
- [Integración con Integrasoft (ControlBlue)](#integración-con-integrasoft-controlblue)
- [Correos de PQRS](#correos-de-pqrs)
- [Migraciones de Prisma](#migraciones-de-prisma)
- [Almacenamiento de archivos (MinIO)](#almacenamiento-de-archivos-minio)
- [Copias de seguridad](#copias-de-seguridad)
- [Scripts útiles](#scripts-útiles)
- [Convenciones del proyecto](#convenciones-del-proyecto)

---

## Arquitectura y stack

| Capa | Tecnología |
|------|-----------|
| **Backend** | Node.js + Express + TypeScript (ESM), Prisma ORM |
| **Base de datos** | PostgreSQL 16 |
| **Frontend** | React 18 + Vite + TypeScript + Tailwind CSS (PWA) |
| **Almacenamiento de archivos** | MinIO (S3-compatible, self-hosted) |
| **Mapas** | Leaflet + react-leaflet + markercluster |
| **Gráficas** | Recharts |
| **Reportes** | PDFKit (PDF) + ExcelJS (Excel con estilos) |
| **Orquestación** | Docker Compose |
| **Exposición externa** | Cloudflare Tunnel (`cloudflared`) → `operativo.acbum.com.co` |

El frontend consume la API en el mismo origen; Vite (en desarrollo) y nginx (en producción) hacen de proxy hacia el backend y hacia `/uploads/*`, de modo que no hace falta exponer puertos adicionales por el túnel de Cloudflare.

```
┌────────────┐     ┌──────────────┐     ┌──────────────┐
│  Frontend  │────▶│   Backend    │────▶│  PostgreSQL  │
│ React/Vite │     │ Express/Prisma│     └──────────────┘
└────────────┘     │              │────▶┌──────────────┐
       ▲           └──────────────┘     │    MinIO     │
       │                                └──────────────┘
┌────────────┐
│ cloudflared│  ← túnel hacia operativo.acbum.com.co
└────────────┘
```

---

## Módulos de la aplicación

### Inicio (`/`)
Dashboard general de bienvenida. Muestra un resumen condicional por módulo según los permisos del usuario (Medición, Inventario), con enlaces a cada módulo completo. Visible para cualquier sesión.

### Medición (`/medicion`)
Dashboard de medición: KPIs de cobertura, consumo del mes, promedio por usuario, lecturas pendientes; consumos atípicos, top consumidores, tendencia multianual y distribución de medidores. En móvil se simplifica a las tarjetas principales.

### Suscriptores
- **Listado:** tabla paginada/filtrable, importación/exportación por Excel (bulk upsert por NUID), modal de detalle con edición in-place e historial de medidores retirados.
- **Barrios y estratos:** catálogos administrables (FK real hacia `Suscriptor`).

### Medidores
- **Inventario:** tabla paginada/filtrable, alta de medidores, eliminación segura (solo sin historial), acta de calibración por medidor.
- **Catálogo:** jerarquía Marca → Modelo → Diámetro gestionada en un modal único; catálogo de **Lotes** (rango de seriales consecutivos por caja de fábrica).
- **Actas:** actas de instalación con fotos de evidencia, PDF de plantilla para firmar, y carga del acta firmada escaneada.

### Lecturas
Captura de lecturas por periodo con **foto obligatoria** y GPS. Soporta **cola offline** (IndexedDB) para trabajo en campo sin señal, registro de **novedades** (imposibilidad de leer), e **informe de lecturas por rango** en Excel institucional.

### Aforos
Medición de caudal en fuentes/bocatomas (independiente de los medidores de suscriptor):
- **Puntos de aforo:** catálogo de fuentes.
- **Registros:** métodos **volumétrico** (volumen/tiempo) y **flotador** (velocidad superficial × área de la sección, replicando el formato oficial `F-SIG-GA-001`).
- **Dashboard:** KPIs de caudal, tendencia de caudal por punto en el tiempo y alertas de caudal bajo.
- Reporte PDF por aforo.

### Inventario general
Herramientas, equipos e insumos de la operación (distinto del inventario de medidores):
- **Ítems** con unidad de medida, foto, código/placa, valor y disponibilidad calculada.
- **Préstamos** (asignación a responsable con devolución) y **entradas/salidas** de stock.
- **Catálogos:** categorías, ubicaciones y proveedores.
- **Dashboard** con KPIs y gráficas; exportación Excel/PDF institucional.

### Mapa
Predios georreferenciados con Leaflet y agrupamiento de marcadores (clustering).

### Informes SUI (`/informes-sui`)
Los informes que se reportan al SUI, calculados con los datos de Fluvi (permiso `informes_sui`, solo lectura). Cada informe es una pestaña; hoy está el **51 · Continuidad en la oferta del servicio de acueducto**: por mes, suscriptores residenciales (estratos 1 a 6) y no residenciales (los demás: comercial, oficial) abastecidos, y horas abastecidas = horas del mes − horas de las suspensiones del servicio registradas en ese mes. «Abastecidos» usa el mismo criterio que los afectados de Suspensiones del servicio (`DONDE_SUSCRIPTOR_ABASTECIDO`). Cada mes cuenta los abastecidos de hoy que **ya eran suscriptores al terminar ese mes**, por su `Suscriptor.fechaAlta` (`dondeAbastecidoAlCierre`): sin fecha de alta = ya existía (carga inicial) y cuenta en todos los meses, así que los meses anteriores a la primera alta registrada repiten la cifra de la carga inicial y el informe lo avisa (`mesSinHistorial`). Los predios dados de baja después no aparecen en los meses anteriores (Fluvi no guarda cuándo dejó de ser abastecido cada predio). Descarga en Excel del mes, con una hoja «Notas» que explica cómo se calculó; en Excel de varios meses (`/continuidad/rango/excel?desde=AAAA-MM&hasta=AAAA-MM`, una fila por mes, hasta 72, sin meses futuros); y en **el XML que recibe la plataforma del SUI** (`/continuidad/xml`, `lib/informesSuiXml.ts`): el usuario escribe el `NumInstancia` que da el SUI y sale `p_tac_continuidadOfertaAcueducto<instancia><año>.xml` con las celdas 27, 28 y 29. El formato (CRLF, espacios finales, sin declaración XML, U+0096 en las etiquetas) es copia exacta de un archivo de la plataforma: no «corregirlo». Lógica pura en `backend/src/lib/informesSui.ts`; para sumar otro informe, una ruta en `routes/comercial/informesSui.ts` y un componente en `frontend/src/components/informesSui/`.

### Usuarios y Roles
- **Usuarios:** CRUD con foto de perfil, cédula, celular y fecha de nacimiento.
- **Roles:** roles configurables con permisos por módulo (ver [Roles y permisos](#roles-y-permisos)).
- **Perfil autoservicio:** cualquier usuario edita sus propios datos sin permisos de administración.

---

## Modelo de datos

Definido en [`backend/prisma/schema.prisma`](backend/prisma/schema.prisma). Modelos principales:

- **`Suscriptor`** — datos del predio/cliente, con FK a `Barrio` y `Estrato`, estado de facturación y estado de predio.
- **`Medidor`** — con FK a `MarcaMedidor` / `ModeloMedidor` / `DiametroMedidor` y `Lote`; acta de calibración; estado (bodega/instalado) y condición física.
- **`ActaInstalacion`** — documento de instalación con fotos, acta firmada y fecha de retiro (historial no destructivo).
- **`Cotitular`** — suscriptor adicional que comparte un medidor (el consumo se reparte por igual).
- **`Lectura`** — lectura mensual por medidor (único `[medidorId, periodo]`), con foto y GPS.
- **`NovedadLectura`** — imposibilidad de tomar lectura en un periodo (se borra al capturar la real).
- **`PuntoAforo` / `Aforo`** — fuentes y mediciones de caudal.
- **`ItemInventario` / `PrestamoInventario` / `MovimientoInventario`** + catálogos de inventario.
- **`Usuario` / `Rol` / `Permiso` / `RolPermiso`** — autenticación y autorización.
- **`HistorialCambio`** — auditoría de cambios en medidores y suscriptores.

---

## Roles y permisos

La autorización es por **permiso de módulo**, no por rol fijo. Cada usuario tiene un `Rol` y cada rol un conjunto de permisos (catálogo definido en [`backend/src/lib/permisos.ts`](backend/src/lib/permisos.ts)).

- Muchos módulos separan **`_ver`** (lectura) de **`_avanzado`** (crear/editar/eliminar/importar): `suscriptores`, `medidores`, `aforos`, `inventario`.
- Roles de sistema: **`admin`** (protegido, no se puede renombrar ni eliminar) y **`fontanero`** (editable).
- **Login por cédula o nombre de usuario** (no correo). El endpoint `POST /api/auth/login` recibe `{ identificador, password }`.

> Al agregar un módulo nuevo con control de acceso, dar de alta su permiso en `permisos.ts`, sembrarlo en una migración, gatear la ruta con `requirePermiso(...)` y usar la clave en `RutaProtegida` / `Sidebar` del frontend.

---

## Puesta en marcha (desarrollo)

### Requisitos
- Docker Desktop
- Un archivo `.env` en la raíz (ver abajo)

### Variables de entorno (`.env` en la raíz)

```env
JWT_SECRET=<secreto largo y aleatorio>
CLOUDFLARE_TUNNEL_TOKEN=<token del túnel>   # solo si se expone externamente
MINIO_ROOT_USER=<usuario minio>
MINIO_ROOT_PASSWORD=<password minio>
# Opcional: CORS_ORIGINS=https://operativo.acbum.com.co,http://localhost:5173
```

> Las credenciales de PostgreSQL están fijadas en `docker-compose.yml` (`medidores`/`medidores`/`medidores`).

### Levantar el entorno

```bash
docker compose up -d
```

Servicios: `db` (5432), `backend` (3001), `frontend` (5173), `minio` (9000 API / 9001 consola), `cloudflared`.

En desarrollo el código se monta en vivo (bind mounts) y corre con `tsx watch` (backend) y `vite` (frontend):

- **Frontend:** tras editar `frontend/src`, `docker restart appmedidores-frontend-1` y hacer **Ctrl+F5** (por el service worker de la PWA). Si un cambio no aparece pese al hard refresh, `docker compose restart frontend`.
- **Backend:** `tsx watch` recarga solo. Tras cambios de schema de Prisma sí hace falta acción manual (ver [Migraciones](#migraciones-de-prisma)).

### Crear el primer usuario administrador

```bash
docker compose exec backend npm run create-admin
```

---

## Despliegue a producción

Los `Dockerfile.prod` de ambos servicios están guardados aparte (frontend con nginx + `nginx.conf` sirviendo en el puerto **5173** para no tocar la config del túnel de Cloudflare). Para pasar a producción:

1. Copiar `Dockerfile.prod` sobre `Dockerfile` en `backend/` y `frontend/`.
2. Quitar los bind mounts (`./backend:/app`, `./frontend:/app`) y los volúmenes de `node_modules` de `docker-compose.yml`.
3. `docker compose build backend frontend && docker compose up -d`.

> En `nginx.conf`, usar el modificador `^~` para las rutas de proxy (`/api/`, `/uploads/`) para que no las capturen reglas `location` con regex.

---

## Versiones y actualizaciones de la app

**Número de versión.** Vive en `frontend/package.json` (`"version"`), formato `MAYOR.MENOR.PARCHE`: *parche* = arreglos, *menor* = funciones nuevas, *mayor* = cambios grandes. Antes de **cada despliegue del frontend**:

1. Subir `"version"` en `frontend/package.json` (y la línea del paquete raíz en `frontend/package-lock.json`).
2. Anotar los cambios en [`CHANGELOG.md`](CHANGELOG.md).
3. Después de hacer el commit: `git tag vX.Y.Z` (los tags son locales, igual que los commits: no se hace push a GitHub).
4. `docker compose -f docker-compose.prod.yml build frontend` y `up -d frontend`.

El número se muestra al final de la barra lateral («Fluvi vX.Y.Z»; el tooltip trae la fecha-hora de compilación) y el build publica `/version.json`.

**Cómo se actualiza solo la app.** El navegador baja la versión nueva en segundo plano (service worker) y la deja *esperando*; no se activa sola (`skipWaiting: false` en `vite.config.ts`). `src/lib/actualizacion.ts` detecta ese momento (revisa cada 10 s y al volver a la pestaña) y `src/components/ActualizacionBanner.tsx` muestra «Hay una versión nueva (vX.Y.Z)» con una cuenta regresiva de 15 s y los botones *Actualizar ahora* / *Esperar 5 min*. Al terminar la cuenta le manda `SKIP_WAITING` al worker y la página se recarga con la versión nueva. La cuenta se detiene mientras la pestaña está en segundo plano (por ejemplo, al abrir la cámara). **No aparece en los sitios públicos** (PQRS, documentos SGC): allá una recarga podría borrar un formulario a medio llenar, y la versión nueva les llega cuando cierran y vuelven a abrir.

- `frontend/public/sw-extra.js` (lo importa el service worker) existe solo para el paso de la versión que se activaba sola a esta: la primera vez se activa de inmediato y deja una marca en el caché `fluvi-actualizacion-gradual`; desde la versión siguiente espera. No hace falta tocarlo ni quitarlo.
- `nginx.conf` sirve `sw.js`, `sw-extra.js`, `index.html` y `version.json` sin caché; cualquier otro `.js` va con caché de un año (tienen hash en el nombre).
- **Cómo probarlo:** el navegador integrado de Claude Code no soporta service workers. Se probó con un Chrome sin interfaz (`puppeteer-core`) y nginx real, cambiando la imagen detrás del mismo puerto como en un despliegue (versión vieja → nueva → siguiente).

---

## Integración con Integrasoft (ControlBlue)

Fluvi mantiene sus suscriptores al día copiándolos desde el SQL Server de Integrasoft (ControlBlue), que corre en el mismo servidor que Docker. **La base de Fluvi sigue siendo la de Fluvi**: no se extrae ni se reemplaza la de Integrasoft, solo se lee una tabla y se actualizan unos pocos datos de cada suscriptor. **Solo lectura**: Fluvi nunca escribe en Integrasoft. **Integrasoft manda** en esos datos: Fluvi se deja igual que Integrasoft.

- **Qué se lee:** `ACBUM_CONTROLB.dbo.T_PREDIOS` (unas 4300 filas, una por predio) y el nombre del barrio de `T_ASENTAMIENTOS`. No se trae su facturación, cartera, pagos ni histórico de lecturas. La llave es el NUID = `Suscriptor.codigo`.
- **Qué se actualiza en cada suscriptor:** nombre (`NOMTER_PREDIOS`), identificación, dirección catastral y comercial, barrio, estrato, **ruta = `CODIGOALTERNO_PREDIOS`**, estado del predio (`ESTADO_PREDIOS`), acueducto (`SERVACUEDUCTO`) y alcantarillado (`SERVALCANTARILLADO`). Si cambia el nombre se recalculan los nombres separados.
- **Fecha de alta (`Suscriptor.fechaAlta`):** sale de `FECHACREA_PREDIOS` (solo el día). Los **primeros días con 50 o más predios creados** son la carga inicial (en ACBUM, 4.167 predios el 25-jun-2025, cuando se migró desde otro software que no trajo las fechas reales): esos suscriptores quedan **sin fecha de alta = «ya existía»** (`lib/integra/mapeo.ts › diasDeCargaInicial`). Las altas reales posteriores guardan su día exacto y alimentan el informe SUI 51 por mes. El formulario «Nuevo suscriptor» pone la fecha de hoy (hora de Colombia); la importación por Excel la deja vacía.
- **Qué NO se toca:** coordenadas, medidores, lecturas, cotitulares, estado de facturación, suspensión por mora y consumo predeterminado. Un suscriptor que no está en Integrasoft **no se borra** (sale en el reporte); un predio nuevo se crea.
- **Cuándo:** sola cada `INTEGRA_SYNC_MINUTOS` (5 = casi en tiempo real; 0 = desactivada) y a mano desde *Panel de administración → Integrasoft*, con **Simular** (informa qué cambiaría sin aplicar nada) y **Sincronizar ahora**. Se copia a la base de Fluvi en vez de consultar Integrasoft en cada pantalla, para que Fluvi siga funcionando aunque Integrasoft esté caído y para no cargar su servidor.
- **Salvaguardas** (`lib/integra/mapeo.ts › evaluarSeguridad`): una corrida no se aplica si Integrasoft devuelve 0 predios o menos del 80 % de los de Fluvi; una automática tampoco si implica más de max(200, 10 % de los suscriptores) cambios (hay que revisarla con *Simular* y aplicarla a mano). Cada campo cambiado queda en el *Historial de cambios* como «Integrasoft (automático)»; cada corrida con cambios o errores se guarda en `SincronizacionIntegra` (90 días).
- **Permisos:** `integra_ver` (ver el estado y el historial) e `integra_avanzado` (simular y sincronizar). Solo el rol admin los recibe por defecto.
- **Código:** `backend/src/lib/integra/` (`mapeo.ts` reglas puras y probadas, `conexion.ts` lectura con el paquete `mssql`, `sincronizacion.ts` aplicar + cron), `routes/administracion/integra.ts` (`/api/integra`) y `frontend/src/components/integra/IntegraTab.tsx`.

**Configuración.** Variables en el `.env` (ver `.env.example`): `INTEGRA_SQL_HOST` (`host.docker.internal`), `INTEGRA_SQL_PORT`, `INTEGRA_SQL_DB` (`ACBUM_CONTROLB`), `INTEGRA_SQL_USER`, `INTEGRA_SQL_PASSWORD` e `INTEGRA_SYNC_MINUTOS`. El usuario de SQL Server debe ser de **solo lectura**, con SELECT únicamente sobre las dos tablas:

```sql
CREATE LOGIN fluvi_lectura WITH PASSWORD = N'<clave larga>', DEFAULT_DATABASE = ACBUM_CONTROLB, CHECK_EXPIRATION = OFF, CHECK_POLICY = ON;
USE ACBUM_CONTROLB;
CREATE USER fluvi_lectura FOR LOGIN fluvi_lectura;
GRANT SELECT ON dbo.T_PREDIOS TO fluvi_lectura;
GRANT SELECT ON dbo.T_ASENTAMIENTOS TO fluvi_lectura;
```

La base de ControlBlue está en nivel de compatibilidad 100 (SQL Server 2008): no admite `STRING_AGG` y similares; para explorarla con `sqlcmd` conviene consultar desde `master` con nombres de tres partes. Tras cambiar el `.env`, `docker compose -f docker-compose.prod.yml up -d backend` aplica las variables (y las migraciones pendientes).

---

## Correos de PQRS

Fluvi le escribe al ciudadano al radicar (con la constancia en PDF), con cada mensaje del funcionario y con la respuesta final; y al buzón de PQRS cuando el ciudadano responde. La cuenta de envío se configura en *Administración → Empresa → Correo*. Hoy sale por **Brevo** (`smtp-relay.brevo.com`, puerto 2525) porque el proveedor de internet bloquea los puertos 465 y 587.

- **Bandeja de salida** (`lib/colaCorreos.ts`, tabla `CorreoSaliente`): cada correo se guarda antes de enviarse. Si falla, se reintenta solo durante unas 22 horas (`lib/correoReintentos.ts`) y luego queda «no se pudo enviar». El detalle de la PQR muestra cada correo con su estado y un botón **Reenviar**.
- **Copia oculta**: los correos al ciudadano van con copia oculta al buzón del remitente (`Empresa.copiaCorreosPqrs`, activado por defecto).
- **Seguimiento de entrega** (`lib/eventosCorreo.ts`, `lib/seguimientoCorreos.ts`, tabla `CorreoEvento`): «enviado» solo significa que Brevo aceptó el correo. Brevo avisa después si llegó, rebotó o lo abrieron, por un webhook a `POST /api/publico/correo-eventos/<clave>` (`routes/publico/correoEventos.ts`, sin sesión). La clave se genera en *Empresa → Seguimiento de entrega de correos*, que además muestra la dirección completa para pegar en Brevo. Cada envío lleva su Message-ID `<fluvi.<id>.<envío>@dominio>` y la cabecera `X-Mailin-custom: fluvi:<id>:<envío>`, con las que se reconoce cada aviso. Solo cambian el estado los avisos del destinatario en el envío vigente: los de la copia oculta y los de envíos anteriores quedan en el historial.
- **Revisión del correo al radicar** (`lib/verificarCorreo.ts`): `GET /api/publico/pqrs/verificar-correo` comprueba por DNS (MX, o A/AAAA) que el dominio reciba correo y sugiere correcciones para proveedores conocidos. Solo rechaza cuando el DNS lo confirma; si no responde, deja pasar.

---

## Migraciones de Prisma

`prisma migrate dev` **no funciona** en este entorno (el contenedor corre sin TTY interactivo). Para crear una migración a mano:

1. Editar `backend/prisma/schema.prisma`.
2. Generar el SQL del diff:
   ```bash
   docker exec appmedidores-backend-1 sh -c \
     "npx prisma migrate diff --from-url \$DATABASE_URL --to-schema-datamodel prisma/schema.prisma --script"
   ```
3. Crear `backend/prisma/migrations/<timestamp>_<nombre>/migration.sql` con ese SQL.
4. **Si el cambio preserva datos** (renombrar columnas, pasar texto a FK, etc.), reordenar el SQL a mano: crear lo nuevo → *backfill* con `INSERT ... SELECT` / `UPDATE ... FROM` → recién ahí `DROP`/`DELETE`.
5. Aplicar y regenerar el cliente:
   ```bash
   docker exec appmedidores-backend-1 npx prisma migrate deploy
   docker exec appmedidores-backend-1 npx prisma generate
   docker compose restart backend
   ```

---

## Almacenamiento de archivos (MinIO)

Todas las fotos (lecturas, actas, novedades, inventario, perfil) se guardan en **MinIO** (bind mount `./minio_data:/data`, para que el backup sea copiar esa carpeta). La capa de abstracción está en [`backend/src/lib/storage.ts`](backend/src/lib/storage.ts); las rutas guardadas en BD tienen la forma `/uploads/carpeta/archivo.ext`.

El acceso a `/uploads/*` requiere autenticación mediante un **token de media efímero (20 min)**, distinto del token de sesión. En el frontend, construir siempre la URL de una foto con `urlFoto(ruta)` de `api/client.ts`, nunca a mano.

Consola web de MinIO: `http://localhost:9001`.

---

## Copias de seguridad

Scripts en [`backup/`](backup/) (ejecutados vía Windows Task Scheduler):

- **`backup-postgres.ps1`** — `pg_dump` comprimido a `.zip`, purga dumps de +30 días.
- **`backup-minio.ps1`** — copia de `minio_data/`.
- **`check-disco.ps1`** — vigila el espacio libre y crea `ALERTA_DISCO.txt` si baja del 15%.

Ver [`backup/README.md`](backup/README.md) para qué respaldar (Postgres, `minio_data/`, `.env`, el Excel histórico) y cómo programarlo.

---

## Scripts útiles

Desde `backend/` (o vía `docker compose exec backend npm run <script>`):

| Script | Descripción |
|--------|-------------|
| `npm run dev` | Backend en modo watch |
| `npm run build` | Compila TypeScript |
| `npm run test` | Tests con Vitest |
| `npm run create-admin` | Crea/actualiza un usuario admin |
| `npm run import` | Importa desde el Excel histórico |
| `npm run migrate-uploads-to-minio` | Migra fotos del volumen viejo a MinIO |
| `npm run split-nombres` | Separa `nombre` en nombres/apellidos |

Frontend (`frontend/`): `npm run dev`, `npm run build`, `npm run test`.

---

## Convenciones del proyecto

- **Color de marca y logo:** salen de la empresa configurada (asistente inicial o Panel de administración → Empresa), nunca fijos en el código: un mismo build sirve a cualquier acueducto. En el frontend, paleta `brand-*` de Tailwind (variables CSS que se recalculan del color de la empresa; no usar `cyan-*`) y `urlLogoEmpresa()`. En el backend, `lib/marcaEmpresa.ts`: los PDF usan `pdfBranding.ts` (`COLOR_PDF`, `encabezadoPdf`), los Excel `excelBranding.ts` (`colorMarcaArgb()`), y los íconos de la app (favicon, manifest) se sirven en `/api/publico/empresa/icono/:tamano`. `#00487f` (el azul de ACBUM) es solo el valor por defecto mientras no haya empresa configurada.
- **Fotos:** comprimir siempre en el navegador con `comprimirFoto`/`comprimirFotos` antes de subir. Nunca usar `<input capture="environment">`; usar `CamaraModal` + input de galería.
- **Descargas protegidas:** usar `descargarArchivo(...)` (un `<a href>` no manda el token).
- **Campos denormalizados:** si un campo es copia de texto de un catálogo, la edición del catálogo debe cascadear el cambio (`updateMany`).
- **Conteos con soft-delete:** filtrar `activo: true` en los `_count` de relaciones.
- **Paginación:** patrón "sin `page` = todo (compat), con `page` = pagina".
```