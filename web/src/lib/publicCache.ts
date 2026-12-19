import { api } from '../api';
import type { FeedResponse, LandlordType, Paginated, Property } from '../types';
import { fetchRevolicoFeed } from './revolicoSource';

/**
 * Caché pública de la app: guarda en el teléfono el listado del índice y los
 * anuncios de Revolico. Cada pulsación de un botón pide una actualización en
 * segundo plano; si ya hay una descarga en curso, se encola otra al terminar.
 */
const PREFIX = 'alquileresqva:public-cache:v1';

/** Copia estática publicada en GitHub Pages (la misma que usa la APK). */
const GITHUB_PAGES_BASE = 'https://chesterdch.github.io/AlquileresQva/';
const GITHUB_FEED_FILES: Record<LandlordType, string> = {
  DIVISA: 'revolico/feeds.json',
  MONEDA_NACIONAL: 'revolico/feeds-national.json',
  VACACIONAL: 'revolico/feeds-vacacional.json',
};
const FEED_TYPES: LandlordType[] = ['DIVISA', 'MONEDA_NACIONAL', 'VACACIONAL'];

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

  // Las fotos del feed de GitHub son relativas: se convierten a la URL del repositorio.
  const absoluteFeed = (feed: FeedResponse, type: LandlordType): FeedResponse => ({
    ...feed,
    landlordType: type,
    items: (feed.items || []).map((item) => ({
      ...item,
      imageUrl:
        item.imageUrl && item.imageUrl.startsWith('./')
          ? `${GITHUB_PAGES_BASE}${item.imageUrl.slice(2)}`
          : item.imageUrl,
    })),
  });

  const downloadGitHubFeeds = async () => {
    await Promise.all(
      FEED_TYPES.map(async (type) => {
        try {
          const response = await fetch(`${GITHUB_PAGES_BASE}${GITHUB_FEED_FILES[type]}`, {
            cache: 'no-store',
          });
          if (!response.ok) return;
          const payload = (await response.json()) as FeedResponse;
          if (!Array.isArray(payload.items) || payload.items.length === 0) return;
          writeCache(CACHE_KEYS.feed(type), absoluteFeed(payload, type));
          updated.push(`feed:${type}`);
        } catch {
          /* sin conexión con GitHub Pages */
        }
      }),
    );
  };

  // En la WebView de Android (file://) no hay CORS y se puede leer Revolico directo.
  const downloadRevolico = async () => {
    if (window.location.protocol !== 'file:') return;
    if (Date.now() - lastRevolicoAt < 60_000) return;
    lastRevolicoAt = Date.now();
    await Promise.all(
      FEED_TYPES.map(async (type) => {
        const feed = await fetchRevolicoFeed(type);
        if (!feed) return;
        writeCache(CACHE_KEYS.feed(type), feed);
        updated.push(`feed:${type}`);
      }),
    );
  };

  const tasks: Promise<void>[] = [
    api<Paginated<Property>>('/properties?page=1&limit=24&sort=newest')
      .then((data) => {
        writeCache(CACHE_KEYS.properties, data);
        updated.push('properties');
      })
      .catch(() => undefined),
    ...FEED_TYPES.map((type) =>
      api<FeedResponse>(`/feeds/revolico?landlordType=${type}`)
        .then((data) => {
          writeCache(CACHE_KEYS.feed(type), data);
          updated.push(`feed:${type}`);
        })
        .catch(() => undefined),
    ),
    downloadGitHubFeeds(),
    downloadRevolico(),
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
let lastRevolicoAt = 0;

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

  installPullToRefresh();

  window.setTimeout(() => requestPublicCacheRefresh(1200), 1200);
}

/**
 * Deslizar desde el borde superior hacia abajo actualiza la caché con la
 * información nueva de GitHub Pages y Revolico.
 */
export function installPullToRefresh(): void {
  const marker = window as unknown as { __pullRefreshInstalled?: boolean };
  if (marker.__pullRefreshInstalled) return;
  marker.__pullRefreshInstalled = true;

  const threshold = 70;
  const maxPull = 110;
  let startY = 0;
  let pull = 0;
  let active = false;
  let indicator: HTMLElement | null = null;

  const atTop = () =>
    window.scrollY <= 0 &&
    (document.scrollingElement?.scrollTop ?? document.documentElement.scrollTop) <= 0;

  const getIndicator = () => {
    if (indicator) return indicator;
    indicator = document.createElement('div');
    indicator.className = 'pull-refresh-indicator';
    indicator.setAttribute('role', 'status');
    indicator.textContent = 'Desliza para actualizar';
    document.body.appendChild(indicator);
    return indicator;
  };

  const paint = (value: number, text?: string) => {
    const node = getIndicator();
    node.style.transform = `translate(-50%, ${Math.round(value) - 46}px)`;
    node.style.opacity = value > 2 ? '1' : '0';
    if (text) node.textContent = text;
    else if (value >= threshold) node.textContent = 'Suelta para actualizar';
    else node.textContent = 'Desliza para actualizar';
  };

  window.addEventListener(
    'touchstart',
    (event) => {
      if (event.touches.length !== 1 || !atTop()) {
        active = false;
        return;
      }
      active = true;
      startY = event.touches[0].clientY;
      pull = 0;
    },
    { passive: true },
  );

  window.addEventListener(
    'touchmove',
    (event) => {
      if (!active) return;
      const delta = event.touches[0].clientY - startY;
      if (delta <= 0 || !atTop()) {
        pull = 0;
        paint(0);
        return;
      }
      pull = Math.min(maxPull, delta * 0.55);
      paint(pull);
      if (pull > 8) event.preventDefault();
    },
    { passive: false },
  );

  window.addEventListener('touchend', () => {
    if (!active) return;
    active = false;
    if (pull >= threshold) {
      paint(0, 'Actualizando…');
      requestPublicCacheRefresh(0);
      window.setTimeout(() => paint(0), 1200);
    } else {
      paint(0);
    }
    pull = 0;
  });
}
