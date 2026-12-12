# Cámara V380 → WhatsApp

Cada alarma de movimiento de la app **V380 Pro** se reenvía a WhatsApp con una
descripción de la imagen generada por un modelo de visión local.

```
App V380 (teléfono)  →  notificación Android
                              │  cable USB + ADB
                              ▼
                 scripts/camera-adb-bridge.ts  (esta PC)
                              │  HTTP local
                              ▼
                 POST /api/camera/alarm  (API)
                              │
                 Ollama + moondream (visión local)
                              │
                 CallMeBot → WhatsApp
```

La cámara está en la red **192.168.0.x**. Esta PC llega a esa red a través del
USB del teléfono (el router `192.168.0.1` responde), pero la cámara V380 solo
publica su stream por la nube/P2P: en el escaneo de la LAN no abrió los puertos
80 ni 554. Por eso el disparador y la foto salen de la notificación del
teléfono, no de un RTSP directo.

---

## 1. Requisitos

- Esta PC encendida, con la API y Ollama corriendo.
- Teléfono Android con la app V380 Pro configurada y con sesión iniciada.
- Cable USB de datos (no solo carga).
- Modelo de visión descargado:

```bat
ollama pull moondream
```

> La descarga son ~828 MB. Si falla por red, vuelve a ejecutar el comando:
> se reanuda donde se quedó.

---

## 2. Preparar el teléfono

1. **Opciones de desarrollador**: Ajustes → Acerca del teléfono → toca 7 veces
   “Número de compilación”.
2. Ajustes → Sistema → Opciones de desarrollador → activa **Depuración USB**.
3. Conecta el teléfono a la PC. En el teléfono acepta **“Permitir depuración
   USB”** (marca “recordar siempre”).
4. **Xiaomi / Redmi / POCO**: activa también **“Depuración USB (Ajustes de
   seguridad)”**. Sin eso, Android bloquea los comandos que abren la bandeja.
5. Evita que el sistema mate la app: Ajustes → Batería → sin restricciones para
   **V380**.
6. Notificaciones: Ajustes → Notificaciones → V380 → permitir notificaciones.
   En **Pantalla de bloqueo** elige *Mostrar contenido sensible*, para que la
   miniatura de la cámara aparezca aunque el teléfono esté bloqueado.
   Si el teléfono muestra `importance=NONE` al diagnosticar, actívalas también
   por ADB (Android 13+):
   ```bat
   adb shell pm grant com.macrovideo.v380 android.permission.POST_NOTIFICATIONS
   ```
   Después revisa que diga `importance=DEFAULT`:
   ```bat
   adb shell dumpsys notification --noredact | findstr /i "AppSettings: com.macrovideo.v380"
   ```
7. Comprueba que la notificación de V380 incluye una **miniatura de la imagen**
   (no solo el texto “Movimiento detectado”). Si la app no incluye foto, la
   descripción no podrá analizarla.

Verifica la conexión en la PC:

```bat
adb devices -l
```

Debe aparecer tu teléfono como `device` (no `unauthorized` ni `offline`).
Si `adb` no está en el PATH, usa la ruta completa de `ADB_PATH`, por ejemplo:

```bat
"C:\Program Files\DroidCam\Client\data\obs-plugins\droidcam-obs\adb\adb.exe" devices -l
```

Los comandos de diagnóstico de esta guía usan `adb`; si no lo tienes en el
PATH, reemplázalo por esa ruta.

---

## 3. Variables en `api/.env`

Ya están creadas. Lo importante:

```ini
CAMERA_ALARM_TOKEN=27a60fbfa2c3185fa009648242f4263e923f
CAMERA_NAME=Cámara Casa
# V380: com.macrovideo.v380 · V380 Pro: com.macrovideo.v380pro
# Vacío = detectar cualquier app cuyo paquete o texto contenga "v380".
CAMERA_ANDROID_PACKAGE=
CAMERA_ANDROID_MATCH=v380
ADB_PATH=C:\Program Files\DroidCam\Client\data\obs-plugins\droidcam-obs\adb\adb.exe
# Con más de un teléfono conectado, indica el serial correcto:
# adb devices -l
ADB_SERIAL=EH432L001319
ADB_POLL_SECONDS=3
ADB_CROP_RATIO=0.5             # recorta la mitad superior de la captura
ADB_BRIDGE_DRY_RUN=false
```

- Si tu teléfono tiene otra app o el paquete no contiene “v380”, fíjalo en
  `CAMERA_ANDROID_PACKAGE` (ver diagnóstico).
- `ADB_CROP_RATIO=0` envía la pantalla completa; `0.4` recorta más.
- `CAMERA_ALARM_COOLDOWN_SECONDS=0` significa **todas** las alarmas.

---

## 4. Arrancar

Dos ventanas, o un solo comando:

**Opción A — un clic**

```bat
api\scripts\start-camera-stack.cmd
```

Abre la API si no está corriendo y luego el puente.

**Opción B — manual**

```bat
cd api
npm run dev
```

```bat
cd api
npm run camera:bridge
```

El puente imprime el teléfono detectado y queda vigilando. Cada vez que llegue
una notificación de V380 verás:

```
🚨 Notificación de com.v380...
   Movimiento detectado — Cámara
   ✅ WhatsApp enviado en 8.3 s
   📷 Se ve una persona junto a la puerta...
```

---

## 5. Probar sin esperar una alarma

1. Abre la app V380 y deja visible una notificación de movimiento (o provoca
   una).
2. Ejecuta:

```bat
cd api
npm run camera:bridge -- --test
```

Toma una captura, la recorta y la envía a la API. Revisa WhatsApp.

Para ver la captura sin enviar nada, pon `ADB_BRIDGE_DRY_RUN=true` en `.env` y
vuelve a ejecutar. La imagen queda en:

```
%TEMP%\v380-camera-bridge\last-notification.png
```

Si la captura sale negra o de la pantalla de bloqueo, desbloquea el teléfono
una vez y repite.

---

## 6. Diagnóstico

| Problema | Comprobación |
| --- | --- |
| No aparece el teléfono | `adb devices -l`; revisa cable, depuración USB y el aviso de permiso |
| El puente no detecta V380 | `adb shell dumpsys notification --noredact \| findstr /i v380` |
| No sé el paquete de la app | `adb shell pm list packages \| findstr /i /c:v380 /c:cam` |
| La captura no trae la foto | La notificación de V380 no incluye miniatura; ábrela y revisa |
| La descripción falla | `ollama list` debe mostrar `moondream`; `GET /api/camera/status` |
| WhatsApp no llega | Prueba `POST /api/camera/alarm` sin imagen; revisa `CALLMEBOT_*` |

El estado de la API:

```
GET http://127.0.0.1:4000/api/camera/status
```

```json
{
  "ok": true,
  "whatsapp": true,
  "vision": { "enabled": true, "provider": "ollama", "model": "moondream", "ollama": true },
  "rtsp": false,
  "tokenRequired": true
}
```

---

## 7. Limitaciones y seguridad

- El teléfono debe quedar **conectado por USB** y con depuración activada.
  Si se desconecta, vuelve a enchufarlo y reinicia el puente.
- La imagen es una **captura de la bandeja de notificaciones**, recortada a la
  mitad superior. El prompt le pide al modelo describir solo la miniatura de la
  cámara e ignorar el resto de la pantalla, pero un modelo pequeño puede
  desviarse. Si te preocupa la privacidad de otras notificaciones, baja
  `ADB_CROP_RATIO` o silencia las apps que no quieras que aparezcan.
- El token de alarma protege el endpoint. No publiques el puerto 4000 en
  Internet sin HTTPS: usa Tailscale o un túnel si algún día lo necesitas.
- El modelo local no envía la imagen a ninguna nube; todo ocurre en esta PC.

---

## 8. Inicio automático (opcional)

Puedes crear una tarea en el **Programador de tareas de Windows**:

- Desencadenador: *Al iniciar sesión*.
- Acción: iniciar `E:\Proyectos\Alquileres\api\scripts\start-camera-stack.cmd`.
- Marca *Ejecutar solo cuando el usuario haya iniciado sesión*.

Conecta el teléfono antes de iniciar sesión. Si el teléfono no está presente,
el puente se cierra con un mensaje claro; vuelve a ejecutar el `.cmd` cuando lo
conectes.
