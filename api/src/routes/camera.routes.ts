import express, { Router, type Request } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { wrap } from '../lib/http';
import { sendWhatsApp, whatsappEnabled } from '../lib/notifier';
import { describeImage, visionEnabled, visionModel, visionProvider, visionUrl } from '../lib/vision';
import { cameraRtspEnabled, captureRtspFrame } from '../lib/camera';

const router = Router();

const alarmSchema = z.object({
  /** Imagen en base64 o data URL (data:image/jpeg;base64,...). */
  image: z.string().min(1).optional(),
  /** URL pública o local de una foto (snapshot de la cámara, nube, etc.). */
  imageUrl: z.string().url().optional(),
  camera: z.string().trim().min(1).max(80).optional(),
  note: z.string().trim().max(600).optional(),
  /** Fecha del evento en ISO 8601. Si falta se usa la hora de llegada. */
  at: z.string().trim().max(40).optional(),
  /** Identificador del evento para no repetir el aviso si el teléfono reintenta. */
  eventId: z.string().trim().max(120).optional(),
  /** "notification" para capturas de la bandeja del teléfono; "camera" para fotos directas. */
  context: z.enum(['camera', 'notification']).optional(),
});

const maxImageBytes = 15 * 1024 * 1024;
const expectedToken = process.env.CAMERA_ALARM_TOKEN || '';
const locale = process.env.APP_LOCALE || 'es-MX';
const defaultCamera = process.env.CAMERA_NAME || 'Cámara';
const alertPhone = process.env.CAMERA_ALERT_PHONE?.trim() || undefined;
const cooldownMs = Math.max(0, Number(process.env.CAMERA_ALARM_COOLDOWN_SECONDS) || 0) * 1000;

const lastSent = new Map<string, number>();
const seenEvents = new Map<string, number>();

function tokenFrom(req: Request): string {
  const header = req.get('x-alarm-token');
  if (header) return header;
  const bearer = req.get('authorization');
  if (bearer?.toLowerCase().startsWith('bearer ')) return bearer.slice(7).trim();
  const query = req.query.token;
  if (typeof query === 'string') return query;
  return '';
}

function authorized(req: Request): boolean {
  if (!expectedToken) return true;
  const provided = tokenFrom(req);
  if (provided.length !== expectedToken.length) return false;
  return timingSafeEqual(Buffer.from(provided), Buffer.from(expectedToken));
}

function isDuplicate(eventId?: string): boolean {
  if (!eventId) return false;
  const now = Date.now();
  for (const [key, at] of seenEvents) {
    if (now - at > 10 * 60_000) seenEvents.delete(key);
  }
  if (seenEvents.has(eventId)) return true;
  seenEvents.set(eventId, now);
  return false;
}

function inCooldown(camera: string): boolean {
  if (cooldownMs <= 0) return false;
  const now = Date.now();
  const last = lastSent.get(camera) || 0;
  if (now - last < cooldownMs) return true;
  lastSent.set(camera, now);
  return false;
}

function decodeImage(value: string): Buffer | null {
  const match = value.match(/^data:image\/[\w.+-]+;base64,(.+)$/is);
  const raw = (match ? match[1] : value).replace(/\s+/g, '');
  if (!raw) return null;
  try {
    const buffer = Buffer.from(raw, 'base64');
    return buffer.length >= 4 && buffer.length <= maxImageBytes ? buffer : null;
  } catch {
    return null;
  }
}

async function downloadImage(url: string): Promise<Buffer | null> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
    if (!response.ok) return null;
    const type = response.headers.get('content-type') || '';
    if (!type.toLowerCase().startsWith('image/')) return null;
    const declared = Number(response.headers.get('content-length') || 0);
    if (declared > maxImageBytes) return null;
    const buffer = Buffer.from(await response.arrayBuffer());
    return buffer.length >= 4 && buffer.length <= maxImageBytes ? buffer : null;
  } catch (error) {
    console.warn('[Cámara] No se pudo descargar la imagen:', (error as Error).message);
    return null;
  }
}

type AlarmInput = z.infer<typeof alarmSchema>;

async function resolveImage(req: Request, data: AlarmInput): Promise<{ buffer: Buffer | null; source: string }> {
  if (Buffer.isBuffer(req.body) && req.body.length) {
    return { buffer: req.body, source: 'cuerpo-binario' };
  }
  if (data.image) {
    const buffer = decodeImage(data.image);
    if (buffer) return { buffer, source: 'base64' };
  }
  if (data.imageUrl) {
    const buffer = await downloadImage(data.imageUrl);
    if (buffer) return { buffer, source: 'url' };
  }
  if (cameraRtspEnabled) {
    const buffer = await captureRtspFrame();
    if (buffer) return { buffer, source: 'rtsp' };
  }
  return { buffer: null, source: 'ninguna' };
}

function eventDate(value?: string): Date {
  if (!value) return new Date();
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? new Date() : date;
}

/**
 * Punto de entrada para las alarmas de la cámara.
 * Acepta JSON con image/imageUrl, una imagen binaria o captura del stream RTSP.
 */
router.post(
  '/alarm',
  express.raw({ type: ['image/jpeg', 'image/png', 'application/octet-stream'], limit: '15mb' }),
  wrap(async (req, res) => {
    if (!authorized(req)) {
      res.status(401).json({ error: 'Token de alarma inválido' });
      return;
    }

    const rawBody = Buffer.isBuffer(req.body);
    const data = rawBody
      ? alarmSchema.parse({
          camera: typeof req.query.camera === 'string' ? req.query.camera : undefined,
          note: typeof req.query.note === 'string' ? req.query.note : undefined,
          eventId: typeof req.query.eventId === 'string' ? req.query.eventId : undefined,
          context: req.query.context === 'notification' ? 'notification' : undefined,
        })
      : alarmSchema.parse(req.body);

    if (!whatsappEnabled) {
      res.status(503).json({ error: 'El envío por WhatsApp no está configurado' });
      return;
    }

    if (isDuplicate(data.eventId)) {
      res.json({ ok: true, duplicate: true, message: 'Evento ya notificado' });
      return;
    }

    const camera = data.camera || defaultCamera;
    if (inCooldown(camera)) {
      res.json({ ok: true, throttled: true, message: 'Aviso en periodo de espera' });
      return;
    }

    const { buffer, source } = await resolveImage(req, data);
    const vision = buffer
      ? await describeImage(buffer, data.context === 'notification' ? 'notification' : 'camera')
      : { ok: false, description: '', model: visionModel, error: 'Sin imagen' };

    const when = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
      eventDate(data.at),
    );

    const lines = [`🚨 *Alarma de movimiento · ${camera}*`, `🕒 ${when}`];
    if (vision.description) lines.push(`📷 ${vision.description}`);
    else if (buffer) lines.push('📷 Se recibió una imagen, pero no se pudo analizar.');
    else lines.push('⚠️ No se recibió la imagen del evento.');
    if (data.note) lines.push(`📝 ${data.note}`);
    const message = lines.join('\n');

    const sent = await sendWhatsApp(message, alertPhone);
    if (!sent) {
      res.status(502).json({ error: 'No se pudo enviar el WhatsApp', message, description: vision.description });
      return;
    }

    res.json({
      ok: true,
      whatsapp: true,
      camera,
      when,
      source,
      vision: { ok: vision.ok, model: vision.model, description: vision.description },
      message,
    });
  }),
);

/** Diagnóstico rápido: qué está configurado y si Ollama responde. */
router.get(
  '/status',
  wrap(async (_req, res) => {
    let ollama = false;
    try {
      const response = await fetch(`${visionUrl}/api/tags`, { signal: AbortSignal.timeout(2500) });
      ollama = response.ok;
    } catch {
      ollama = false;
    }

    res.json({
      ok: true,
      whatsapp: whatsappEnabled,
      vision: { enabled: visionEnabled, provider: visionProvider, model: visionModel, ollama },
      rtsp: cameraRtspEnabled,
      tokenRequired: Boolean(expectedToken),
    });
  }),
);

/** Devuelve una foto actual de la cámara (solo si CAMERA_RTSP_URL está configurada). */
router.get(
  '/frame',
  wrap(async (req, res) => {
    if (!authorized(req)) {
      res.status(401).json({ error: 'Token de alarma inválido' });
      return;
    }
    const frame = await captureRtspFrame();
    if (!frame) {
      res.status(502).json({ error: 'No se pudo capturar la cámara' });
      return;
    }
    res.set('Cache-Control', 'no-store');
    res.type('image/jpeg').send(frame);
  }),
);

export default router;
