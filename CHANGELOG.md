# Cambios por versión

Formato `MAYOR.MENOR.PARCHE` (ver README › Versiones y actualizaciones de la app). La versión vive en
`frontend/package.json` y se muestra al final de la barra lateral.

## 1.9.0 — 2026-12-15

- **Informe SUI 51 en XML, el archivo que recibe la plataforma:** en «Informes SUI» hay un bloque «Archivo para cargar al SUI (XML)». Eliges el mes, escribes el número de instancia que da el SUI (NumInstancia) y «Descargar XML» entrega el archivo con los suscriptores residenciales, no residenciales y las horas del mes. El formato es idéntico al de la plataforma (comprobado byte por byte con un archivo real). El número de instancia no se guarda entre sesiones, y cada mes tiene el suyo en pantalla para no mezclarlos.
- **Excel de varios meses:** eliges «desde» y «hasta» y sale un Excel con una fila por mes (las tres cifras del SUI y observaciones: mes sin historial, sin terminar, etc.), más el detalle por estrato, las horas y las suspensiones del periodo.

## 1.8.0 — 2026-12-15

- **El informe SUI 51 ya cuenta los suscriptores de cada mes:** antes usaba el estado de hoy para cualquier mes; ahora cuenta los abastecidos que **ya eran suscriptores al terminar el mes elegido**, según la fecha de alta de cada uno. En ACBUM, el informe de julio de 2025 en adelante crece mes a mes con las altas reales (la cifra de noviembre de 2026 no cambia).
- **Fecha de alta del suscriptor** (campo nuevo, se ve en la ficha): la sincronización con Integrasoft la trae de la fecha de creación del predio. Los predios de la carga inicial (4.167 el 25-jun-2025, cuando se migró desde otro software que no trajo las fechas reales) quedan **sin fecha = «ya existía»**: cuentan en todos los meses; las altas reales posteriores (unas 185) guardan su día. Los suscriptores creados con «Nuevo suscriptor» quedan con la fecha de hoy. Cada fecha que llena la sincronización queda en el Historial de cambios.
- **Meses sin historial:** antes de la primera alta registrada (julio de 2025 en ACBUM) no hay datos de cuántos suscriptores había; el informe usa la cifra de la carga inicial (la de junio de 2025) y lo avisa en pantalla y en el Excel.
- El Excel del informe trae una hoja nueva «Notas» con cómo se calculó (altas del mes, historial, bajas posteriores) y, si aplica, el aviso de mes sin historial.

## 1.7.0 — 2026-12-11

- **Nueva sección «Informes SUI»** (menú lateral, permiso nuevo «Informes SUI», que solo recibe el rol admin: los demás roles se asignan en Panel de administración → Roles). Los informes se calculan con los datos de Fluvi y se descargan en Excel. El primero es el **51 · Continuidad en la oferta del servicio de acueducto**: eliges el mes (viene el mes pasado) y muestra los suscriptores residenciales abastecidos (estratos 1 a 6), los no residenciales abastecidos (comercial y oficial) y las horas del mes en que se abasteció el servicio = horas del mes (días × 24) − las horas de las suspensiones registradas en «Suspensiones del servicio» ese mes. Debajo se ve cómo se calculó: suscriptores por estrato, horas y la lista de suspensiones del mes. Avisa si hay abastecidos sin estrato (no se cuentan), si el mes aún no termina y si las suspensiones suman más horas que el mes.
- **Qué es «abastecido»:** predio activo, con acueducto y sin el servicio dado de baja (estado «inactivo / dañado»): el mismo criterio de los suscriptores afectados en Suspensiones del servicio, que ahora lo comparte con el informe. Los suscriptores se cuentan con el estado de hoy: Fluvi no guarda cuántos había en cada mes.

## 1.6.1 — 2026-12-01

- **Documentos SGC visible para el administrador en una instalación nueva:** el rol admin no traía los permisos «Documentos SGC» y «Documentos SGC (avanzado)» (ni «Estado de facturación» de suscriptores), así que el módulo no aparecía en el menú. En ACBUM no se notaba porque se habían asignado a mano desde Roles; ahora el admin los recibe en cualquier instalación. Una prueba revisa que cada permiso nuevo quede asignado.
- **El repositorio ya no trae documentos de ACBUM:** los procedimientos SGC (P-OP-001 a P-OP-007), la plantilla F-SGC-003 y los logos de ACBUM dejaron de versionarse; quien clone Fluvi para otro acueducto ya no los recibe. En la carpeta de ACBUM siguen donde estaban.

## 1.6.0 — 2026-12-01

Fluvi listo para instalarse en otro acueducto que empieza de cero (ver ONBOARDING.md).

- **Nuevo suscriptor con un formulario** (Suscriptores → «Nuevo suscriptor», permiso Suscriptores avanzado). Antes solo se podían crear con el Excel o desde Integrasoft. Se llenan el titular y el predio: NUID (propone el siguiente consecutivo), dirección, barrio, estrato, ruta, servicios (acueducto / alcantarillado) y Número Predial Nacional. Al escribir el documento del titular, si esa persona ya está registrada (porque tiene otro predio) se toma esa en vez de crear una repetida; la cédula se reconoce con o sin puntos. El predio entra «Sin medidor» y al crearlo se abre su ficha. Queda en el Historial de cambios quién lo creó.
- **Agregar predio desde el tercero:** en la ficha de un tercero (pestaña Terceros), «Agregar predio» abre el mismo formulario con el titular ya puesto.
- **PDF y Excel con la marca de cada acueducto:** el encabezado de los PDF (logo y color) y el de los Excel salen de la empresa configurada (Panel de administración → Empresa), ya no del logo y el azul de ACBUM fijos en el código. En ACBUM se ven igual que antes (es el mismo logo).
- **Íconos de la app con el logo de la empresa:** el ícono de la pestaña del navegador y el de la app instalada en el celular se hacen con el logo configurado (sin logo, una gota en el color de la empresa). El color de la barra del celular también sigue el de la empresa.
- **Sin textos de ACBUM fijos:** la página pública de PQRS y la lista de PQRS usan el nombre y el dominio de la empresa configurada. Una base de datos nueva ya no trae los puntos de muestreo de Mocoa ni los encabezados de correo de PQRS con el nombre de ACBUM (la de ACBUM no cambia).

## 1.5.5 — 2026-11-29

- **Aviso de versión nueva al instante:** sale apenas el navegador detecta la versión nueva (unos 10 s después de publicarla), con «Descargándola…» mientras baja; la cuenta regresiva empieza cuando queda lista. Antes el aviso no aparecía hasta terminar la descarga: con internet lento de celular, más de un minuto sin ver nada.
- **Actualizaciones más livianas:** React y el router van en un archivo aparte que casi nunca cambia, así que cada actualización baja ~35 % menos (antes se bajaba casi toda la app de nuevo cada vez).
- **Foto de la lectura:** la guía del medidor se queda encima de la foto ya tomada, para cuadrarla con «Girar». «Repetir» pasa a ser «Tomar otra», con ícono de cámara (la flecha circular se confundía con «Girar»). En la pantalla de captura, «Tomar foto del medidor» es un botón grande arriba de todo; con la foto tomada se ve la miniatura (tocándola se ve grande) con «Tomar otra» y «Quitar». «Subir una foto guardada» queda abajo, como alternativa.

## 1.5.4 — 2026-11-29

- **Lecturas:** ya no se puede guardar una lectura menor que la del periodo anterior (o, si es la primera, menor que la lectura inicial del medidor): el consumo saldría negativo, y casi siempre es un número mal digitado o la lectura de otro medidor. La pantalla de captura lo avisa apenas se escribe el número (también sin conexión) y no deja guardar; el servidor también lo rechaza. Si el medidor de verdad marca menos (lo cambiaron o gira al revés), se registra «No se tomó lectura este mes» con el motivo. Al capturar un mes atrasado, tampoco puede pasar la lectura del mes siguiente ya registrada. Corregir solo la foto o la observación de una lectura vieja que ya había quedado por debajo se sigue pudiendo.
- **Consumos atípicos:** ahora también salen los de consumo negativo (la lectura quedó por debajo de la anterior), primero en la lista, con la lectura anterior y la actual para ver el error. Filtro «Consumo negativo» / «Consumo alto». Los consumos negativos del histórico ya no bajan el promedio con el que se calcula si un consumo es alto. En Reportes, el enlace a los atípicos dice cuántos son negativos.
- **Foto de la lectura derecha:** la cámara muestra encima la silueta de un medidor (carátula redonda y recuadro amarillo para los números, con «Arriba» marcado) para girar el celular hasta que los números queden derechos. Es solo una guía: la foto se guarda completa. El botón «Guía» la oculta.
- **Botón «Girar»** al revisar la foto (en todas las cámaras de la app): cada toque la gira 90°, para cuando el medidor está en una caja donde no se puede tomar derecho. Siempre se gira desde la foto original, sin perder calidad.

## 1.5.3 — 2026-11-27

- **De la PQR al predio:** en el detalle de una PQR ligada a un predio, el botón «Ver predio» abre la ficha del predio (consumo, lecturas, medidor) encima de la PQR; al cerrarla, la PQR sigue igual, con la respuesta a medio escribir intacta. Si la PQR no quedó ligada a un predio pero sí a un tercero, se listan los predios de ese tercero, cada uno con su botón. En la lista de PQRS, una casita junto al radicado abre la ficha directamente (si el tercero tiene varios predios, abre la PQR para elegir). Solo aparece a quien tiene permiso de ver suscriptores.

## 1.5.2 — 2026-11-27

- **Constancia de radicación (PDF), más compacta:** el número de radicado va en la franja azul de arriba, a la derecha (antes era un recuadro grande aparte), y el QR de seguimiento al lado de los datos de quien radica, en la primera hoja (antes iba al pie de la última y, con descripciones largas, quedaba solo en una hoja casi vacía). Los recuadros de datos son más bajos, la fecha y la hora van juntas y el predio cabe en una fila, así que la descripción empieza en la primera hoja. Una descripción larga sigue en la hoja siguiente con el título «(continúa)» (antes el recuadro se cortaba), y las hojas 2 en adelante llevan el radicado arriba y «Página X de Y» abajo.
- **Constancia de radicación (PDF):** ya no aparece una «Ð» en cada salto de línea de la descripción (pasaba con las PQR radicadas con fotos, cuyos saltos de línea llegan al estilo Windows). También se quitan los emojis y símbolos que la fuente del PDF no puede dibujar.
- **Responder una PQR:** el cuadro del mensaje empieza con 10 líneas, crece mientras se escribe hasta media pantalla y tiene el botón «Ampliar» para escribir a pantalla completa (se vuelve con «Listo» o Esc).
- **Lista de PQRS:** primero las radicadas, luego en proceso, resueltas y cerradas, con la más reciente arriba en cada grupo (antes iban primero las sin responder más antiguas). Cada columna se ordena con un clic en su título; «Fecha» empieza por las más recientes. «Volver al orden por estado» deshace el orden elegido.

## 1.5.1 — 2026-11-27

- **Formulario público de PQR:** quien elige «continuar sin buscar» ya no ve «No encontramos ese documento registrado» (no había buscado ninguno). Ahora dice «Completa tus datos para continuar» con un enlace para volver a buscar el documento.

## 1.5.0 — 2026-11-27

- **¿Le llegó el correo al ciudadano?** Con el seguimiento de entrega activado (Administración → Empresa → Seguimiento de entrega de correos), Brevo le avisa a Fluvi qué pasó con cada correo y el detalle de la PQR lo muestra: «Entregado», «Entregado y abierto», «No llegó: la dirección no existe» (con el motivo) o «Entrega aplazada». Botón «Ver seguimiento» con todos los avisos y su hora. «Abierto» es un indicio: Apple Mail abre todo solo (esas aperturas se muestran aparte y no cuentan) y quien bloquea imágenes lo puede leer sin que se registre.
- **En la lista de PQRS:** el ícono de correo con alerta ahora también marca las PQR cuyo correo rebotó.
- **Corregir correo o celular** desde el detalle de la PQR (permiso PQRS avanzado). «Reenviar» manda a la dirección corregida, y los avisos de la dirección vieja quedan en el seguimiento como envío anterior. Si la PQR está enlazada a un tercero con el mismo dato equivocado, se corrige también ahí. Queda en el Historial de cambios.
- **Copia oculta a pqrs@:** cada correo al ciudadano (constancia, mensajes y respuesta final) llega también, oculto, al buzón del remitente. Se puede apagar en Empresa → Correo.
- **Formulario público:** al pasar al segundo paso se revisa el correo. Si el dominio no existe o no recibe correos, no deja seguir y dice por qué; si parece un error de escritura en un proveedor conocido («gmial.com», «hotmal.com»), sugiere la corrección. El servidor también rechaza al radicar un correo con un dominio inexistente. Sin internet no bloquea nada.

## 1.4.0 — 2026-11-27

- **Correos que ya no se pierden:** cada correo de PQRS se guarda en una bandeja de salida antes de enviarse. Si falla (servidor de correo caído, internet bloqueado), se reintenta solo durante unas 22 horas (1, 5 y 15 min, 1, 3, 6 y 12 h) antes de quedar «no se pudo enviar».
- **En el detalle de la PQR:** nueva sección «Correos al ciudadano» con el estado de cada correo y el motivo si falló, botón «Reenviar» y botón «Reenviar constancia de radicación» (sirve también para las PQR radicadas mientras el correo estuvo caído).
- **En la lista de PQRS:** un ícono marca las PQR que tienen correos sin salir.
- **Corrección:** el aviso interno «el ciudadano respondió en la PQR…» ahora llega al buzón del remitente (pqrs@acbum.com.co); con el servicio de envío se habría ido al usuario técnico de Brevo.

## 1.3.2 — 2026-11-27

- **Correo por servicios de envío (puerto 2525):** Fluvi ahora usa cifrado STARTTLS en cualquier puerto que no sea el 465 (587, 2525…) y exige el cifrado (no manda la clave sin cifrar). Permite enviar por un servicio como Brevo cuando el proveedor de internet bloquea 465 y 587. Antes solo el 587 funcionaba así y el 2525 fallaba. Pista sobre los puertos en Administración → Empresa → Correo.

## 1.3.1 — 2026-11-26

- **Formulario público de PQR:** ya no se recarga solo mientras el ciudadano escribe. Pasaba una vez, en quien tenía guardada una versión vieja del sitio de PQRS, al actualizarse a la fuerza. En los sitios públicos (PQRS y documentos) la versión nueva ahora se activa cuando el visitante cierra la página; en la app operativa sigue el aviso con cuenta regresiva.

## 1.3.0 — 2026-11-26

- **Eliminar una PQR** (solo administradores, permiso nuevo «PQRS (eliminar)»): botón «Eliminar» en el detalle de la PQR, con confirmación escribiendo el radicado. Se borran sus mensajes, fotos y adjuntos; las facturas, notas, acuerdos de pago y suspensiones que la citaban se conservan sin el vínculo. Deja de aparecer en el reporte del SUI, así que es para duplicados o pruebas. Queda registrado en el Historial de cambios (filtro «PQR eliminadas») quién la eliminó y cuál era.

## 1.2.0 — 2026-11-24

- **Sincronización de suscriptores con Integrasoft (ControlBlue):** Fluvi lee los predios del SQL Server de Integrasoft (solo lectura) cada 5 minutos y se deja igual que Integrasoft: nombre, identificación, direcciones, barrio, estrato, ruta (código alterno), estado del predio, acueducto y alcantarillado. Los predios nuevos se crean; los que no están en Integrasoft no se borran. No se tocan coordenadas, medidores, lecturas ni cotitulares.
- Nueva pestaña **Integrasoft** en el Panel de administración: estado de la conexión, **Simular** (ver qué cambiaría sin aplicar nada), **Sincronizar ahora** e historial de corridas con el detalle de cada cambio. Permisos nuevos: «Integrasoft» e «Integrasoft (avanzado)».
- Los cambios automáticos quedan en el Historial de cambios como «Integrasoft (automático)». Si hay demasiados cambios de una vez o Integrasoft devuelve muy pocos predios, la corrida automática se detiene y espera revisión.
- El formulario de edición del suscriptor avisa que esos campos se sobrescriben desde Integrasoft.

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
