import 'dotenv/config';

const ollamaUrl = (process.env.OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/+$/, '');
const model = process.env.VISION_MODEL || 'moondream';
const enabled = process.env.VISION_ENABLED !== 'false';
const timeoutMs = Number(process.env.VISION_TIMEOUT_MS) || 120_000;

/** Alternativa en la nube: cualquier API compatible con OpenAI (Groq, OpenRouter, etc.). */
const cloudUrl = (process.env.VISION_API_URL || '').replace(/\/+$/, '');
const cloudKey = process.env.VISION_API_KEY || '';
const useCloud = Boolean(cloudUrl && cloudKey);

/** Modelo de texto opcional para pasar a español descripciones que salgan en inglés. */
const translateModel = process.env.VISION_TRANSLATE_MODEL || '';

export type VisionContext = 'camera' | 'notification';

/** Prompts pensados para alarmas de una cámara de seguridad. */
const PROMPTS: Record<VisionContext, string> = {
  camera:
    'Describe en español, en una o dos frases, lo que se ve en esta imagen de una cámara de seguridad. ' +
    'Indica si hay personas, vehículos, animales u objetos importantes y qué están haciendo. ' +
    'Sé concreto y no inventes detalles que no se vean.',
  notification:
    'Esta imagen es una captura de la pantalla de un teléfono con una notificación de una cámara de seguridad. ' +
    'Describe únicamente la foto o miniatura de la cámara que aparece en la notificación. ' +
    'No menciones textos, horas, iconos, botones ni otras notificaciones de la pantalla. ' +
    'Si no se distingue la foto, responde: no se distingue la imagen de la cámara.',
};

export const visionModel = model;
export const visionUrl = ollamaUrl;
export const visionEnabled = enabled;
export const visionProvider: 'cloud' | 'ollama' | 'none' = !enabled ? 'none' : useCloud ? 'cloud' : 'ollama';
export const visionApiUrl = cloudUrl;

export interface VisionResult {
  ok: boolean;
  description: string;
  model: string;
  error?: string;
}

/** Limpia la respuesta del modelo para que quepa bien en un mensaje de WhatsApp. */
function clean(text: string): string {
  return text
    .replace(/^["'“”]+|["'“”]+$/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^(la imagen muestra|en la imagen se ve|the image shows|this image shows)\s*/i, '')
    .trim()
    .slice(0, 400);
}

const ENGLISH_HINTS = [
  ' the ',
  ' and ',
  ' with ',
  ' is ',
  ' are ',
  ' this ',
  ' that ',
  ' there ',
  ' wearing ',
  ' standing ',
  ' near ',
  ' looks ',
  ' appears ',
  ' image ',
  ' person ',
];
const SPANISH_HINTS = [
  ' el ',
  ' la ',
  ' los ',
  ' las ',
  ' un ',
  ' una ',
  ' de ',
  ' del ',
  ' con ',
  ' está ',
  ' están ',
  ' hay ',
  ' persona ',
  ' hombre ',
  ' mujer ',
  ' cerca ',
  ' lleva ',
  ' frente ',
  ' junto ',
];

function looksEnglish(text: string): boolean {
  if (/[áéíóúñ¿¡]/i.test(text)) return false;
  const lower = ` ${text.toLowerCase()} `;
  const english = ENGLISH_HINTS.filter((word) => lower.includes(word)).length;
  const spanish = SPANISH_HINTS.filter((word) => lower.includes(word)).length;
  return english >= 2 && english > spanish;
}

async function toSpanish(text: string): Promise<string> {
  if (!translateModel || !looksEnglish(text)) return text;
  try {
    const response = await fetch(`${ollamaUrl}/api/generate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: translateModel,
        prompt:
          'Traduce al español neutro la siguiente descripción de una imagen de seguridad. ' +
          'Responde solo con la traducción, sin comillas ni comentarios, sin agregar ni quitar información:\n\n' +
          text,
        stream: false,
        options: { temperature: 0.1, num_predict: 220 },
      }),
      signal: AbortSignal.timeout(Math.min(timeoutMs, 60_000)),
    });
    if (!response.ok) return text;
    const data = (await response.json()) as { response?: string };
    const translated = clean(data.response || '');
    return translated || text;
  } catch (error) {
    console.warn('[Visión] No se pudo traducir la descripción:', (error as Error).message);
    return text;
  }
}

function mimeFromBuffer(buffer: Buffer): string {
  if (buffer.length > 3 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e) return 'image/png';
  return 'image/jpeg';
}

function bufferFrom(image: Buffer | string): { base64: string; mime: string } | null {
  if (typeof image === 'string') {
    const match = image.match(/^data:(image\/[\w.+-]+);base64,(.+)$/is);
    const base64 = (match ? match[2] : image).replace(/\s+/g, '');
    return base64 ? { base64, mime: match ? match[1] : 'image/jpeg' } : null;
  }
  return image.length ? { base64: image.toString('base64'), mime: mimeFromBuffer(image) } : null;
}

async function describeWithCloud(base64: string, mime: string, prompt: string): Promise<string> {
  const response = await fetch(`${cloudUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${cloudKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      max_tokens: 220,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            { type: 'image_url', image_url: { url: `data:${mime};base64,${base64}` } },
          ],
        },
      ],
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(`API de visión ${response.status}: ${body.slice(0, 160)}`);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string | Array<{ text?: string }> } }>;
    error?: { message?: string };
  };
  if (data.error?.message) throw new Error(data.error.message);

  const content = data.choices?.[0]?.message?.content;
  if (Array.isArray(content)) return content.map((part) => part.text || '').join(' ');
  return content || '';
}

async function describeWithOllama(base64: string, prompt: string): Promise<string> {
  const response = await fetch(`${ollamaUrl}/api/generate`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model,
      prompt,
      images: [base64],
      stream: false,
      options: { temperature: 0.1, num_predict: 180 },
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(`Ollama ${response.status}: ${body.slice(0, 160)}`);
  }

  const data = (await response.json()) as { response?: string; error?: string };
  if (data.error) throw new Error(data.error);
  return data.response || '';
}

/**
 * Describe una imagen con el proveedor configurado (nube compatible con OpenAI u Ollama local).
 * Nunca lanza: si algo falla devuelve ok=false para que la alarma no se pierda.
 */
export async function describeImage(
  image: Buffer | string,
  context: VisionContext = 'camera',
): Promise<VisionResult> {
  if (!enabled) return { ok: false, description: '', model, error: 'Visión desactivada' };

  const prepared = bufferFrom(image);
  if (!prepared) return { ok: false, description: '', model, error: 'Imagen vacía' };
  const prompt = PROMPTS[context] || PROMPTS.camera;

  try {
    const raw = useCloud
      ? await describeWithCloud(prepared.base64, prepared.mime, prompt)
      : await describeWithOllama(prepared.base64, prompt);
    const cleaned = clean(raw);
    if (!cleaned) return { ok: false, description: '', model, error: 'El modelo no devolvió texto' };

    const description = (await toSpanish(cleaned)).slice(0, 400);
    return { ok: true, description, model };
  } catch (error) {
    const message = (error as Error).message;
    console.warn('[Visión] No se pudo describir la imagen:', message);
    return { ok: false, description: '', model, error: message };
  }
}
