# Despliegue de AlquileresQva en una VPS con dominio propio (.cu)

Esta guía deja el sitio **visible en Internet**, con **HTTPS**, usando un dominio propio y permite **trasladarlo a cualquier otro servidor** sin reconstruir la lógica de la aplicación.

> Si quieres un tutorial centrado en **requisitos, checklist y rollback**, consulta **`TUTORIAL_MUDANZA.md`**.

---

## Arquitectura resultante

```text
Internet
   │  80 / 443
   ▼
Caddy (contenedor "web")
   ├─ /                 → React (SPA, archivos estáticos)
   ├─ /api/*            → API Node (conserva el prefijo /api)
   ├─ /uploads/*        → fotos del carnet/pasaporte
   └─ /health           → estado de la API
   ▼
API Node + Express + Prisma (contenedor "api", puerto 4000 interno)
   ▼
SQLite persistente en ./data/db + fotos en ./data/uploads
```

La web compilada usa `/api` del **mismo dominio**, así que no hay CORS, no hay `localhost` quemado y no necesitas exponer el puerto 4000 al público.

---

## Requisitos

- VPS Linux (Ubuntu 22.04/24.04 recomendado), 2 GB de RAM y 20 GB de disco.
- Docker Engine + plugin `docker compose`.
- Dominio `.cu` (o cualquier dominio) con **DNS público** apuntando a la IP de la VPS.
- Puertos 80 y 443 abiertos en el firewall y en el proveedor de la VPS.

> **Importante sobre `.cu`:** la extensión no impide la visibilidad internacional. Lo que importa es que la zona DNS sea pública y que `tudominio.cu` resuelva desde fuera de Cuba. Si tu registrador solo publica el dominio dentro de Cuba, pide delegación DNS pública o usa un dominio/alias internacional apuntando a la misma VPS. Caddy necesita que el nombre resuelva públicamente para emitir el certificado.

---

## 1. Instalar Docker en la VPS

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker "$USER"
newgrp docker

sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
```

Cierra y vuelve a abrir la sesión SSH para que el grupo `docker` tenga efecto.

---

## 2. Subir el proyecto a la VPS

### Opción A: `rsync` (recomendado)

Desde WSL/Git Bash o Linux, en la raíz del proyecto:

```bash
rsync -av \
  --exclude 'node_modules' \
  --exclude 'dist' \
  --exclude '.env' \
  --exclude 'data/db' \
  --exclude 'data/uploads' \
  --exclude 'backups' \
  ./ usuario@IP_DE_LA_VPS:~/alquileresqva/
```

### Opción B: tar + scp desde PowerShell

```powershell
# En E:\Proyectos\Borrador
tar -a -c -f alquileresqva.tar.gz `
  --exclude=node_modules `
  --exclude=dist `
  --exclude=api/.env `
  --exclude=.env `
  --exclude=data/db `
  --exclude=data/uploads `
  --exclude=backups `
  api web docker-compose.yml scripts .env.example DEPLOY.md README.md .gitignore

scp alquileresqva.tar.gz usuario@IP_DE_LA_VPS:/tmp/
```

En la VPS:

```bash
mkdir -p ~/alquileresqva
tar -xzf /tmp/alquileresqva.tar.gz -C ~/alquileresqva
cd ~/alquileresqva
```

> El archivo `api/data/revolico-feeds.json` **debe copiarse**: es la copia local de anuncios que se usa cuando Revolico bloquea las peticiones del servidor.

> No subas tu `.env` real con secretos a un repositorio público. El `.gitignore` ya lo excluye.

### Opción C: repositorio Git privado

```bash
git init
git add .
git commit -m "Deploy AlquileresQva"
git remote add origin URL_DE_TU_REPO_PRIVADO
git push -u origin main
```

En la VPS: `git clone URL_DE_TU_REPO_PRIVADO ~/alquileresqva`.

> Los archivos `api/.dockerignore` y `web/.dockerignore` evitan que `node_modules`, `dist` y el `.env` real queden horneados en las imágenes. La web usa `/api` por defecto; si tienes `web/.env`, debe contener `VITE_API_URL=/api` (o no existir).

---

## 3. Configurar variables

```bash
cd ~/alquileresqva
cp .env.example .env
cp api/.env.example api/.env
```

Edita `.env`:

```bash
nano .env
```

```dotenv
DOMAIN=alquileresqva.cu
PUBLIC_BASE_URL=https://alquileresqva.cu
JWT_SECRET=PEGA_AQUI_UN_SECRETO_LARGO_Y_ALEATORIO
SEED_DEMO=false
HTTP_ONLY=false
```

Genera el secreto con:

```bash
openssl rand -base64 48
```

Edita `api/.env` si vas a usar OAuth o WhatsApp:

```bash
nano api/.env
```

- `CALLMEBOT_ENABLED=true` deja activos los avisos de nueva solicitud, aprobación, rechazo (`Ocupado`), reportes de soporte y la combinación de recuperación. El reporte periódico sigue apagado con `STATUS_REPORTS_ENABLED=false`. `CALLMEBOT_DEV_LOG=true` solo debe usarse en desarrollo: imprime los mensajes en la consola sin llamar a CallMeBot.
- Las credenciales de Google/iCloud/Facebook se ponen ahí.
- Los valores `CLIENT_URL`, `PUBLIC_API_URL`, `OAUTH_API_BASE` y `ALLOWED_ORIGIN` se sobrescriben automáticamente con `PUBLIC_BASE_URL` del `.env` raíz.
- Para el panel de control, cambia las credenciales del gestor y del administrador **antes del primer arranque** añadiendo a `api/.env`:

```dotenv
GESTOR_PASSWORD=CAMBIA_ESTA_CLAVE
GESTOR_EMAIL=yestermandc@gmail.com
GESTOR_PHONE=63179490
ADMIN_PASSWORD=CAMBIA_ESTA_CLAVE_ADMIN
ADMIN_EMAIL=admin@alquileresqva.com
ADMIN_PHONE=63179491
```

Si no las defines, se usan los valores de desarrollo: `gestor` / `Corredor27*`, teléfono `63179490` y correo `yestermandc@gmail.com`; y `admin` / `Admin27*`, teléfono `63179491` y correo `admin@alquileresqva.com`. El entrypoint crea cada usuario solo la primera vez (marcadores `data/db/.gestor` y `data/db/.admin`). Para cambiarlos después:

```bash
docker compose exec api npm run seed:gestor
docker compose exec api npm run seed:admin
```

Los roles `GESTOR` y `ADMIN` pueden consultar `/api/admin/*` y la web `/admin`. **Recuperaciones**, la edición/eliminación de perfiles y la restauración de copias son exclusivas del rol **ADMIN**; la descarga está disponible para ambos. Las copias se descargan como `backup_YYYY-MM-DD_HH-mm-ss.zip`. La recuperación de cuenta es pública en `/recuperar` y las solicitudes aparecen en **Panel de control → Recuperaciones**.

- La recuperación es self-service o la aprueba el administrador: 30 minutos después de la solicitud (`RECOVERY_DELAY_MINUTES`), el usuario ingresa los últimos 5 números del carnet y recibe por WhatsApp (usuario y administrador) la combinación con los últimos 6 caracteres del código de contrato. Al validarla, o al pulsar **Reabrir** en **Panel de control → Recuperaciones**, la solicitud pasa a `REVISADA`, se envía la contraseña `Qva-...` por correo y aparece el aviso «ya puedes crear una nueva contraseña» junto al nombre del usuario. Desde ese aviso se introducen los códigos y la contraseña nueva; **Guardar nueva contraseña** desbloquea la cuenta. También queda disponible `/acceso?mode=reset` con un token de un solo uso. Hasta guardar la contraseña, la cuenta no puede publicar ni reservar alojamientos.

```dotenv
RECOVERY_DELAY_MINUTES=30
RECOVERY_CHALLENGE_MINUTES=15
RECOVERY_MAX_ATTEMPTS=5
```

- Para que se envíe la contraseña generada, configura SMTP en `api/.env`:

```dotenv
SMTP_HOST=smtp.tuproveedor.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=correo@tudominio.com
SMTP_PASS=clave_de_aplicacion
SMTP_FROM=AlquileresQva <correo@tudominio.com>
```

Si falta `SMTP_HOST`, `SMTP_USER` o `SMTP_PASS`, la API no envía correo: la cuenta queda con la contraseña temporal y el usuario debe usar el aviso de su perfil o el token de `/acceso?mode=reset` para elegir la definitiva. Para forzar el envío, completa SMTP antes de validar la combinación o de aprobar desde **Reabrir**.

Si quieres probar con los usuarios demo, pon `SEED_DEMO=true` **solo en el primer arranque**. Después vuelve a `false`. Si vas a migrar una base de datos existente, déjalo en `false`.

---

## 4. DNS y primera prueba HTTP

En tu registrador DNS crea:

| Tipo | Nombre | Valor |
| --- | --- | --- |
| A | `@` | IP pública de la VPS |
| A | `www` | IP pública de la VPS (si lo usarás) |
| AAAA | `@` | solo si la VPS tiene IPv6 |

Verifica desde otra red:

```bash
dig +short alquileresqva.cu @8.8.8.8
```

Si aún no propaga o quieres probar antes, usa HTTP temporalmente:

```dotenv
# .env
HTTP_ONLY=true
PUBLIC_BASE_URL=http://alquileresqva.cu
```

Arranca:

```bash
mkdir -p data/db data/uploads
docker compose up -d --build
docker compose ps
docker compose logs -f api web
```

Comprueba:

```bash
curl http://alquileresqva.cu/api/health
# {"ok":true,"service":"rentafacil-api",...}

curl -I http://alquileresqva.cu/
```

Cuando el DNS ya resuelva y quieras HTTPS:

```dotenv
# .env
HTTP_ONLY=false
PUBLIC_BASE_URL=https://alquileresqva.cu
```

```bash
docker compose up -d
curl https://alquileresqva.cu/api/health
```

Caddy solicita y renueva el certificado automáticamente. Los certificados se guardan en el volumen `caddy_data`, así que sobreviven a reinicios y actualizaciones.

> Evita cambiar `HTTP_ONLY` muchas veces seguidas: Let's Encrypt tiene límites de emisión de certificados.

---

## 5. OAuth con el dominio real

En las consolas de los proveedores cambia las URIs de retorno a:

| Proveedor | Redirect URI |
| --- | --- |
| Google | `https://alquileresqva.cu/api/auth/oauth/google/callback` |
| Facebook | `https://alquileresqva.cu/api/auth/oauth/facebook/callback` |
| Apple | `https://alquileresqva.cu/api/auth/oauth/apple/callback` |

También añade `https://alquileresqva.cu` como origen autorizado. Como `OAUTH_API_BASE=https://alquileresqva.cu`, el backend genera exactamente esas URIs. Si un proveedor no está configurado, su botón aparece desactivado y no pasa nada.

---

## 6. Verificación funcional

```bash
curl https://alquileresqva.cu/api/health
curl "https://alquileresqva.cu/api/feeds/revolico?landlordType=DIVISA" | head
```

En el navegador comprueba:

1. La portada carga con HTTPS.
2. **Solicitudes** no aparece para invitados y aparece al entrar.
3. Registro con carnet de 11 números y foto del documento.
4. Publicar solo para Arrendador.
5. Como Inquilino, el carrusel de Revolico cambia con el filtro de arrendador.
6. Si usaste `SEED_DEMO=true`: `inquilino@demo.com` / `demo1234`.
7. Entra con `gestor` / tu `GESTOR_PASSWORD` y abre `/admin`: deben aparecer los 12 módulos del CRM.
8. Desde `/recuperar`, envía una solicitud con carnet de 11 números y confirma que aparece en **Panel de control → Recuperaciones**.

---

## 7. Backups

```bash
chmod +x scripts/backup.sh
./scripts/backup.sh
```

Crea `backups/alquileresqva-YYYYMMDD-HHMMSS.tar.gz` con:

- `data/db/` (base de datos SQLite)
- `data/uploads/` (fotos de carnet/pasaporte)
- `api/.env` y `.env` (secretos: guarda el backup en un lugar seguro)

Automatizar todos los días a las 3 AM:

```bash
crontab -e
```

```cron
0 3 * * * cd /home/usuario/alquileresqva && ./scripts/backup.sh >> backups/backup.log 2>&1
```

Copia además los backups a otro servidor o almacenamiento externo; un backup en la misma VPS no protege contra pérdida del servidor.

---

## 8. Actualizar el sitio

Con Git:

```bash
cd ~/alquileresqva
git pull
docker compose up -d --build
```

Sin Git: vuelve a subir los archivos (sin `node_modules`, `dist`, `.env`, `data/`) y ejecuta `docker compose up -d --build`.

Los volúmenes `data/db`, `data/uploads`, `caddy_data` y `caddy_config` no se borran con `--build`.

---

## 9. Trasladar todo a otra VPS

1. En la VPS actual: `./scripts/backup.sh`.
2. Copia a la nueva VPS el proyecto + el backup:

```bash
scp -r ~/alquileresqva usuario@NUEVA_IP:~/alquileresqva
```

o sube el código y restaura el backup dentro de `~/alquileresqva`:

```bash
tar -xzf backups/alquileresqva-XXXX.tar.gz -C ~/alquileresqva
```

3. En la nueva VPS revisa `.env` y `api/.env`. **Mantén el mismo `JWT_SECRET`** para no desloguear a todos los usuarios. Mantén también el mismo `DOMAIN` para no cambiar las URIs de OAuth.
4. Instala Docker, abre 80/443 y arranca:

```bash
cd ~/alquileresqva
docker compose up -d --build
```

5. Cambia el registro A del dominio a la nueva IP y espera la propagación (`dig +short ... @8.8.8.8`).
6. Verifica `https://tudominio.cu/api/health`. Caddy reutilizará los certificados si copiaste el volumen `caddy_data`; si no, los emitirá de nuevo cuando el DNS apunte a la nueva IP.

Si el dominio cambia, actualiza `DOMAIN`, `PUBLIC_BASE_URL`, las URIs de OAuth y vuelve a desplegar. La web sigue usando `/api`, así que no hace falta cambiar `VITE_API_URL`.

---

## 10. Migrar de SQLite a PostgreSQL más adelante

SQLite es suficiente para un MVP en una sola VPS. Si esperas mucho tráfico concurrente:

1. Cambia `provider = "sqlite"` por `provider = "postgresql"` en `api/prisma/schema.prisma`.
2. Añade un servicio `db` con PostgreSQL a `docker-compose.yml` y un volumen persistente.
3. Configura `DATABASE_URL=postgresql://usuario:password@db:5432/alquileresqva`.
4. Exporta e importa los datos (por ejemplo con `prisma db push` y un script de migración).

Mientras tanto, la copia de `data/db/dev.db` es tu base de datos completa.

---

## Comandos útiles

```bash
docker compose ps                       # estado
docker compose logs -f api              # logs de la API
docker compose logs -f web              # logs de Caddy
docker compose restart api              # reiniciar API
docker compose down                     # bajar sin borrar volúmenes
docker compose down -v                  # ¡borra también la BD y los certificados!
docker compose exec api npx prisma db push
```
