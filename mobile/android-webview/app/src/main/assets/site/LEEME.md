# AlquileresQva · versión GitHub Pages

Esta carpeta es una compilación **estática y autosuficiente**. No necesita la API, SQLite, CallMeBot, SMTP, OAuth ni fuentes externas. Sube **todo su contenido** a la raíz del repositorio `AlquileresQva` de GitHub Pages; el `index.html` quedará disponible en:

https://chesterdch.github.io/AlquileresQva/

En GitHub: **Settings → Pages → Deploy from a branch → `main` / `/root`**. El archivo `.nojekyll` ya está incluido.

## Cómo revisar cada sección

La navegación usa hashes, así que GitHub Pages siempre sirve el mismo `index.html`:

- Inicio: `#/`
- Detalle de propiedad: `#/propiedad/prop-8`
- Acceso: `#/acceso`
- Panel de usuario: `#/panel`
- Panel CRM: `#/admin`
- Recuperación: `#/recuperar`
- Soporte: `#/soporte`
- Aviso legal: `#/aviso-legal`
- Privacidad: `#/privacidad`
- Condiciones: `#/condiciones`

Ejemplo completo: `https://chesterdch.github.io/AlquileresQva/#/admin`

## Accesos de demostración

Botones rápidos en `#/acceso`, o usa:

- Arrendador: `arrendador@demo.com`
- Arrendador nacional: `ana@demo.com`
- Inquilino: `inquilino@demo.com`
- Gestor: `gestor` / `Corredor27*`
- Administrador: `admin` / `Admin27*`

En esta versión estática cualquier contraseña no vacía inicia sesión; es solo para revisar la interfaz.

## Alcance de la simulación

- Los datos son una instantánea real del proyecto, embebida en el bundle.
- Filtros, favoritos, publicaciones, solicitudes, reservas, incidencias, recuperación y CRM funcionan en memoria.
- Los favoritos se guardan en `localStorage`.
- Las imágenes son SVG generados localmente; no dependen de Unsplash ni de Revolico.
- Las fuentes son del sistema; no se descargan de Google.
- WhatsApp, correo, OAuth, copias de seguridad y restauración real están desactivados y muestran respuestas simuladas.
- Recompilar con `npm run build:github` desde `web/` actualiza esta carpeta y recrea automáticamente `.nojekyll`, `404.html` y este archivo.
