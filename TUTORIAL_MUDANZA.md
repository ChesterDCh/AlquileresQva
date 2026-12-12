# Tutorial: requisitos y pasos para una mudanza e instalación exitosa

Este tutorial explica **qué necesitas tener listo antes de mover AlquileresQva** a otra VPS o instalarlo por primera vez, y cómo hacer la mudanza sin perder datos ni dejar el sitio caído.

> Resultado esperado: `https://tudominio.cu` abre la web desde cualquier país, con HTTPS, API funcionando, base de datos y fotos conservadas.

---

## 1. Qué se va a instalar

```text
Internet ──80/443──> Caddy ──/api/*──> API Node/Prisma ──> SQLite + fotos
                         └──/──────> React (SPA)
```

- **Caddy**: servidor web, proxy inverso y certificados HTTPS automáticos.
- **API**: Express + Prisma, escucha en `4000` pero **no se expone públicamente**.
- **Web**: React compilado; llama siempre a `/api` del mismo dominio.
- **Datos**: `data/db/dev.db` y `data/uploads/`.

Archivos clave del proyecto:

| Archivo | Para qué sirve |
| --- | --- |
| `docker-compose.yml` | Orquesta API + web y define los volúmenes |
| `.env.example` | Plantilla con `DOMAIN`, `PUBLIC_BASE_URL`, `JWT_SECRET` |
| `api/.env.example` | Plantilla con CallMeBot y credenciales OAuth |
| `api/Dockerfile` | Construye la API |
| `web/Dockerfile` | Construye la web y Caddy |
| `web/deploy/Caddyfile` | Configuración HTTPS |
| `web/deploy/Caddyfile.http` | Configuración temporal sin certificado |
| `scripts/backup.sh` | Copia de seguridad |
| `api/data/revolico-feeds.json` | Copia local de anuncios de Revolico |

---

## 2. Requisitos previos (checklist)

Marca cada punto antes de empezar.

### 2.1 Accesos y cuentas

- [ ] Acceso **SSH** a la nueva VPS (usuario con `sudo` o `root`).
- [ ] Acceso al **registrador del dominio** para editar registros DNS.
- [ ] Acceso a la **VPS actual** (si es una mudanza y no una instalación nueva).
- [ ] Acceso a las consolas de **Google / Facebook / Apple** si usas acceso social.
- [ ] Copia de la API key de **CallMeBot** para conservar los avisos de WhatsApp.
- [ ] El `JWT_SECRET` usado actualmente (o aceptar que todos tendrán que volver a entrar).

### 2.2 Dominio y DNS

- [ ] Dominio propio, por ejemplo `alquileresqva.cu`.
- [ ] Posibilidad de crear registros **A** (y **AAAA** si la VPS tiene IPv6).
- [ ] El dominio debe resolver **públicamente**, no solo dentro de una red local o de Cuba.
- [ ] Si es `.cu`, confirmar con el registrador que permite **delegación DNS pública**.
- [ ] TTL del dominio bajado a `300` segundos **24–48 h antes** de la mudanza.
- [ ] Anotada la IP actual del dominio, por si hay que hacer rollback.

Verificación:

```bash
dig +short tudominio.cu @8.8.8.8
```

Debe devolver la IP pública de la VPS. Si sale vacío, Caddy no podrá emitir certificado.

### 2.3 Servidor

- [ ] Ubuntu 22.04/24.04 u otra distribución Linux compatible.
- [ ] Mínimo **2 GB de RAM** y **20 GB de disco**.
- [ ] Docker Engine + plugin `docker compose`.
- [ ] Puertos `80` y `443` abiertos en el firewall y en el panel del proveedor.
- [ ] Puerto `22` abierto solo para tu IP, si es posible.
- [ ] Hora sincronizada con NTP (`timedatectl status` → `System clock synchronized: yes`).

> La hora correcta es importante: JWT y OAuth validan fechas de expiración.

### 2.4 Archivos que SÍ se copian

- [ ] `api/`, `web/`, `docker-compose.yml`, `.env.example`, `README.md`, `DEPLOY.md`
- [ ] `TUTORIAL_MUDANZA.md`, `scripts/`, `.gitignore`
- [ ] `api/.env.example` y `web/.env.example`
- [ ] `api/data/revolico-feeds.json`
- [ ] `data/db/dev.db` y `data/uploads/` si vienes de una instalación existente

### 2.5 Archivos que NO se copian al servidor nuevo

- [ ] `node_modules/` (se reinstalan con `npm ci`)
- [ ] `dist/` (se regeneran)
- [ ] `.env` real con secretos (se recrea en la VPS)
- [ ] `api/.env` real (se recrea desde `api/.env.example`)
- [ ] `backups/` (se guarda aparte, no dentro del despliegue)

### 2.6 Información que debes conservar

| Dato | Dónde estaba | Por qué es importante |
| --- | --- | --- |
| `JWT_SECRET` | `.env` / `api/.env` | Si cambia, todas las sesiones quedan inválidas |
| Base de datos | `data/db/dev.db` | Usuarios, propiedades y solicitudes |
| Fotos | `data/uploads/` | Carnets y pasaportes |
| Credenciales OAuth | `api/.env` | Google, Apple y Facebook |
| CallMeBot API key | `api/.env` | Avisos por WhatsApp |
| Usuarios demo | semilla | Solo si usaste `SEED_DEMO=true` |
| Usuario gestor | `user-gestor` en la base | Acceso a `/admin`; conserva su contraseña o regrésala con `npm run seed:gestor` |
| Usuario administrador | `user-admin` en la base | Acceso a `/admin` y a Recuperaciones; regrésalo con `npm run seed:admin` |
| Copias de seguridad | `backup_YYYY-MM-DD_HH-mm-ss.zip` | Respaldo XML/JSON de cuentas e informes; solo `ADMIN` puede restaurarlo desde `/admin` |
| Solicitudes de recuperación | tabla `RecoveryRequest` | Carnets enviados desde `/recuperar` |
| Facturas, contratos y órdenes | tablas `Invoice`, `Contract`, `WorkOrder`, `AutomationTask` | CRM financiero y de mantenimiento |

---

## 3. Preparación en el servidor actual

Si es una instalación nueva, salta al paso 4.

```bash
# 1. Comprobar que el sitio actual funciona
curl https://tudominio.cu/api/health

# 2. Hacer backup completo
cd ~/alquileresqva
chmod +x scripts/backup.sh
./scripts/backup.sh

# 3. Verificar que el backup contiene lo esperado
tar -tzf backups/alquileresqva-XXXX.tar.gz | head -20
```

Baja el TTL del dominio a `300` segundos y espera a que el cambio se propague antes de seguir.

---

## 4. Tutorial paso a paso

### Paso 1 — Preparar la nueva VPS

```bash
sudo apt update && sudo apt upgrade -y

curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker "$USER"
newgrp docker

sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
```

Cierra sesión SSH y vuelve a entrar para aplicar el grupo `docker`.

Comprueba:

```bash
docker --version
docker compose version
```

### Paso 2 — Transferir el proyecto

Desde tu equipo, con `rsync`:

```bash
rsync -av \
  --exclude 'node_modules' \
  --exclude 'dist' \
  --exclude '.env' \
  --exclude 'data/db' \
  --exclude 'data/uploads' \
  --exclude 'backups' \
  ./ usuario@NUEVA_IP:~/alquileresqva/
```

Si estás en PowerShell y no tienes `rsync`:

```powershell
tar -a -c -f alquileresqva.tar.gz `
  --exclude=node_modules `
  --exclude=dist `
  --exclude=api/.env `
  --exclude=.env `
  --exclude=data/db `
  --exclude=data/uploads `
  --exclude=backups `
  api web docker-compose.yml scripts .env.example TUTORIAL_MUDANZA.md DEPLOY.md README.md .gitignore

scp alquileresqva.tar.gz usuario@NUEVA_IP:/tmp/
```

En la nueva VPS:

```bash
mkdir -p ~/alquileresqva
tar -xzf /tmp/alquileresqva.tar.gz -C ~/alquileresqva
cd ~/alquileresqva
```

### Paso 3 — Restaurar datos

Si vienes de otra instalación:

```bash
mkdir -p data/db data/uploads

# Copia el dev.db desde tu backup o servidor anterior
cp /ruta/al/backup/dev.db data/db/dev.db

# Copia las fotos
cp -r /ruta/al/backup/uploads/. data/uploads/
```

Verifica que no hayas perdido el snapshot de Revolico:

```bash
ls -l api/data/revolico-feeds.json
```

### Paso 4 — Crear y revisar los archivos de entorno

```bash
cp .env.example .env
cp api/.env.example api/.env
```

Genera un secreto nuevo **solo si no conserve el anterior**:

```bash
openssl rand -base64 48
```

Edita `.env`:

```dotenv
DOMAIN=tudominio.cu
PUBLIC_BASE_URL=https://tudominio.cu
JWT_SECRET=EL_MISMO_SECRETO_DE_SIEMPRE
SEED_DEMO=false
HTTP_ONLY=false
```

Edita `api/.env` y comprueba:

```dotenv
CALLMEBOT_ENABLED=true
STATUS_REPORTS_ENABLED=false
GOOGLE_CLIENT_ID=...
FACEBOOK_APP_ID=...
APPLE_CLIENT_ID=...
GESTOR_PASSWORD=CAMBIA_ESTA_CLAVE
GESTOR_EMAIL=yestermandc@gmail.com
GESTOR_PHONE=63179490
ADMIN_PASSWORD=CAMBIA_ESTA_CLAVE_ADMIN
ADMIN_EMAIL=admin@alquileresqva.com
ADMIN_PHONE=63179491
SMTP_HOST=smtp.tuproveedor.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=correo@tudominio.com
SMTP_PASS=clave_de_aplicacion
SMTP_FROM=AlquileresQva <correo@tudominio.com>
RECOVERY_DELAY_MINUTES=30
RECOVERY_CHALLENGE_MINUTES=15
RECOVERY_MAX_ATTEMPTS=5
```

Reglas importantes:

- `PUBLIC_BASE_URL` **sin barra final**.
- `DOMAIN` es el nombre que usará Caddy.
- `SEED_DEMO=true` **solo en la primera instalación**. Si restauraste una base de datos, déjalo en `false`.
- El entrypoint crea el usuario gestor y el administrador la primera vez. Si restauraste una base con otras credenciales, conserva sus contraseñas; para resetearlas ejecuta `docker compose exec api npm run seed:gestor` y `docker compose exec api npm run seed:admin`.
- Sin `SMTP_HOST`, `SMTP_USER` y `SMTP_PASS`, la recuperación no enviará la contraseña `Qva-...` por correo, pero el usuario podrá crear la definitiva desde el aviso «ya puedes crear una nueva contraseña» de su perfil o con el token de `/acceso?mode=reset`. CallMeBot debe estar activo para recibir la combinación carnet + contrato; `CALLMEBOT_DEV_LOG=true` es solo para pruebas locales.
- `web/.env` debe contener `VITE_API_URL=/api` o no existir.

### Paso 5 — Configurar DNS

En el registrador:

| Tipo | Nombre | Valor |
| --- | --- | --- |
| A | `@` | IP de la nueva VPS |
| A | `www` | IP de la nueva VPS |
| AAAA | `@` | Solo si hay IPv6 |

Espera propagación:

```bash
dig +short tudominio.cu @8.8.8.8
```

Si aún no apunta a la nueva IP, puedes hacer la primera prueba con HTTP:

```dotenv
HTTP_ONLY=true
PUBLIC_BASE_URL=http://tudominio.cu
```

### Paso 6 — Arrancar

```bash
mkdir -p data/db data/uploads
docker compose up -d --build
docker compose ps
```

Estado esperado:

- `api` → `healthy`
- `web` → `Up`, con puertos `80` y `443`

Ver logs:

```bash
docker compose logs -f api
docker compose logs -f web
```

### Paso 7 — Verificación funcional

Abre **Firefox** y comprueba:

| Prueba | Resultado esperado |
| --- | --- |
| `https://tudominio.cu/` | Portada carga con candado HTTPS |
| `https://tudominio.cu/api/health` | `{"ok":true,"service":"rentafacil-api"}` |
| Usuario invitado | No ve “Solicitudes” |
| Iniciar sesión | Funciona por correo, teléfono, nick o carnet |
| Registro | Carnet de 11 números y foto obligatoria |
| Publicar | Solo visible para Arrendador |
| Inquilino en inicio | Ve el carrusel de Revolico |
| Filtro Moneda Nacional | Precio en **CUP rojo** |
| Filtro Divisa | Precio en **azul** |
| Foto del carnet | Se ve desde el dominio (`/uploads/...`) |
| OAuth | Botones configurados redirigen al proveedor |

Desde terminal:

```bash
curl https://tudominio.cu/api/health
curl "https://tudominio.cu/api/feeds/revolico?landlordType=DIVISA"
```

### Paso 8 — Activar HTTPS definitivo

Cuando el DNS ya apunte a la nueva VPS:

```dotenv
# .env
HTTP_ONLY=false
PUBLIC_BASE_URL=https://tudominio.cu
```

```bash
docker compose up -d
```

Caddy emitirá el certificado automáticamente.

### Paso 9 — Actualizar OAuth

En cada proveedor configura:

```text
https://tudominio.cu/api/auth/oauth/google/callback
https://tudominio.cu/api/auth/oauth/facebook/callback
https://tudominio.cu/api/auth/oauth/apple/callback
```

Y añade `https://tudominio.cu` como origen autorizado.

### Paso 10 — Cerrar la mudanza

- [ ] Sube el TTL del dominio a su valor normal (`3600` o más).
- [ ] Monitorea logs durante unas horas.
- [ ] Confirma que los usuarios pueden entrar.
- [ ] Programa backups automáticos.

```bash
crontab -e
```

```cron
0 3 * * * cd /home/usuario/alquileresqva && ./scripts/backup.sh >> backups/backup.log 2>&1
```

---

## 5. Checklist final

- [ ] DNS resuelve a la nueva IP desde otra red.
- [ ] `docker compose ps` muestra `api` healthy.
- [ ] `/api/health` responde `ok: true`.
- [ ] HTTPS con certificado válido.
- [ ] Base de datos migrada (`data/db/dev.db`).
- [ ] Fotos migradas (`data/uploads/`).
- [ ] `JWT_SECRET` conservado o sesiones reiniciadas de forma consciente.
- [ ] `SEED_DEMO=false` si ya existía base de datos.
- [ ] OAuth actualizado al dominio nuevo.
- [ ] `CALLMEBOT_ENABLED=true` y `STATUS_REPORTS_ENABLED=false` (nueva solicitud, aprobación, rechazo `Ocupado`, soporte y combinación de recuperación).
- [ ] Login `gestor` funciona y `/admin` muestra los 12 módulos del CRM.
- [ ] `/recuperar` crea una solicitud visible en **Panel de control → Recuperaciones**.
- [ ] Tras 30 minutos, `/api/recovery/challenge` envía la combinación por WhatsApp. Al validarla o pulsar **Reabrir** en **Recuperaciones**, aparece el aviso «ya puedes crear una nueva contraseña» junto al nombre; desde ahí, o desde `/acceso?mode=reset`, se guarda la contraseña nueva y se desbloquea la cuenta.
- [ ] Backup automático configurado.
- [ ] Rollback posible: IP anterior y backup disponibles.

---

## 6. Rollback

Si algo falla y necesitas volver al servidor anterior:

```bash
# 1. Cambiar DNS a la IP anterior
# 2. Esperar propagación
dig +short tudominio.cu @8.8.8.8

# 3. En el servidor anterior, restaurar si fue necesario
cd ~/alquileresqva
tar -xzf backups/alquileresqva-XXXX.tar.gz -C .
docker compose up -d --build
```

No ejecutes `docker compose down -v`: eso borra la base de datos y los certificados.

---

## 7. Problemas comunes

| Síntoma | Causa probable | Solución |
| --- | --- | --- |
| el navegador no abre el dominio | DNS no propaga o A record incorrecto | `dig +short tudominio.cu @8.8.8.8` |
| Caddy no emite certificado | dominio no público, 80/443 cerrados o Cloudflare proxy | abrir puertos y usar DNS directo; probar con `HTTP_ONLY=true` |
| `/api/...` da `404` | se quitó el prefijo `/api` en el proxy | Caddy debe usar `handle /api/*`, no `handle_path` |
| `502 Bad Gateway` en `/api` | API no está healthy | `docker compose logs api` y `docker compose ps` |
| Las fotos no cargan | falta `/uploads` en Caddy o `PUBLIC_API_URL` incorrecto | revisar `PUBLIC_BASE_URL` y `web/deploy/Caddyfile` |
| OAuth dice `redirect_uri_mismatch` | URI distinta en el proveedor | copiar exactamente `https://tudominio.cu/api/auth/oauth/.../callback` |
| Todos quedaron deslogueados | cambió `JWT_SECRET` | conservar el secreto anterior o aceptar nuevo login |
| Salen usuarios demo inesperados | `SEED_DEMO=true` con BD nueva | poner `false` y borrar `data/db/.seeded` solo si corresponde |
| “Ya existe una cuenta con ese carnet” | se duplicó la base de datos | restaurar el `dev.db` correcto y no volver a sembrar |
| Revolico no muestra anuncios | fallback no copiado | verificar `api/data/revolico-feeds.json` |

---

## 8. Comandos de referencia rápida

```bash
cd ~/alquileresqva

docker compose up -d --build      # desplegar/actualizar
docker compose ps                 # estado
docker compose logs -f api        # logs API
docker compose logs -f web        # logs Caddy
docker compose restart api        # reiniciar API
docker compose down               # bajar sin borrar datos

./scripts/backup.sh               # backup
curl https://tudominio.cu/api/health
dig +short tudominio.cu @8.8.8.8
```

Para la guía de arquitectura y detalles de despliegue, consulta **`DEPLOY.md`**.
