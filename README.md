# AlquileresQva — MVP de renta de casas y apartamentos

**Versión actual de la web: `v1.15.0`** · [Historial de versiones](#11-historial-de-versiones-web)

**Descarga la app Android 1.8:** [AlquileresQva-1.8.apk](https://github.com/ChesterDCh/AlquileresQva/releases/download/v1.8.0/AlquileresQva-1.8.apk)

Aplicación full-stack en español con **tres proyectos independientes**:

| Carpeta | Tecnología | Qué hace |
| --- | --- | --- |
| `api/` | Node + Express + TypeScript + Prisma + SQLite | Backend REST, autenticación JWT y base de datos |
| `web/` | Vite + React + TypeScript | Sitio web: buscar, publicar y solicitar |
| `mobile/` | Expo + React Native | App móvil con las mismas funciones |

> La web y el móvil consumen **la misma API**. Para pasar a producción, cambia SQLite por PostgreSQL y actualiza `JWT_SECRET`.

---

## 1. Requisitos

- Node.js 18+ (recomendado 20 o 22) y npm.
- Para el móvil: Expo Go en el teléfono o un emulador Android/iOS.

## 2. Backend

```bash
cd api
npm install
npm run db:setup     # genera el cliente, crea la BD y siembra datos demo
npm run dev          # http://localhost:4000
```

Comprueba: `http://localhost:4000/health` → `{ "ok": true }`.

### Usuarios de prueba

| Rol | Correo | Teléfono | Nick | Carnet | Contraseña |
| --- | --- | --- | --- | --- | --- |
| Arrendador | `arrendador@demo.com` | `55 1234 5678` | `arrendador` | `12345678901` | `demo1234` |
| Arrendador Nacional | `ana@demo.com` | `33 2222 8899` | `ana` | `23456789012` | `demo1234` |
| Inquilino | `inquilino@demo.com` | `55 9876 5432` | `inquilino` | `34567890123` | `demo1234` |

Puedes iniciar sesión con **correo, teléfono, nick o carnet de identidad**. Al crear cuenta, el correo es opcional, pero el **teléfono**, el **carnet de 11 números** y la **foto del carnet o pasaporte** son obligatorios. Las fotos se guardan en `api/uploads/` y se sirven en `/uploads/`.

## 3. Web

```bash
cd web
npm install
npm run dev          # http://localhost:5173
```

La web siempre llama a `/api` del mismo origen. En desarrollo, Vite redirige `/api`, `/uploads` y `/health` a `http://localhost:4000` (no hace falta configurar nada). `VITE_API_URL` solo se usa si apuntas a una API en otro servidor. Consulta `DEPLOY.md` para VPS, dominio `.cu`, HTTPS y traslado a otro servidor.

## 4. Móvil

```bash
cd mobile
npm install
npx expo start
```

Escanea el QR con Expo Go. La URL de la API se define en `mobile/.env`
(`EXPO_PUBLIC_API_URL=http://TU_IP_LOCAL:4000/api`). **No uses `localhost` desde el teléfono**:
usa la IP de tu máquina en la misma red (por ejemplo `http://192.168.1.10:4000/api`).

## 5. Funciones del MVP

- Registro / inicio de sesión con JWT. Al crear cuenta se elige **Arrendador** (Divisa o Nacional) o **Inquilino** y se verifica la identidad con carnet (11 números) y foto.
- Acceso social opcional con **Google, iCloud/Apple y Facebook** mediante OAuth oficial (nunca se pide la contraseña del proveedor). Si la cuenta no existe se crea automáticamente y se solicita carnet + foto al enviar la primera solicitud.
- En la página de inicio, **“Solicitudes” y “Mis solicitudes” solo aparecen para usuarios autenticados** (también en el pie de página).
- Los usuarios **Inquilino** ven un carrusel con anuncios de Revolico: `alquiler a cubanos` al filtrar **Arrendador Moneda Nacional** (precio en **CUP rojo**) y `alquiler a extranjeros` al filtrar **Arrendador Divisa** (precio en azul).
- Catálogo de propiedades con búsqueda por provincia/texto, tipo, tipo de renta, arrendador, precio y orden.
- Ficha de propiedad con datos del arrendador y formulario de solicitud. Para cuentas **Inquilino**, encima de **Enviar solicitud** aparece **Reservar Alojamiento**: abre un aviso de pago de la tercera parte del precio sobre la imagen de transferencia, exige dos toques en **Realizar pago** y muestra la advertencia final *“queda bajo tu propio riesgo”*. Esta web no procesa el pago.
- Publicar propiedades: solo visible para cuentas de **Arrendador**. Incluye **Precio de Alquiler** con moneda **CUP / USD / EUR**, **Provincia** (provincias de Cuba) y **Cuartos**.
- Solicitudes de alquiler: el inquilino envía mensaje, ingresos y fecha de mudanza. La reserva confirma el pago de la tercera parte con la contraseña de la cuenta y queda registrada como notificación con el monto pagado para el arrendador.
- Panel del arrendador: aprobar o rechazar solicitudes recibidas. En **Solicitudes recibidas** hay botones de filtro (**Todas / Pendientes / Aprobadas / Rechazadas**); por defecto se listan primero las pendientes (con aviso de reserva y monto pagado) y al final las rechazadas.
- Inquilinos y arrendadores pueden reportar incidencias desde **Panel → Incidencias**; el administrador las gestiona en **Panel de control → Órdenes de trabajo** con estados **Pendiente / En curso / Resuelto**.
- **Panel de control** (`/admin`, roles **GESTOR** y **ADMIN**): CRM con perfiles unificados (nombre, tipo de contacto, teléfono, WhatsApp, correo y carnet), pipeline Kanban de solicitudes/reservas/pagos, inventario con estado **Disponible/Ocupado**, reservas con tarifas por temporada (alta +25%, media +10%, baja base), facturas y alertas de impagos, contratos con plantillas/fianzas/renovaciones, liquidaciones a propietarios (renta neta = ingresos − comisión 15% − gastos), órdenes de trabajo, tareas automáticas de limpieza/mantenimiento y métricas de ocupación, ingreso promedio y vacancia. Al confirmar una reserva se generan automáticamente la factura pagada, el contrato, la fianza y las dos tareas automáticas.
- **Copia de Seguridad y restauración**: botón antes de **Generar informe** en la cabecera y en la barra lateral. Descarga `backup_YYYY-MM-DD_HH-mm-ss.zip` con `respaldo.xml`, `backup.json` y `LEEME.txt`. La descarga la pueden hacer **GESTOR** y **ADMIN**; la restauración solo **ADMIN**, desde el ZIP fechado.
- **Generar informe**: botón junto a **Actualizar** y al final de la barra lateral. Exporta la sección actual a **XLS**, **CSV**, **TXT** y **PDF**. XLS solo se habilita en secciones con tablas y **PDF es obligatorio en Contratos y fianzas y Finanzas y cobros**. El PDF se obtiene con el diálogo de impresión del navegador (**Guardar como PDF**); también se puede descargar el informe en **HTML** (.htm) para imprimirlo o guardarlo como PDF.
- Usuarios de acceso al panel: **gestor** / **Corredor27\*** (teléfono **63179490**, correo **yestermandc@gmail.com**) y **admin** / **Admin27\*** (teléfono **63179491**, correo **admin@alquileresqva.com**). El rol **ADMIN** edita y elimina cuentas indicando el motivo; **Recuperaciones** es exclusiva suya. Cámbialos en producción con `GESTOR_PASSWORD`, `GESTOR_EMAIL`, `GESTOR_PHONE`, `ADMIN_PASSWORD`, `ADMIN_EMAIL` y `ADMIN_PHONE` antes de crear las cuentas.
- Recuperación self-service (`/recuperar`, enlace rojo **Recuperar cuenta** debajo de **Iniciar sesión**): el usuario envía su carnet de 11 números, correo/teléfono opcionales y un mensaje; la solicitud aparece en **Panel de control → Recuperaciones** (solo **ADMIN**). A los **30 minutos** de la solicitud, si la cuenta tiene al menos una solicitud `PENDING` en sus propiedades y un contrato alquilado, introduce los **últimos 5 números del carnet** y recibe por **WhatsApp** (usuario y administrador) esos últimos 5 números más los **últimos 6 caracteres del código de contrato**. La combinación correcta en `/recuperar` o el botón **Reabrir** del panel **ADMIN** marcan la solicitud como **REVISADA**, envían la contraseña `Qva-...` por correo y muestran arriba, al lado del nombre, el aviso «ya puedes crear una nueva contraseña». Al tocarlo se escriben los códigos del WhatsApp y la contraseña nueva, y se pulsa **Guardar nueva contraseña**. También sigue disponible `/acceso?mode=reset` con token temporal de un solo uso. Hasta guardar la contraseña, las cuentas en recuperación no pueden publicar ni reservar alojamientos; mientras están `PENDIENTE`, solo se ven las solicitudes pendientes de aprobación y solo se pueden borrar publicaciones después de recibir el código.
- Favoritos.
- Buscador y filtro de provincias como **lista desplegable** (incluye el municipio especial **La Isla de la Juventud** en orden alfabético). El botón **Arrendador Moneda Nacional** y los marcos de las propiedades en **CUP** son rojos.
- Pie de página con **Contactar a Soporte Técnico** (`/soporte`) y los enlaces a **Aviso Legal**, **Política de privacidad** y **Condiciones de uso**. Todas las páginas legales muestran arriba un marco de **Advertencia** sobre estafas, robos o denuncias entre inquilino y arrendador.

## 6. Acceso con Google, iCloud y Facebook

Los botones “Entrar con…” aparecen debajo de **Entrar**. Para activarlos, completa `api/.env` con las credenciales de cada proveedor y configura estas URLs de retorno:

| Proveedor | Redirect URI |
| --- | --- |
| Google | `http://localhost:4000/api/auth/oauth/google/callback` (local) · `https://TU_DOMINIO/api/auth/oauth/google/callback` (producción) |
| Facebook | `http://localhost:4000/api/auth/oauth/facebook/callback` (local) · `https://TU_DOMINIO/api/auth/oauth/facebook/callback` (producción) |
| Apple | `http://localhost:4000/api/auth/oauth/apple/callback` (local) · `https://TU_DOMINIO/api/auth/oauth/apple/callback` (producción) |

Variables: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET`, `APPLE_CLIENT_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` y `OAUTH_API_BASE`.

Si un proveedor no está configurado, su botón queda desactivado. El proveedor entrega nombre y correo (y ubicación si está disponible); **la contraseña nunca se solicita ni se guarda**. Las cuentas nuevas se crean como Inquilino con identidad pendiente; al enviar una solicitud se piden teléfono, carnet y foto del documento.

## 7. Notificaciones por WhatsApp (CallMeBot)

Los avisos están **activos** (`CALLMEBOT_ENABLED=true`) y se envían **solo en cuatro eventos**:

1. **Nueva solicitud**: aviso al administrador con arrendador, propiedad, precio, inquilino, ingresos y mensaje. Si el arrendador activó “Avisos de nuevas solicitudes” en su panel, también recibe el aviso en su propio WhatsApp.
2. **Solicitud aprobada**: la propiedad pasa a **no disponible** y se envía un resumen con:
   - Nombre del arrendador y contacto `#Teléfono`.
   - Propiedad aprobada y estado `APROBADA`.
   - Disponibilidad actualizada.
   - Lista de las propiedades que **quedan disponibles de ese arrendador** (título, precio y ubicación), o `No quedan propiedades disponibles.`
3. **Solicitud rechazada**: se envía a **tu WhatsApp** (administrador) un reporte que dice `Ocupado` e incluye **nombre y teléfono del arrendador** y **nombre y teléfono del inquilino**. En el panel del inquilino el estado se muestra como `Ocupado`.
4. **Reporte de soporte**: el formulario de `/soporte` envía a tu WhatsApp el nombre, el teléfono/correo de contacto, el tipo (`Informar un Fallo`, `Violación de Derechos` u `Otro`) y la descripción.
5. **Combinación de recuperación**: al solicitar el reto, se envían los últimos 5 números del carnet y los últimos 6 caracteres del código de contrato al WhatsApp del usuario y al número de administración (`CALLMEBOT_PHONE`). Si coinciden, se envía una sola vez.

`POST /api/support/report` es público y valida los datos antes de enviar el mensaje. Para pruebas locales, `CALLMEBOT_DEV_LOG=true` imprime los WhatsApp en la consola sin llamar a CallMeBot.

Ya **no se envían** avisos de registro, publicación de propiedades, cuentas OAuth ni reportes cada 20 minutos. El reporte periódico solo se activa si pones `STATUS_REPORTS_ENABLED=true` en `api/.env`.

Para pausar todos los avisos: `CALLMEBOT_ENABLED=false` en `api/.env` y reiniciar la API.

## 8. Endpoints principales

```
POST   /api/auth/register
POST   /api/auth/login
GET    /api/auth/me
PATCH  /api/auth/me
PATCH  /api/auth/me/identity         (teléfono, carnet y foto para cuentas OAuth)
GET    /api/auth/oauth/:provider/status
GET    /api/auth/oauth/:provider/start
GET|POST /api/auth/oauth/:provider/callback
POST   /api/uploads/identity         (foto del carnet o pasaporte en base64)

GET    /api/feeds/revolico           (?landlordType=MONEDA_NACIONAL|DIVISA)
GET    /api/properties               (?q=&city=&type=&minPrice=&maxPrice=&bedrooms=&sort=&page=&limit=)
GET    /api/properties/mine
GET    /api/properties/favorites
POST   /api/properties
GET    /api/properties/:id
PATCH  /api/properties/:id
DELETE /api/properties/:id
POST   /api/properties/:id/favorites

POST   /api/applications/property/:propertyId
POST   /api/applications/reserve         (reserva con contraseña → notificación y monto pagado)
GET    /api/applications/mine
GET    /api/applications/received
PATCH  /api/applications/:id/status

POST   /api/support/report           (reporte de soporte → WhatsApp del administrador)
POST   /api/recovery/request         (carnet obligatorio → solicitud pendiente en el panel)
POST   /api/recovery/challenge       (últimos 5 del carnet → envía combinación; 425 si < 30 min)
POST   /api/recovery/confirm         (carnet + últimos 6 del contrato → restablece y da token reset)
GET    /api/recovery/pending-applications  (token challenge: solo solicitudes PENDING)
DELETE /api/recovery/properties/:id  (token challenge: borrar publicación durante la recuperación)
POST   /api/auth/reset-password      (token reset: contraseña definitiva, un solo uso)
POST   /api/work-orders              (inquilino/arrendador reporta incidencia)
GET    /api/work-orders/mine

GET    /api/admin/overview           (solo GESTOR: CRM completo)
POST   /api/admin/work-orders        (solo GESTOR: registrar incidencia)
PATCH  /api/admin/work-orders/:id    (PENDIENTE | EN_CURSO | RESUELTO)
PATCH  /api/admin/tasks/:id          (PENDIENTE | COMPLETADA)
PATCH  /api/admin/invoices/:id/paid  (marcar cobro como pagado)
PATCH  /api/admin/recovery/:id       (PENDIENTE | REVISADA)
POST   /api/admin/contracts          (plantilla, fianza y fechas)
```

## 9. Limitaciones de la versión actual

- Pagos / cobros en línea (la reserva **registra** el pago de la tercera parte; no cobra ni transfiere dinero).
- Firma digital de contratos (se generan fichas y plantillas, no se firman electrónicamente).
- Subida de fotos de las propiedades (se cargan por URL).
- Verificación automática de identidad (solo se confirma la carga de la foto del carnet o pasaporte).
- Restablecimiento automático de contraseña: `/recuperar` crea una solicitud que revisa el administrador en el panel; no envía enlaces de reset.

## 10. Producción y traslado a VPS

Consulta **`DEPLOY.md`** para el despliegue completo con Docker Compose, Caddy + HTTPS automático, dominio `.cu`, DNS, backups y migración a otro servidor. Para un tutorial de **requisitos y checklist antes de mudarte**, consulta **`TUTORIAL_MUDANZA.md`**. Resumen:

1. Copia el proyecto sin `node_modules`, `dist` ni `.env` real.
2. `cp .env.example .env` y `cp api/.env.example api/.env`; cambia `DOMAIN`, `PUBLIC_BASE_URL` y `JWT_SECRET`.
3. Apunta el dominio a la VPS y abre los puertos 80/443.
4. `mkdir -p data/db data/uploads && docker compose up -d --build`.
5. Verifica `https://TU_DOMINIO/api/health`.

Para escalar a PostgreSQL, cambia `provider` en `api/prisma/schema.prisma`, configura `DATABASE_URL` y añade el servicio a `docker-compose.yml`. También conviene añadir rate limiting y almacenamiento externo de imágenes; el restablecimiento automático de contraseña ya está incluido en la recuperación self-service.

## 11. Historial de versiones (web)

Cambios de la interfaz web (`web/`), ordenados de la versión más reciente a la más antigua. La versión publicada es **v1.15.0**; se recomienda usar el mismo número para la etiqueta (`tag`) de GitHub. La APK nativa correspondiente es **1.8** (`v1.8.0`).

### v1.15.0 — Mapa de rentas en vivo en la portada

- La portada sustituye el buscador del banner por un **mapa de Google** con las rentas y alquileres cercanos; ocupa el mismo espacio y conserva la cabecera, el marquee y la barra de filtros del sitio.
- El mapa se centra en la **ubicación del usuario** (GPS, datos móviles o Wi-Fi) con `watchPosition` y se recarga cuando el dispositivo informa un desplazamiento de más de ~500 m; sin ubicación disponible muestra La Habana (23.0881618, -82.3853062) e incluye el enlace **Abrir en Google Maps**.
- La APK concede el acceso a la ubicación de la WebView (`onGeolocationPermissionsShowPrompt`) después de pedir el permiso de Android, y declara `ACCESS_FINE_LOCATION` y `ACCESS_COARSE_LOCATION`.
- Archivos: `web/src/components/RentalMap.tsx`, `web/src/pages/Home.tsx`, `web/src/styles.css`, `web/public/novedades.json`, `mobile/android-webview/app/src/main/java/cu/github/alquileres/MainActivity.java`, `mobile/android-webview/app/src/main/AndroidManifest.xml` y `mobile/android-webview/app/build.gradle`.

### v1.14.0 — Perfil del usuario, anuncios destacados y selector de fotos

- En **Crear cuenta**, la foto del carnet o pasaporte ahora es **opcional** y se eliminó la casilla **Soy residente nacional**. El ejemplo del nick dice `Chester`.
- La cuenta registrada puede editar su **nombre de perfil, nick y foto de perfil** desde la pestaña **Mi perfil** del panel; el nombre y el avatar aparecen junto al botón **Salir** de la cabecera.
- La APK incorpora el **selector de archivos del sistema** (`onShowFileChooser`) para que los campos de foto funcionen dentro de la WebView.
- En la portada, el carrusel de Revolico se **refresca al volver a la página** y, con el filtro **Todos los arrendadores**, muestra solo los **anuncios destacados de Divisa, Moneda Nacional y Vacacional**, con la descripción en dorado.
- Archivos: `web/src/pages/AuthPage.tsx`, `web/src/pages/Dashboard.tsx`, `web/src/pages/Home.tsx`, `web/src/components/Header.tsx`, `web/src/components/RevolicoFeed.tsx`, `web/src/lib/publicationNotices.ts`, `web/src/auth.tsx`, `web/src/types.ts`, `web/src/github/setup.ts`, `web/src/styles.css`, `web/public/novedades.json`, `api/prisma/schema.prisma`, `api/src/routes/auth.routes.ts`, `api/src/routes/uploads.routes.ts`, `mobile/android-webview/app/src/main/java/cu/github/alquileres/MainActivity.java` y `mobile/android-webview/app/build.gradle`.

### v1.13.0 — Barra inferior con iconos, filtro de arrendador y avisos de publicaciones

- La APK usa una barra inferior de botones **transparentes e iconografiados**: Explorar, Solicitudes, Publicar, Avisos y Entrar/Salir. Cada botón muestra un icono vectorial sobre su etiqueta, sin fondos de colores. El botón de cuenta dice `Entrar` sin sesión y `Salir` con sesión iniciada.
- En la portada, los filtros **Arrendador Divisa**, **Arrendador Moneda Nacional** y **Arrendador Vacacional** se unifican en una sola lista desplegable **Arrendador**, situada junto a **Tipo de renta**.
- Nuevos avisos de publicaciones: la web consulta `/api/properties/news` y muestra las novedades en la pestaña **Notificaciones** y como aviso emergente. En GitHub Pages y dentro de la APK se lee `novedades.json` publicado junto al sitio, de modo que los usuarios de la APK reciben la notificación nativa de Android (`AndroidBridge.notifyPublication`).
- El release de GitHub se titula solo `AlquileresQva 1.6`, sin descripciones del diseño.
- Archivos: `web/src/pages/Home.tsx`, `web/src/pages/Dashboard.tsx`, `web/src/components/PublicationNotifier.tsx`, `web/src/lib/publicationNotices.ts`, `web/src/types.ts`, `web/src/auth.tsx`, `web/src/App.tsx`, `web/src/constants.ts`, `web/src/styles.css`, `web/public/novedades.json`, `api/src/routes/properties.routes.ts`, `mobile/android-webview/app/src/main/java/cu/github/alquileres/MainActivity.java`, `mobile/android-webview/app/src/main/res/layout/main.xml`, `mobile/android-webview/app/src/main/res/drawable/ic_nav_*.xml`, `mobile/android-webview/app/src/main/res/drawable/ic_notification.xml` y `mobile/android-webview/app/build.gradle`.

### v1.5.0 — Barra inferior redondeada y descarga desde la web

- La APK sustituye los botones flotantes verticales por una barra inferior horizontal con cinco botones redondeados: Explorar, Solicitudes, Publicar, Notificaciones y Entrar/Salir de la cuenta.
- La barra usa los colores solicitados: blanco, azul, rojo, verde y negro. El botón negro dice `Entrar` sin sesión y `Salir de la cuenta` con sesión iniciada; en este último caso cierra la sesión.
- Se añade la pestaña **Notificaciones** al panel (`#/panel?tab=notificaciones`) con solicitudes recibidas/propias y avisos de recuperación.
- El enlace de descarga de `AlquileresQva-1.5.apk` aparece con efecto `marquee` en la cabecera y el pie de la web local y de GitHub Pages.
- Archivos: `web/src/constants.ts`, `web/src/components/Header.tsx`, `web/src/components/Footer.tsx`, `web/src/styles.css`, `web/src/auth.tsx`, `web/src/pages/Dashboard.tsx`, `mobile/android-webview/app/src/main/java/cu/github/alquileres/MainActivity.java`, `mobile/android-webview/app/src/main/res/layout/main.xml`, `mobile/android-webview/app/src/main/res/drawable/*.xml`, `mobile/android-webview/app/src/main/res/values/strings.xml` y `mobile/android-webview/app/build.gradle`.

### v1.12.0 — Recuperación self-service con carnet y contrato

- **Recuperar cuenta** ya no depende de que el administrador marque la solicitud como revisada. A los 30 minutos (`RECOVERY_DELAY_MINUTES`), con la cuenta `PENDIENTE`, una solicitud `PENDING` y un contrato existente, el usuario ingresa los últimos 5 números del carnet y recibe por WhatsApp la combinación formada por esos 5 números y los últimos 6 caracteres de `Contract.code`. El reto se envía al usuario y al administrador (`CALLMEBOT_PHONE`) con deduplicación de números; antes de los 30 minutos la API responde `425`.
- La combinación correcta en `/recuperar`, o el botón **Reabrir** del panel **ADMIN**, marcan la solicitud como **REVISADA**. Se envía la contraseña `Qva-...` por correo y se abre `/acceso?mode=reset` con un **token temporal de un solo uso** para elegir la contraseña definitiva. El token de recuperación tiene audiencia propia (`purpose: recovery`) y **no sirve como sesión normal**; el token de reset caduca a los 30 minutos y solo se consume una vez.
- Tras la aprobación aparece, junto al nombre del usuario, el aviso «ya puedes crear una nueva contraseña». Al tocarlo se abre un panel con los últimos 5 números del carnet, los últimos 6 caracteres del contrato, la contraseña nueva y su confirmación; **Guardar nueva contraseña** valida la combinación, desbloquea la cuenta y deja de mostrar el aviso.
- Mientras la recuperación está `PENDIENTE` o `REVISADA` sin contraseña guardada: las cuentas no pueden publicar ni reservar alojamientos (`423`). En `PENDIENTE` solo se listan las solicitudes pendientes de aprobación, se bloquean editar/cambiar estado/subir fotos y borrar propiedades solo se permite después de recibir el código. Los intentos incorrectos se cuentan y se bloquean tras `RECOVERY_MAX_ATTEMPTS` (5 por defecto).
- **Recuperaciones** del panel **ADMIN** muestra cuándo se envió la combinación, los intentos y el estado; el botón **Reabrir** aprueba la solicitud: pasa a **REVISADA**, asegura el envío de la combinación por WhatsApp, envía la contraseña temporal y avisa al usuario en su perfil.
- Configuración nueva: `RECOVERY_DELAY_MINUTES`, `RECOVERY_CHALLENGE_MINUTES`, `RECOVERY_MAX_ATTEMPTS` y `CALLMEBOT_DEV_LOG` en `api/.env`. SMTP sigue siendo obligatorio para enviar la contraseña generada.
- Archivos: `api/prisma/schema.prisma`, `api/src/lib/auth.ts`, `api/src/lib/recovery.ts`, `api/src/lib/notifier.ts`, `api/src/lib/backup.ts`, `api/src/app.ts`, `api/src/routes/recovery.routes.ts`, `api/src/routes/auth.routes.ts`, `api/src/routes/properties.routes.ts`, `api/src/routes/applications.routes.ts`, `api/src/routes/uploads.routes.ts`, `api/src/routes/admin.routes.ts`, `web/src/api.ts`, `web/src/auth.tsx`, `web/src/types.ts`, `web/src/components/Header.tsx`, `web/src/components/RecoveryPasswordModal.tsx`, `web/src/pages/Recovery.tsx`, `web/src/pages/AuthPage.tsx`, `web/src/pages/Dashboard.tsx`, `web/src/pages/Admin.tsx`, `web/src/styles.css`, `api/.env.example`.

### v1.11.1 — Copias fechadas, restauración restringida y correo de recuperación

- La copia de seguridad ya no se llama `fecha reciente.zip`: se descarga como **`backup_YYYY-MM-DD_HH-mm-ss.zip`** (`backup_#fecha.zip`) para identificarla antes de restaurar. El panel muestra el nombre exacto descargado y el ZIP sigue conteniendo `respaldo.xml`, `backup.json` y `LEEME.txt`.
- **Solo la cuenta ADMIN puede restaurar**. El rol **GESTOR** conserva el botón de descarga, pero ya no ve **Seleccionar ZIP para restaurar**; la API devuelve `403` si intenta llamar a `/api/admin/restore`.
- Al marcar una solicitud de **Recuperaciones** como **Revisada**, el servidor genera una contraseña nueva, la guarda con bcrypt y la envía por correo a la cuenta encontrada por carnet. La acción queda registrada en el historial de cambios. Si falla el envío, se revierte la contraseña y el estado de la solicitud.
- El correo se configura con `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` y `SMTP_FROM` en `api/.env`.
- Archivos: `api/src/lib/backup.ts`, `api/src/lib/mail.ts`, `api/src/routes/admin.routes.ts`, `api/package.json`, `api/.env.example`, `web/src/pages/Admin.tsx`, `web/package.json`, `README.md`, `DEPLOY.md`, `TUTORIAL_MUDANZA.md`.

### v1.11.0 — Rol administrador, respaldos ZIP y borrado seguro

- Nuevo rol **ADMIN** con acceso a `/admin`: usuario `admin`, nombre `administrador`, contraseña `Admin27*` y teléfono `63179491` (configurable con `ADMIN_PASSWORD`, `ADMIN_EMAIL` y `ADMIN_PHONE`). Tiene las mismas secciones CRM que **GESTOR**, más **Recuperaciones**; el gestor ya no ve esa sección ni puede responder esas solicitudes.
- En **Perfiles unificados**, la cuenta **ADMIN** puede editar nombre, correo, nick, teléfono, carnet, rol y tipo de arrendador. Toda modificación y eliminación pide un **motivo/razón** y queda en el **Registro de cambios** con responsable, cuenta afectada y fecha.
- Tanto **GESTOR** como **ADMIN** tienen **Copia de Seguridad y restauración** antes de **Generar informe**. Descarga `fecha reciente.zip`, que contiene `respaldo.xml` con todas las tablas en XML, `backup.json` con los datos necesarios para restaurar cuentas e informes y `LEEME.txt`. La restauración reemplaza los datos actuales por los de la copia y también queda auditada.
- Al eliminar una **cuenta de usuario** o una **publicación de propiedad**, el primer toque solo prepara la confirmación; en el segundo se solicita la **contraseña**. La API vuelve a verificarla con bcrypt antes de borrar y responde `Contraseña incorrecta` si no coincide.
- Archivos: `api/prisma/schema.prisma`, `api/prisma/seed-admin.ts`, `api/src/lib/auth.ts`, `api/src/lib/backup.ts`, `api/src/routes/admin.routes.ts`, `api/src/routes/properties.routes.ts`, `api/docker-entrypoint.sh`, `web/src/pages/Admin.tsx`, `web/src/pages/Dashboard.tsx`, `web/src/pages/AuthPage.tsx`, `web/src/components/Header.tsx`, `web/src/types.ts`, `web/src/styles.css`.

### v1.10.0 — Llamada/WhatsApp, edición controlada y orden CUP/USD

- En el detalle de la propiedad, el teléfono de "Publicado por" abre la **aplicación de llamadas del dispositivo** mediante `tel:número`. Debajo se agregó un botón de **WhatsApp** que abre `https://wa.me/número?text=` con la descripción de la publicación ya precargada.
- Cada arrendador puede **editar sus propiedades en cualquier momento** si están **Disponibles**, **Reservadas** o **Rechazadas**. Si están **Ocupadas**, la edición se bloquea según el tipo de renta: **24 horas** (por horas), **una semana** (por días) y **3 semanas** (por meses o tiempo indefinido, cuando hay 2 o más publicaciones disponibles). El botón **Editar** queda deshabilitado y la API devuelve `423` con el motivo; el formulario reutiliza **Publicar** con el modo **Editar propiedad** y **Guardar cambios**.
- En el inicio, las publicaciones de **Arrendador Moneda Nacional** van primero, **CUP y luego USD**, tanto las que tienen foto como las que no; el resto de publicaciones (Divisa) continúan después. El orden se aplica también en la API para que la paginación sea correcta.
- En **Mis solicitudes** del inquilino: la etiqueta **Aprobada** ahora dice **Disponible**, el orden es **Reserva pagada → Disponibles → Pendientes → Ocupadas** al fondo, y se agregó el filtro **Todas / Pendientes / Disponibles / Ocupadas**, igual al del panel del arrendador.
- Archivos: `web/src/pages/PropertyDetail.tsx`, `web/src/pages/Dashboard.tsx`, `web/src/pages/Home.tsx`, `web/src/components/PropertyCard.tsx`, `web/src/types.ts`, `web/src/styles.css`, `api/src/routes/properties.routes.ts`.

### v1.9.0 — Orden, fecha de publicación y estado de vista

- Las publicaciones **sin foto** se agrupan al final del inicio en una lista aparte; las que tienen foto se muestran primero en la cuadrícula.
- Cada tarjeta muestra la **fecha de publicación** en lenguaje natural: **Ahora mismo**, **Hace X minutos**, **Hace X horas** o **Hace X días** (con la fecha completa al pasar el cursor). El orden por defecto sigue siendo de más reciente a más antiguo.
- En cuentas **Inquilino**, las publicaciones favoritas con foto suben arriba, manteniendo el orden de publicación dentro de cada grupo.
- Las publicaciones sin foto de inquilinos muestran **No visto**, **Visto** o **Visto recientemente** (últimas 24 horas). Al abrir el detalle de una propiedad se registra la visita.
- La API responde con `Cache-Control: no-store` para evitar estados de sesión obsoletos por respuestas `304`.
- Archivos: `web/src/pages/Home.tsx`, `web/src/pages/PropertyDetail.tsx`, `web/src/pages/Dashboard.tsx`, `web/src/components/PropertyCard.tsx`, `web/src/utils.ts`, `web/src/types.ts`, `web/src/styles.css`, `api/src/routes/properties.routes.ts`, `api/src/app.ts`, `api/prisma/schema.prisma`.

### v1.8.0 — Galería de fotos, colores y avisos emergentes

- **Publicar** permite agregar imágenes desde el dispositivo (JPG, PNG o WebP, hasta 5 MB por imagen) con un máximo de **5 fotos** por propiedad; se muestran vistas previas y se pueden quitar antes de publicar. La URL de imagen externa sigue siendo opcional.
- Las propiedades sin foto aparecen en el inicio **a modo de lista**, mostrando solo **título y precio de alquiler**.
- La descripción de las tarjetas usa el tipo de arrendador: **Arrendamiento Nacional** con marco y descripción rojos y texto amarillo/dorado; **Arrendado Divisa** con cuadro azul y texto verde.
- El inicio de una cuenta **Arrendador** muestra solo **sus publicaciones**, con el estado **Disponible / Ocupado** en cada propiedad.
- Mientras la cuenta del arrendador está abierta, las nuevas solicitudes pendientes generan **avisos emergentes (“puff”)** en la web y, si se concede permiso, notificaciones del navegador, sin añadir nuevos mensajes de WhatsApp.
- Archivos: `web/src/pages/Dashboard.tsx`, `web/src/pages/Home.tsx`, `web/src/pages/PropertyDetail.tsx`, `web/src/components/PropertyCard.tsx`, `web/src/components/RequestNotifier.tsx`, `web/src/types.ts`, `web/src/styles.css`, `api/prisma/schema.prisma`, `api/src/routes/properties.routes.ts`, `api/src/routes/uploads.routes.ts`.

### v1.7.0 — Generar informes

- Botón **Generar informe** junto a **Actualizar** en la cabecera de `/admin` y al final de la barra lateral, debajo de **Recuperaciones**.
- Exporta la sección activa del CRM a **XLS**, **CSV**, **TXT** y **PDF**, con opción adicional de **HTML** (`.htm`) para imprimir o guardar como PDF desde el navegador.
- **XLS** se habilita únicamente en secciones tabulares; queda desactivado en Resumen y Reportes.
- **PDF obligatorio** en **Contratos y fianzas** y en **Finanzas y cobros** (casilla marcada y bloqueada).
- El PDF se obtiene con el diálogo de impresión del navegador (**Guardar como PDF**) y con estilos de impresión propios.
- Archivos: `web/src/pages/Admin.tsx`, `web/src/styles.css`.

### v1.6.0 — Incidencias de inquilinos y arrendadores

- Nueva pestaña **Incidencias** en `Panel` (`/panel`) para inquilinos y arrendadores, con formulario de título, descripción, prioridad y propiedad opcional (solo arrendadores).
- Listado de incidencias propias con estado y prioridad.
- Endpoints autenticados `POST /api/work-orders` y `GET /api/work-orders/mine`; el administrador gestiona los reportes en **Panel de control → Órdenes de trabajo** con estados **Pendiente / En curso / Resuelto**.
- Archivos: `web/src/pages/Dashboard.tsx`, `web/src/styles.css`, `api/src/routes/workOrders.routes.ts`.

### v1.5.0 — Panel de control administrativo y recuperación

- Nueva ruta `/admin`, exclusiva para rol **GESTOR**, con 12 módulos: resumen, perfiles unificados, pipeline Kanban, inventario, reservas y temporadas, finanzas y cobros, contratos y fianzas, liquidaciones, órdenes de trabajo, automatización, reportes y recuperaciones.
- Al confirmar una reserva se generan automáticamente factura pagada, contrato con fianza y dos tareas (limpieza y mantenimiento).
- Usuario gestor dedicado (`gestor`) configurable con `GESTOR_PASSWORD`, `GESTOR_EMAIL` y `GESTOR_PHONE`.
- Recuperación de cuenta en `/recuperar`, enlazada debajo de **Iniciar sesión**: carnet de 11 números obligatorio y solicitud pendiente en **Panel de control → Recuperaciones**.
- La cabecera muestra **Panel de control** para el gestor y oculta **Solicitudes**.
- Archivos: `web/src/pages/Admin.tsx`, `web/src/pages/Recovery.tsx`, `web/src/pages/AuthPage.tsx`, `web/src/components/Header.tsx`, `web/src/App.tsx`, `web/src/styles.css`.

### v1.4.0 — Soporte, páginas legales y despliegue portable

- Formulario público en `/soporte` que envía el reporte al WhatsApp del administrador.
- Pie de página con **Contactar a Soporte Técnico**, **Aviso Legal**, **Política de privacidad** y **Condiciones de uso**; las páginas legales muestran un marco de **Advertencia** sobre estafas y robos.
- **Mis solicitudes** visible solo con sesión iniciada.
- Despliegue con Docker Compose + Caddy, HTTPS automático para dominio `.cu` y bundle web sin referencias a `localhost`.
- Archivos: `web/src/pages/Support.tsx`, `web/src/pages/Legal.tsx`, `web/src/components/Footer.tsx`, `DEPLOY.md`, `TUTORIAL_MUDANZA.md`.

### v1.3.0 — Reserva de alojamiento

- Botón **Reservar Alojamiento** encima de **Enviar solicitud**, solo para cuentas **Inquilino**.
- Aviso **Debes pagar la tercera parte del precio.** sobre el fondo `transferencia.jpg`, doble toque en **Realizar pago** con icono de advertencia y texto *queda bajo tu propio riesgo*.
- Confirmación con la contraseña de la cuenta; la contraseña se verifica en el servidor y nunca se almacena.
- La reserva queda registrada con monto pagado y aparece primero en el panel del arrendador; filtros **Todas / Pendientes / Aprobadas / Rechazadas** y badge de reserva.
- Archivos: `web/src/pages/PropertyDetail.tsx`, `web/src/pages/Dashboard.tsx`, `web/src/styles.css`, `web/public/transferencia.jpg`.

### v1.2.0 — Acceso social con OAuth

- Botones de **Google**, **iCloud/Apple** y **Facebook** con flujo oficial authorization-code + `state`; desactivados hasta configurar credenciales.
- Nunca se solicita la contraseña del proveedor. Las cuentas nuevas se crean como Inquilino con identidad pendiente y se les pide carnet y foto al enviar la primera solicitud.
- Archivos: `web/src/pages/AuthPage.tsx`, `web/src/pages/OAuthCallback.tsx`, `web/src/api.ts`.

### v1.1.0 — Carrusel Revolico y visitantes

- Carrusel de anuncios de Revolico para **Inquilinos**, con **Arrendador Moneda Nacional** (CUP en rojo) y **Arrendador Divisa** (azul).
- **Solicitudes** y **Mis solicitudes** ocultas para invitados, también en el pie de página.
- Avisos por WhatsApp limitados a cuatro eventos (nueva solicitud, aprobación, rechazo `Ocupado` y soporte), con preferencias de avisos en el panel del arrendador.
- Archivos: `web/src/components/RevolicoFeed.tsx`, `web/src/pages/Home.tsx`, `web/src/components/Header.tsx`, `web/src/components/Footer.tsx`.

### v1.0.0 — MVP inicial

- Sitio web con Vite + React + TypeScript, catálogo, búsqueda y filtros por provincia/texto/tipo/tipo de renta/precio/cuartos, ficha de propiedad, favoritos y formulario de solicitud.
- Registro e inicio de sesión con JWT: correo, teléfono, nick o carnet; carnet de 11 números y foto del carnet o pasaporte obligatorios.
- Roles **Arrendador** (Divisa o Nacional) e **Inquilino**; **Publicar** visible solo para arrendadores.
- Precio de alquiler en **CUP / USD / EUR**, provincias de Cuba en orden alfabético (incluye **La Isla de la Juventud**) y botones azul/rojo según el tipo de arrendador.
- La web consume siempre `/api` del mismo origen, con proxy de Vite en desarrollo.
- Archivos: `web/src/App.tsx`, `web/src/pages/Home.tsx`, `web/src/pages/AuthPage.tsx`, `web/src/pages/Dashboard.tsx`, `web/src/pages/PropertyDetail.tsx`, `web/src/components/PropertyCard.tsx`, `web/src/constants.ts`, `web/src/types.ts`, `web/src/utils.ts`, `web/src/styles.css`.

## 12. Publicar en GitHub

El repositorio `https://github.com/ChesterDCh/AlquileresQva` usa dos ramas:

- `main`: la web compilada que publica GitHub Pages (sin publicaciones de demostración).
- `codigo`: el código fuente completo (`api/`, `web/`, `mobile/` y scripts), sin secretos ni artefactos.

Antes del primer `commit`, crea un `.gitignore` en la raíz para no subir dependencias ni secretos:

```gitignore
node_modules/
dist/
.env
.env.*
!*.example
/data/
api/dbdata/
api/uploads/
*.log
```

No subas `.env`, `api/.env`, `web/.env` ni `mobile/.env`: comparte solo los archivos `.env.example`. Sí deben incluirse `api/data/revolico-feeds.json` y `web/public/transferencia.jpg`.

Comandos sugeridos para la primera publicación:

```bash
git init
git add .
git commit -m "v1.12.0: recuperación self-service con carnet y contrato"
git remote add origin https://github.com/TU_USUARIO/AlquileresQva.git
git branch -M main
git push -u origin main
git tag -a v1.12.0 -m "Versión 1.12.0 de la web"
git push origin v1.12.0
```

Para actualizaciones posteriores, crea una nueva etiqueta (`v1.12.0`, `v1.12.1`, …) y añade al final del historial de versiones una entrada con los cambios de la web.

## 13. Android: proyecto Sketchware y APK WebView

El proyecto Sketchware Pro instalado en el Redmi A3x se identifica como **AlquileresQva** (id `603`, paquete `cu.github.alquileres`). Antes de tocarlo se hizo una copia completa en `mobile/sketchware-backup/`:

- `603/` — fuentes generadas, layouts, APK y recursos del proyecto `AlquileresQva`.
- `601/` — proyecto incompleto `RentQva` (`SignInButton` sin librería de Google; no compila).
- `bak/` y `backup-mochila-data602/` — datos internos de Sketchware para restauración.
- `project-603.bin` — metadatos cifrados del proyecto.

La versión Android distribuible está en `mobile/android-webview/`. Es un proyecto nativo con el mismo `applicationId` y una capa WebView que abre `http://localhost:4000/AlquileresQva/`; la API redirige a `/` y sirve la web y la API en el mismo puerto. El puerto se reenvía al teléfono con:

```bash
adb reverse tcp:4000 tcp:4000
```

La actividad nativa aporta una **barra inferior de botones transparentes e iconografiados** con cinco destinos: **Explorar**, **Solicitudes**, **Publicar**, **Avisos** y **Entrar / Salir**. Cada botón dibuja un icono vectorial sobre su etiqueta con fondo transparente. El último botón dice `Entrar` sin sesión, abre `#/acceso`, y cambia a `Salir` cuando `AuthProvider` detecta la sesión (`rentafacil_token`); al tocarlo se cierra la sesión. **Avisos** abre `#/panel?tab=notificaciones`, la pestaña del panel que lista solicitudes recibidas o propias, avisos de recuperación y **nuevas publicaciones**. Los cuatro destinos de la barra vuelven a descargar la caché pública antes de navegar. También conserva el puente `AndroidBridge` que captura clics/campos/rutas emitidos por la versión web, la persistencia en `SharedPreferences` y el aviso nativo de publicaciones (`notifyPublication`, canal `alquileresqva_publicaciones`). Incluye el selector de archivos del sistema (`onShowFileChooser`) para que los campos de foto del carnet y del perfil funcionen desde la WebView, y el acceso a la ubicación del dispositivo (`onGeolocationPermissionsShowPrompt`) para el mapa de la portada. El icono sale de `web/Alquileres en La Habana.jpg`. Si el servidor local no responde, la WebView abre automáticamente la copia estática empaquetada en `assets/site/`.

Cada pulsación de un botón, enlace o campo actualiza en segundo plano la caché del teléfono (`web/src/lib/publicCache.ts`): vuelve a descargar el listado del índice y los dos feeds de Revolico y los guarda en `localStorage`. La portada arranca sin publicaciones de demostración (`web/src/github/setup.ts` y `api/prisma/seed.ts`); las publicaciones reales las crean los usuarios desde la APK.

Para compilar y usar el APK con JDK 17, Android SDK y Gradle 8.7:

```bash
# desde mobile/android-webview
gradle assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb reverse tcp:4000 tcp:4000
```

Si no hay Android Studio ni Gradle instalados, `mobile/android-webview/repack_apk.py` reempaqueta el APK existente: parchea la URL de la API en `classes.dex`, reemplaza iconos y `assets/site/`, alinea `resources.arsc` a 4 bytes y elimina la firma vieja para volver a firmar con `apksigner`. La APK **1.8** se reconstruyó con `apktool` desde esa base, se alineó con `align_apk.py`, se firmó con la clave de depuración y quedó en `C:\Users\Chester\AppData\Local\Temp\opencode\apkbuild\AlquileresQva-1.8.apk`. Está instalada en el **Vortex HD65 Ultra** (`HD65ULTRA00858576`) y se publica en el [release v1.8.0](https://github.com/ChesterDCh/AlquileresQva/releases/tag/v1.8.0).

Los metadatos cifrados del proyecto Sketchware original no se sobrescribieron; por eso el proyecto `603` sigue intacto y se puede restaurar desde `mobile/sketchware-backup/`.

## 14. Actualizar Revolico

`scripts/refresh-revolico.cjs` descarga los resultados reales de Revolico (`alquiler a cubanos` y `alquiler a extranjeros`), extrae `__NEXT_DATA__`, guarda `api/data/revolico-feeds.json` y regenera los dos fixtures usados por GitHub Pages. Después ejecuta `npm run build:github` en `web/`. El snapshot actual es del `2026-11-30T07:47:52.912Z` con 24 anuncios reales por tipo.
