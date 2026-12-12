import 'dotenv/config';

const phone = process.env.CALLMEBOT_PHONE || '';
const apiKey = process.env.CALLMEBOT_APIKEY || '';
/** Modo de desarrollo: imprime los mensajes en lugar de llamar a CallMeBot. */
const devLog = process.env.CALLMEBOT_DEV_LOG === 'true';
const enabled = devLog || (process.env.CALLMEBOT_ENABLED !== 'false' && Boolean(phone && apiKey));

export const whatsappEnabled = enabled;

export function formatMoney(value: number, currency?: string | null): string {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: currency || process.env.APP_CURRENCY || 'MXN',
    maximumFractionDigits: 0,
  }).format(value);
}

/** Conserva los saltos de línea para que los listados se lean como lista en WhatsApp. */
function compact(text: string): string {
  return text
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .join('\n')
    .trim()
    .slice(0, 1200);
}

const digits = (value: string) => value.replace(/\D/g, '');

/** Envía un mensaje por WhatsApp usando CallMeBot. Nunca lanza errores hacia la API. */
export async function sendWhatsApp(text: string, targetPhone = phone, targetApiKey = apiKey): Promise<boolean> {
  if (!enabled) return false;
  if (devLog) {
    console.log(`[CallMeBot DEV] → ${targetPhone}\n${compact(text)}`);
    return true;
  }
  if (!targetPhone || !targetApiKey) return false;

  const url = new URL('https://api.callmebot.com/whatsapp.php');
  url.searchParams.set('phone', targetPhone);
  url.searchParams.set('text', compact(text));
  url.searchParams.set('apikey', targetApiKey);

  // CallMeBot devuelve 201 incluso cuando el cuerpo dice "ERROR: ...", por eso se valida el texto.
  const attempts = 3;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(url.toString(), { signal: AbortSignal.timeout(15000) });
      const body = await response.text();
      if (!response.ok || /error|invalid|incorrect|inválid|falló|failed/i.test(body)) {
        console.warn('[CallMeBot] Respuesta inesperada:', body.slice(0, 200));
        return false;
      }
      console.log('[CallMeBot] Mensaje enviado correctamente.');
      return true;
    } catch (error) {
      if (attempt === attempts) {
        console.warn('[CallMeBot] No se pudo enviar el mensaje:', (error as Error).message);
        return false;
      }
      await new Promise((resolve) => setTimeout(resolve, 800 * attempt));
    }
  }
  return false;
}

/** Dispara el envío al número configurado sin bloquear la petición HTTP actual. */
export function notify(text: string): void {
  void sendWhatsApp(text);
}

interface OwnerContact {
  whatsappAlerts?: boolean | null;
  whatsappPhone?: string | null;
  phone?: string | null;
}

/** Avisa al arrendador si activó la opción. Si su número es el del administrador, evita duplicar. */
export function notifyOwner(owner: OwnerContact | null | undefined, text: string): void {
  if (!owner?.whatsappAlerts) return;
  const target = owner.whatsappPhone || owner.phone;
  if (!target || digits(target) === digits(phone)) return;
  void sendWhatsApp(text, target);
}

/**
 * Envía la combinación de recuperación al teléfono de la cuenta y al número de
 * administración configurado. Si coinciden, se envía una sola vez.
 */
export async function sendRecoveryChallenge(
  text: string,
  userPhone?: string | null,
): Promise<{ userSent: boolean; adminSent: boolean }> {
  const userDigits = digits(userPhone || '');
  const userTarget = userDigits.length === 8 ? `53${userDigits}` : userDigits;
  const adminTarget = digits(phone);

  const userSent = userTarget ? await sendWhatsApp(text, userTarget) : false;
  const adminSent =
    adminTarget && adminTarget !== userTarget ? await sendWhatsApp(text, adminTarget) : userSent;

  return { userSent, adminSent };
}
