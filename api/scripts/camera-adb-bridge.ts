/**
 * Puente teléfono → API para las alarmas de la cámara V380.
 *
 * El teléfono debe estar conectado por USB con depuración USB activada.
 * El script vigila las notificaciones con `adb shell dumpsys notification`,
 * y cuando aparece una de la app V380 toma una captura de la pantalla
 * (bandeja de notificaciones desplegada), la recorta y la envía a
 * POST /api/camera/alarm. La API la describe con visión local y manda el WhatsApp.
 *
 * Uso:
 *   npm run camera:bridge            # vigila en bucle
 *   npm run camera:bridge -- --test  # una captura y envío inmediato (prueba)
 *
 * Variables en api/.env:
 *   CAMERA_ALARM_TOKEN, CAMERA_NAME
 *   CAMERA_ANDROID_PACKAGE (opcional, fija el paquete de la app)
 *   CAMERA_ANDROID_MATCH   (regex, por defecto "v380")
 *   ADB_PATH, ADB_SERIAL
 *   CAMERA_API_URL         (por defecto http://127.0.0.1:4000)
 *   ADB_POLL_SECONDS       (por defecto 3)
 *   ADB_CAPTURE_DELAY_MS   (por defecto 900)
 *   ADB_CROP_RATIO         (0.5 = mitad superior; 0 desactiva)
 *   ADB_BRIDGE_DRY_RUN     (true = no envía, solo guarda la captura)
 */
import 'dotenv/config';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';

const POLL_MS = Math.max(1, Number(process.env.ADB_POLL_SECONDS) || 3) * 1000;
const CAPTURE_DELAY_MS = Math.max(0, Number(process.env.ADB_CAPTURE_DELAY_MS) || 900);
const CROP_RATIO = Math.min(1, Math.max(0, Number(process.env.ADB_CROP_RATIO ?? 0.5)));
const MAX_EVENT_AGE_MS = Math.max(1, Number(process.env.ADB_MAX_EVENT_AGE_MINUTES) || 10) * 60_000;
const API_BASE = (process.env.CAMERA_API_URL || 'http://127.0.0.1:4000').replace(/\/+$/, '');
const TOKEN = process.env.CAMERA_ALARM_TOKEN || '';
const CAMERA_NAME = process.env.CAMERA_NAME || 'Cámara';
const PACKAGE = (process.env.CAMERA_ANDROID_PACKAGE || '').trim().toLowerCase();
const MATCH = new RegExp(process.env.CAMERA_ANDROID_MATCH || 'v380', 'i');
const DRY_RUN = process.env.ADB_BRIDGE_DRY_RUN === 'true';
const TEST_MODE = process.argv.includes('--test');
const WORK_DIR = path.join(os.tmpdir(), 'v380-camera-bridge');
const LAST_SCREEN = path.join(WORK_DIR, 'last-screen.png');
const LAST_CROP = path.join(WORK_DIR, 'last-notification.png');

interface Notification {
  pkg: string;
  key: string;
  postTime: number;
  title: string;
  text: string;
  block: string;
}

let adbBin = '';
let serial = '';
let ffmpegBin = '';
const seen = new Map<string, number>();
const retryAfter = new Map<string, number>();
let initialized = false;
let lastHint = 0;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function tryRun(bin: string, args: string[], timeout = 20_000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { timeout, maxBuffer: 64 * 1024 * 1024, windowsHide: true }, (error, stdout) => {
      if (error) reject(error);
      else resolve(stdout);
    });
  });
}

async function resolveAdb(): Promise<string> {
  const candidates = [
    process.env.ADB_PATH,
    'adb',
    path.join(process.env['ProgramFiles'] || 'C:\\Program Files', 'DroidCam', 'Client', 'data', 'obs-plugins', 'droidcam-obs', 'adb', 'adb.exe'),
    path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk', 'platform-tools', 'adb.exe'),
    'C:\\platform-tools\\adb.exe',
  ].filter((value): value is string => Boolean(value));

  for (const candidate of candidates) {
    if (candidate !== 'adb' && !existsSync(candidate)) continue;
    try {
      await tryRun(candidate, ['version'], 8_000);
      return candidate;
    } catch {
      // seguimos con el siguiente candidato
    }
  }
  throw new Error('No se encontró adb. Define ADB_PATH en api/.env.');
}

async function resolveFfmpeg(): Promise<string> {
  const candidates = [
    process.env.FFMPEG_PATH,
    'ffmpeg',
    'C:\\ffmpeg\\bin\\ffmpeg.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Links', 'ffmpeg.exe'),
  ].filter((value): value is string => Boolean(value));

  for (const candidate of candidates) {
    if (candidate !== 'ffmpeg' && !existsSync(candidate)) continue;
    try {
      await tryRun(candidate, ['-version'], 8_000);
      return candidate;
    } catch {
      // seguimos con el siguiente candidato
    }
  }
  return '';
}

async function adbShell(args: string[]): Promise<string> {
  const prefix = serial ? ['-s', serial] : [];
  return tryRun(adbBin, [...prefix, 'shell', ...args], 25_000);
}

async function adbExecOut(args: string[]): Promise<Buffer> {
  const prefix = serial ? ['-s', serial] : [];
  return new Promise((resolve, reject) => {
    execFile(
      adbBin,
      [...prefix, 'exec-out', ...args],
      { timeout: 30_000, maxBuffer: 64 * 1024 * 1024, encoding: 'buffer', windowsHide: true },
      (error, stdout) => {
        if (error) reject(error);
        else resolve(stdout);
      },
    );
  });
}

function normalize(value: string): string {
  const match = value.match(/^\s*(?:String|SpannableString|CharSequence|CharSequenceSpan)\s*\((.*)\)\s*$/s);
  return (match ? match[1] : value).trim();
}

function readField(block: string, name: string): string {
  const match = block.match(new RegExp(`^\\s*${name}=(.*)$`, 'm'));
  return match ? normalize(match[1]) : '';
}

function parseNotifications(dump: string): Notification[] {
  const starts: number[] = [];
  const pattern = /^\s*NotificationRecord\(/gm;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(dump))) starts.push(match.index);

  const notifications: Notification[] = [];
  for (let index = 0; index < starts.length; index += 1) {
    const block = dump.slice(starts[index], starts[index + 1] ?? dump.length);
    const pkg = block.match(/pkg=([^\s]+)/)?.[1];
    if (!pkg) continue;
    const key = readField(block, 'key') || block.match(/key=([^\s)]+)/)?.[1] || '';
    // Las notificaciones "resumen" de un grupo repiten el evento; se ignoran.
    if (key.includes('|g:')) continue;
    const postTime = Number(readField(block, 'postTime') || readField(block, 'when') || 0);
    const title = readField(block, 'android.title') || readField(block, 'android.summaryText');
    const text = readField(block, 'android.text') || readField(block, 'android.bigText');
    notifications.push({ pkg, key, postTime, title, text, block });
  }
  return notifications;
}

function isCameraNotification(notification: Notification): boolean {
  if (PACKAGE) return notification.pkg.toLowerCase() === PACKAGE || notification.pkg.toLowerCase().includes(PACKAGE);
  return MATCH.test(notification.pkg) || MATCH.test(notification.title) || MATCH.test(notification.text);
}

function signatureOf(notification: Notification): string {
  return `${notification.pkg}|${notification.key}|${notification.postTime}`;
}

function shortId(signature: string): string {
  return createHash('sha1').update(signature).digest('hex').slice(0, 24);
}

async function roomCandidates(): Promise<void> {
  try {
    const output = await adbShell(['pm', 'list', 'packages']);
    const candidates = output
      .split(/\r?\n/)
      .map((line) => line.replace(/^package:/, '').trim())
      .filter((pkg) => /v380|v360|360|cam|kasa|tapo|imou|ezviz|ycc|mibo|smart|macrovideo/i.test(pkg));
    if (candidates.length) {
      console.log('   Apps candidatas en el teléfono:');
      for (const pkg of candidates.slice(0, 12)) console.log(`     - ${pkg}`);
      console.log('   Si la app no coincide con la búsqueda, copia su paquete a CAMERA_ANDROID_PACKAGE.');
    }
  } catch {
    // diagnóstico opcional: no interrumpe el puente
  }
}

async function captureScreen(): Promise<Buffer> {
  await adbShell(['input', 'keyevent', 'KEYCODE_WAKEUP']).catch(() => '');
  await adbShell(['wm', 'dismiss-keyguard']).catch(() => '');
  await sleep(500);
  await adbShell(['cmd', 'statusbar', 'expand-notifications']).catch(() => '');
  await sleep(CAPTURE_DELAY_MS);

  let screen: Buffer;
  try {
    screen = await adbExecOut(['screencap', '-p']);
  } finally {
    await adbShell(['cmd', 'statusbar', 'collapse']).catch(() => '');
  }

  await mkdir(WORK_DIR, { recursive: true });
  await writeFile(LAST_SCREEN, screen);
  if (!screen.length) throw new Error('La captura de pantalla llegó vacía');
  return screen;
}

async function cropToNotification(png: Buffer): Promise<Buffer> {
  if (!ffmpegBin || CROP_RATIO <= 0 || CROP_RATIO >= 1) {
    await writeFile(LAST_CROP, png);
    return png;
  }

  const input = path.join(WORK_DIR, 'crop-input.png');
  const output = path.join(WORK_DIR, 'crop-output.png');
  await writeFile(input, png);
  const filter = `crop=iw:trunc(ih*${CROP_RATIO.toFixed(3)}):0:0`;
  await tryRun(ffmpegBin, ['-y', '-loglevel', 'error', '-i', input, '-vf', filter, '-frames:v', '1', output], 30_000);
  const cropped = await readFile(output);
  await writeFile(LAST_CROP, cropped);
  return cropped;
}

async function sendAlarm(image: Buffer, notification: Notification | null): Promise<void> {
  const eventId = notification ? shortId(signatureOf(notification)) : `test-${Date.now()}`;
  const params = new URLSearchParams({ camera: CAMERA_NAME, context: 'notification', eventId });
  if (notification) {
    if (notification.postTime > 0) params.set('at', new Date(notification.postTime).toISOString());
    const note = notification.title ? `Notificación: ${notification.title}` : 'Notificación de la app V380';
    params.set('note', note.slice(0, 300));
  } else {
    params.set('note', 'Prueba manual del puente ADB');
  }

  const url = `${API_BASE}/api/camera/alarm?${params.toString()}`;
  const started = Date.now();
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'image/png',
      ...(TOKEN ? { 'x-alarm-token': TOKEN } : {}),
    },
    body: image,
    signal: AbortSignal.timeout(240_000),
  });
  const body = (await response.json().catch(() => ({}))) as {
    error?: string;
    message?: string;
    duplicate?: boolean;
    vision?: { description?: string; error?: string };
  };

  if (!response.ok) {
    throw new Error(`API ${response.status}: ${body.error || 'sin detalle'}`);
  }
  if (body.duplicate) {
    console.log('   ℹ️  Ese evento ya se había notificado.');
    return;
  }

  const description = body.vision?.description?.trim();
  console.log(`   ✅ WhatsApp enviado en ${((Date.now() - started) / 1000).toFixed(1)} s`);
  if (description) console.log(`   📷 ${description}`);
  else console.log(`   📷 Sin descripción todavía${body.vision?.error ? ` (${body.vision.error})` : ''}`);
}

async function handleNotification(notification: Notification): Promise<void> {
  const signature = signatureOf(notification);
  console.log(`\n🚨 Notificación de ${notification.pkg}`);
  console.log(`   ${notification.title || '(sin título)'}${notification.text ? ` — ${notification.text}` : ''}`);

  let image: Buffer;
  try {
    const screen = await captureScreen();
    image = await cropToNotification(screen);
    console.log(`   🖼️  Captura: ${LAST_CROP}`);
  } catch (error) {
    console.error(`   ❌ No se pudo capturar la pantalla: ${(error as Error).message}`);
    return;
  }

  if (DRY_RUN) {
    console.log('   🧪 ADB_BRIDGE_DRY_RUN=true: no se envía a la API');
    return;
  }

  try {
    await sendAlarm(image, notification);
  } catch (error) {
    console.error(`   ❌ ${(error as Error).message}. Se reintentará en 30 s.`);
    seen.delete(signature);
    retryAfter.set(signature, Date.now() + 30_000);
  }
}

async function pollOnce(): Promise<void> {
  let dump: string;
  try {
    dump = await adbShell(['dumpsys', 'notification', '--noredact']);
  } catch (error) {
    console.error(`⚠️  Sin conexión con el teléfono: ${(error as Error).message}`);
    serial = '';
    return;
  }

  const notifications = parseNotifications(dump);
  const current = new Set<string>();
  const now = Date.now();

  for (const notification of notifications) {
    if (!isCameraNotification(notification)) continue;
    const signature = signatureOf(notification);
    current.add(signature);

    if (!initialized) {
      seen.set(signature, now);
      if (PACKAGE) console.log(`   📌 Vigilando ${notification.pkg}`);
      continue;
    }
    if (seen.has(signature)) continue;
    if ((retryAfter.get(signature) || 0) > now) continue;

    seen.set(signature, now);
    retryAfter.delete(signature);

    if (!PACKAGE) {
      console.log(`   💡 Paquete detectado: ${notification.pkg} (puedes fijarlo en CAMERA_ANDROID_PACKAGE)`);
    }

    const age = notification.postTime > 0 ? now - notification.postTime : 0;
    if (age > MAX_EVENT_AGE_MS) {
      console.log(`   ⏭️  Notificación antigua (${Math.round(age / 60_000)} min); no se reenvía.`);
      continue;
    }

    await handleNotification(notification);
  }

  for (const [signature, at] of seen) {
    if (!current.has(signature) && now - at > 60 * 60_000) seen.delete(signature);
  }
  for (const [signature, at] of retryAfter) {
    if (at < now - 60 * 60_000) retryAfter.delete(signature);
  }

  if (!initialized) {
    initialized = true;
    const watching = PACKAGE || MATCH.source;
    console.log(`👀 Vigilando notificaciones de "${watching}" cada ${POLL_MS / 1000} s.\n`);
  }

  if (!PACKAGE && now - lastHint > 120_000) {
    lastHint = now;
    const matches = notifications.filter((notification) => MATCH.test(notification.block));
    if (!matches.length) {
      console.log('   … sin notificaciones V380 por ahora. Abre la app y provoca un aviso para verla aquí.');
    }
  }
}

async function detectDevice(): Promise<void> {
  const output = await tryRun(adbBin, ['devices', '-l'], 15_000);
  const devices = output
    .split(/\r?\n/)
    .slice(1)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('*'));

  if (!devices.length) {
    throw new Error(
      'No hay ningún teléfono conectado. Activa "Depuración USB", conecta el cable y acepta el permiso de la PC.',
    );
  }

  if (process.env.ADB_SERIAL) {
    serial = process.env.ADB_SERIAL;
  } else if (devices.length === 1) {
    serial = devices[0].split(/\s+/)[0];
  } else {
    console.error('Hay varios dispositivos conectados. Define ADB_SERIAL en api/.env:');
    for (const line of devices) console.error(`  ${line}`);
    process.exit(1);
  }

  const model = (await adbShell(['getprop', 'ro.product.model']).catch(() => '')).trim();
  const android = (await adbShell(['getprop', 'ro.build.version.release']).catch(() => '')).trim();
  console.log(`📱 Dispositivo: ${model || serial}${android ? ` (Android ${android})` : ''}`);
}

async function runTest(): Promise<void> {
  await detectDevice();
  console.log('🧪 Modo prueba: capturando la pantalla actual…');
  const screen = await captureScreen();
  const image = await cropToNotification(screen);
  console.log(`   🖼️  Captura guardada en ${LAST_CROP}`);

  if (DRY_RUN) {
    console.log('   ADB_BRIDGE_DRY_RUN=true: no se envía.');
    return;
  }
  await sendAlarm(image, null);
}

async function main(): Promise<void> {
  console.log('🎥 Puente cámara V380 → WhatsApp (ADB)');
  adbBin = await resolveAdb();
  ffmpegBin = await resolveFfmpeg();
  console.log(`   adb: ${adbBin}`);
  console.log(`   ffmpeg: ${ffmpegBin || 'no disponible (se envía la captura completa)'}`);
  if (!TOKEN) console.warn('⚠️  CAMERA_ALARM_TOKEN está vacío; la API podría rechazar la alarma.');

  await detectDevice();
  await roomCandidates();

  if (TEST_MODE) {
    await runTest();
    return;
  }

  console.log(`🌐 API: ${API_BASE}`);
  if (DRY_RUN) console.log('🧪 Modo seco: las capturas no se envían.');
  await pollOnce();

  for (;;) {
    await sleep(POLL_MS);
    try {
      await pollOnce();
    } catch (error) {
      console.error(`⚠️  Error en el sondeo: ${(error as Error).message}`);
    }
  }
}

main().catch((error) => {
  console.error(`\n❌ ${(error as Error).message}`);
  process.exit(1);
});
