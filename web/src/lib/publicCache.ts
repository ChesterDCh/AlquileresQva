import { api } from '../api';
import type { FeedResponse, LandlordType, Paginated, Property } from '../types';

/**
 * Caché pública de la app: guarda en el teléfono el listado del índice y los
 * anuncios de Revolico. Cada pulsación de un botón pide una actualización en
 * segundo plano; si ya hay una descarga en curso, se encola otra al terminar.
 */
const PREFIX = 'alquileresqva:public-cache:v1';

export const CACHE_KEYS = {
  properties: `${PREFIX}:properties`,
  feed: (type: LandlordType) => `${PREFIX}:feed:${type}`,
  updatedAt: `${PREFIX}:updated-at`,
} as const;

interface CachedValue<T> {
  savedAt: string;
  data: T;
}

export function readCache<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedValue<T>;
    return parsed?.data ?? null;
  } catch {
    return null;
  }
}

export function writeCache<T>(key: string, data: T): void {
  try {
    const value: CachedValue<T> = { savedAt: new Date().toISOString(), data };
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* almacenamiento lleno o deshabilitado */
  }
}

export function cacheUpdatedAt(): string | null {
  try {
    return localStorage.getItem(CACHE_KEYS.updatedAt);
  } catch {
    return null;
  }
}

async function downloadPublicData(): Promise<void> {
  const updated: string[] = [];

  const tasks: Promise<void>[] = [
    api<Paginated<Property>>('/properties?page=1&limit=60&sort=newest')
      .then((data) => {
        writeCache(CACHE_KEYS.properties, data);
        updated.push('properties');
      })
      .catch(() => undefined),
    ...(['DIVISA', 'MONEDA_NACIONAL'] as LandlordType[]).map((type) =>
      api<FeedResponse>(`/feeds/revolico?landlordType=${type}`)
        .then((data) => {
          writeCache(CACHE_KEYS.feed(type), data);
          updated.push(`feed:${type}`);
        })
        .catch(() => undefined),
    ),
  ];

  await Promise.all(tasks);

  if (updated.length) {
    try {
      localStorage.setItem(CACHE_KEYS.updatedAt, new Date().toISOString());
    } catch {
      /* almacenamiento no disponible */
    }
    window.dispatchEvent(new CustomEvent('alquileresqva-cache-updated', { detail: { updated } }));
    if (updated.some((item) => item.startsWith('feed:'))) {
      window.dispatchEvent(new CustomEvent('revolico-feed-updated'));
    }
  }
}

let running = false;
let queued = false;
let timer: number | undefined;

/** Pide una actualización; varias pulsaciones seguidas se agrupan sin perder la última. */
export function requestPublicCacheRefresh(delay = 700): void {
  window.clearTimeout(timer);
  timer = window.setTimeout(async () => {
    if (running) {
      queued = true;
      return;
    }
    running = true;
    try {
      await downloadPublicData();
    } finally {
      running = false;
      if (queued) {
        queued = false;
        requestPublicCacheRefresh(150);
      }
    }
  }, delay);
}

/** Instala el refresco automático al pulsar cualquier botón, enlace o campo. */
export function installPublicCache(): void {
  const marker = window as unknown as { __publicCacheInstalled?: boolean };
  if (marker.__publicCacheInstalled) return;
  marker.__publicCacheInstalled = true;

  document.addEventListener(
    'click',
    (event) => {
      const target = (event.target as HTMLElement | null)?.closest(
        'button, a, input, select, textarea, [role="button"]',
      );
      if (target) requestPublicCacheRefresh();
    },
    true,
  );

  window.addEventListener('online', () => requestPublicCacheRefresh(0));
  window.addEventListener('focus', () => requestPublicCacheRefresh(1500));

  // El APK llama esta función desde el puente nativo en cada evento de la interfaz.
  (window as unknown as { AlquileresQvaRefresh?: () => void }).AlquileresQvaRefresh = () =>
    requestPublicCacheRefresh(0);

  window.setTimeout(() => requestPublicCacheRefresh(1200), 1200);
}
