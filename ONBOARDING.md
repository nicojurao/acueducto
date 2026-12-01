# Onboarding de un cliente nuevo

Guía para levantar una instancia de Fluvi para un acueducto distinto a ACBUM, que empieza de cero. El
modelo es "un stack por cliente": su propio computador o servidor, base de datos, archivos y dominios
— no comparte nada con ninguna otra instancia. Todas usan **el mismo código**: una mejora o un
arreglo llega a todas actualizando (ver el punto 10), sin copias del código por cliente.

La parametrización "de negocio" (nombre, logo, color de marca, información catastral, dominios,
correo SMTP) NO se edita en archivos: se hace una sola vez, desde dentro de la propia app, con el
asistente que aparece la primera vez que alguien entra con el usuario admin. De ahí salen también el
logo y el color de los PDF, de los Excel y de los íconos de la app. Esta guía cubre lo que sí es
infraestructura (equipo, secretos, túnel, copias de seguridad).

## 1. Requisitos previos

- Un equipo que quede siempre encendido: un PC con Windows 10/11 y **Docker Desktop** (como el de
  ACBUM) o un servidor Linux (VPS) con Docker y Docker Compose. En Windows:
  - Docker Desktop → Settings → General → «Start Docker Desktop when you sign in to your computer».
  - Que el PC no se suspenda (Configuración → Sistema → Inicio/apagado → Suspender: Nunca) y que
    inicie sesión solo después de un corte de luz.
  - Git para Windows (para bajar el código y actualizarlo).
- Un dominio que el cliente controle (o un subdominio que te ceda), con acceso a su DNS.
- Una cuenta de Cloudflare (gratis alcanza) para el túnel — así no hay que abrir puertos ni
  depender de una IP fija.
- Datos del cliente a la mano para el asistente: NIT con dígito de verificación, nombre completo y
  sigla de la entidad, dirección/teléfonos/correo, código DANE de su municipio, logo en PNG/JPG,
  color de marca, y credenciales SMTP para el correo que va a notificar (puede ser un correo nuevo
  tipo `pqrs@dominio-del-cliente.com`; si el internet del lugar bloquea los puertos de correo, un
  servicio como Brevo por el puerto 2525 funciona, igual que en ACBUM).

## 2. Cloudflare: túnel y dominios

1. En el dashboard de Cloudflare → Zero Trust → Networks → Tunnels, crea un túnel nuevo (uno por
   cliente, nunca el de ACBUM). Copia el token (es el valor de `CLOUDFLARE_TUNNEL_TOKEN`).
2. Configura 3 "Public Hostnames" apuntando los tres al mismo servicio (`http://frontend:5173`,
   el nombre del contenedor dentro del docker-compose):
   - `operativo.<dominio-cliente>` — panel interno.
   - `pqrs.<dominio-cliente>` — sitio público de PQRS.
   - `calidad.<dominio-cliente>` — documentos SGC públicos.
   Estos mismos 3 nombres son los que le vas a dar al asistente (paso 4, subdominios).
3. Si el DNS del dominio no está ya en Cloudflare, hay que pasarlo (cambiar los nameservers) o
   usar CNAMEs apuntando al túnel, según cómo esté delegado el dominio del cliente.

## 3. Bajar el código y configurar `.env`

En PowerShell, en la carpeta donde va a vivir (por ejemplo `Documentos`):

```powershell
git clone https://github.com/nicojurao/acueducto.git fluvi
cd fluvi
copy .env.example .env
```

Se baja con git (no copiando la carpeta de ACBUM) para que no viajen datos ni secretos de ACBUM
(`.env`, `minio_data/`, `backup/postgres/`, `CREDENCIALES.md`) y para poder actualizar después con
`git pull`. El nombre de la carpeta da el nombre a los contenedores (`fluvi` → `fluvi-db-1`, …).

`.env` solo lleva secretos de infraestructura (sin ellos la app ni arranca): contraseña de
Postgres, `JWT_SECRET`, credenciales de MinIO y el token del túnel del paso anterior. **Todos nuevos,
nunca los de ACBUM.** Cada variable tiene su explicación en el propio archivo. Para generar cada
valor aleatorio en PowerShell (córrelo una vez por variable):

```powershell
$b = New-Object byte[] 48; [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [Convert]::ToBase64String($b)
```

**Integrasoft:** solo lo usa ACBUM. Deja `INTEGRA_SQL_HOST`, `INTEGRA_SQL_USER` e
`INTEGRA_SQL_PASSWORD` vacíos y `INTEGRA_SYNC_MINUTOS=0`: la sincronización queda apagada, el
formulario del suscriptor no avisa nada de Integrasoft y la pestaña no aparece (nadie tiene sus
permisos). Los suscriptores se crean en Fluvi (punto 8).

Nada de nombre/logo/color/dominios/SMTP va en `.env` — eso es el asistente.

## 4. Levantar los contenedores

```powershell
docker compose -f docker-compose.prod.yml up -d db minio
docker compose -f docker-compose.prod.yml build backend frontend
docker compose -f docker-compose.prod.yml up -d
```

(Entre el primero y el segundo, `docker compose -f docker-compose.prod.yml ps` debe mostrar `db` y
`minio` como "healthy".) Los contenedores tienen `restart: unless-stopped`: vuelven a arrancar solos
cuando arranca Docker Desktop.

Las migraciones se aplican solas al arrancar el backend y, al ser una base de datos nueva, además
crean el usuario `admin` / `admin` (nunca tocan una base que ya tenga usuarios — ver
`backend/prisma/migrations/20260909214535_empresa`). Una base nueva tampoco trae nada de ACBUM: sin
puntos de muestreo y con encabezados de correo de PQRS genéricos
(`20261130120000_base_nueva_sin_datos_acbum`).

## 5. Entrar por primera vez: el asistente

Abre `https://operativo.<dominio-cliente>` y entra con `admin` / `admin`. Como todavía no hay
ninguna fila en la tabla `Empresa`, la app muestra el asistente de inmediato y bloquea el resto
hasta terminarlo (ver `frontend/src/pages/SetupWizardPage.tsx` y el gate en `App.tsx`).

1. **Datos de la empresa**: NIT (el dígito de verificación se sugiere solo, editable), nombre
   completo, sigla, dirección, sitio web, correo, teléfonos.
2. **Marca**: color de marca (recalcula toda la escala de la app en caliente) y logo. El logo y el
   color se usan también en los PDF, los Excel, el ícono de la pestaña del navegador y el de la app
   instalada en el celular.
3. **Información catastral**: códigos DANE departamento/municipio/centro poblado (buscarlos en el
   [Divipola del DANE](https://geoportal.dane.gov.co/laboratoriogeoportal/servicios-ide/divipola/))
   y el GLN de GS1 si el cliente tiene convenio de recaudo bancario con código de barras.
4. **Subdominios**: los mismos 3 hostnames que configuraste en Cloudflare — sin esto correcto, el
   sitio público de PQRS/SGC no se reconoce y el CORS del backend rechaza el panel.
5. **Correo**: servidor/puerto/usuario/contraseña SMTP para las notificaciones de PQRS. Se puede
   dejar vacío — el sistema sigue funcionando igual, solo no manda esos correos.

«Finalizar configuración» es lo único que marca el asistente como completo. Todo queda editable
después en Panel de administración → Empresa.

**Cambia la contraseña de `admin` apenas termines** (Panel de administración → Usuarios): no se
fuerza a cambiarla.

## 6. Usuarios y roles

Solo existe el rol `admin` (con todos los permisos). Crea los roles que use el cliente (lector,
fontanero, PQRS, coordinador…) en Panel de administración → Roles, eligiendo los permisos de cada
uno, y luego sus usuarios. No le des a nadie los permisos de Integrasoft.

## 7. Catálogos y parámetros

**Ya vienen:**
- Estratos 1 a 6, Comercial y Oficial.
- Diámetros de medidor más comunes (1/2" a 6") — marcas y modelos se crean según lo que use el
  cliente.
- Catálogo de causales del reporte SUI de PQRS (Anexo A) — 37 causales, las que aplican a un
  prestador solo de acueducto. Si también presta alcantarillado/aseo, se agregan desde PQRS →
  Parametrización.
- Encabezados de los correos de PQRS con un texto genérico: revísalos en PQRS → Parametrización.

**Los carga el cliente o tú por él:**
- **Barrios** (Suscriptores → «Barrios y estratos»): antes de crear suscriptores, para poder asignarlos.
- **Tarifas por vigencia** (Facturación → Tarifas) — sin esto no se puede facturar. El consumo
  básico depende de la altitud del municipio (16, 13 u 11 m³).
- **Calidad de agua**: puntos de muestreo y, en la configuración, el código del laboratorio (viene
  31 = Laboratorio de Salud Pública del Putumayo; cámbialo si el cliente usa otro).
- **Plantilla de factura** (Facturación → Plantillas) — cada imprenta tiene su propio diseño
  pre-impreso; se ubican los marcadores con el editor visual.

## 8. Suscriptores, terceros y medidores

- **Uno a uno:** Suscriptores → «Nuevo suscriptor». Se llenan el titular (documento, nombre,
  teléfono, correo) y el predio (NUID, que se propone como el siguiente consecutivo; dirección,
  barrio, estrato, ruta, servicios). Si el documento ya es de un tercero registrado se toma ese, así
  una persona con varios predios queda como un solo tercero. Desde la ficha de un tercero (pestaña
  Terceros), «Agregar predio» crea otro predio a su nombre.
- **Muchos a la vez** (si el cliente viene de otro sistema o tiene un listado en Excel): «Importar /
  exportar Excel» en Suscriptores, y el importador equivalente en Medidores y en Lecturas.
- El suscriptor entra «Sin medidor»; el medidor se crea en Medidores y se le asigna desde ahí.

## 9. Copias de seguridad

En el Programador de tareas de Windows, crea las mismas tres tareas que tiene ACBUM (ver
`backup/README.md`), apuntando a la carpeta de esta instalación:

- «Backup Postgres» — diaria 11:00 p. m.: `powershell -File "<carpeta>\backup\backup-postgres.ps1"`
- «Backup MinIO» — diaria 11:05 p. m.: `powershell -File "<carpeta>\backup\backup-minio.ps1"`
- «Check Disco» — diaria 8:00 a. m.: `powershell -File "<carpeta>\backup\check-disco.ps1"`

Con «Ejecutar la tarea lo antes posible si se omite un inicio programado» activado. Los scripts
encuentran solos sus contenedores y carpetas (no dependen del nombre de la carpeta). Y copia
`backup\postgres\`, `backup\minio_espejo\` y el `.env` a un disco externo. Prueba una vez restaurar
un respaldo antes de confiar en ellos.

## 10. Actualizar a una versión nueva

Cuando haya una versión nueva de Fluvi (ver `CHANGELOG.md`), en la carpeta de la instalación:

```powershell
powershell -File .\backup\backup-postgres.ps1
git pull
docker compose -f docker-compose.prod.yml build frontend
docker compose -f docker-compose.prod.yml up -d frontend
docker restart <carpeta>-backend-1
```

El backend aplica las migraciones nuevas al reiniciar. Si la versión trae dependencias nuevas del
backend o cambios de modelo, además: `docker exec <carpeta>-backend-1 npm install` y
`docker exec <carpeta>-backend-1 npx prisma generate`, y otro `docker restart` (el volumen de
`node_modules` del backend no se actualiza solo con el build). Quien tenga la app abierta ve el
aviso de versión nueva y se actualiza sola.

## 11. Nota para desarrollo local (no producción)

Si vas a correr `docker-compose.yml` (modo desarrollo, servidor Vite) en vez de
`docker-compose.prod.yml` (nginx, lo que usa producción), ajusta `allowedHosts` en
`frontend/vite.config.ts` — hoy trae fijo `"operativo.acbum.com.co"`. No afecta producción.

Cosas del repositorio que son solo de ACBUM y no se usan en otra instalación:
`cloudflare/pagina-inactivo.worker.js` (su página de «servicio no disponible» en Cloudflare),
`CREDENCIALES.md`, `docs/research/facturacion-integrasoft.md` y todo lo de Integrasoft.

## 12. Checklist final

- [ ] Los 3 dominios cargan (operativo/pqrs/calidad) con el logo, el color y el nombre del cliente.
- [ ] El asistente quedó terminado (si vuelves a entrar no reaparece).
- [ ] La contraseña de `admin` ya no es `admin`.
- [ ] Un PDF (por ejemplo el informe de un suscriptor) sale con el logo y el color del cliente.
- [ ] Un correo de prueba (radicar una PQR de prueba) llega con el nombre del cliente — bórrala
      después de probar.
- [ ] Barrios y tarifas cargados; un suscriptor de prueba creado con «Nuevo suscriptor».
- [ ] Las 3 tareas de copia de seguridad corren (revisa `backup\postgres\` al día siguiente).
- [ ] El ícono de la app en el celular (al instalarla desde el navegador) es el logo del cliente.
