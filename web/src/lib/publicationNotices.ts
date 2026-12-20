import { api } from '../api';
import type { PublicationNotice } from '../types';

/**
 * Avisos de nuevas publicaciones. En la web con API se consultan las
 * propiedades recién publicadas; en GitHub Pages y dentro de la APK no hay
 * servidor, así que se lee `novedades.json` publicado junto al sitio.
 */
const SEEN_KEY = 'alquileresqva:publication-notices:seen';
const GITHUB_PAGES_BASE = 'https://chesterdch.github.io/AlquileresQva/';
const IS_GITHUB = import.meta.env.VITE_GITHUB === 'true';

interface NoticesResponse {
  items?: PublicationNotice[];
}

function readSeen(): string[] {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string')
      : [];
  } catch {
    return [];
  }
}

function saveSeen(ids: string[]): void {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(ids.slice(-300)));
  } catch {
    /* almacenamiento no disponible */
  }
}

/**
 * Devuelve los avisos que el usuario aún no ha visto y los marca como vistos.
 * La primera ejecución solo toma la línea base para no avisar de todo el historial.
 */
export function takeUnseenNotices(items: PublicationNotice[]): PublicationNotice[] {
  const seen = readSeen();
  if (!seen.length) {
    saveSeen(items.map((item) => item.id));
    return [];
  }
  const seenSet = new Set(seen);
  const fresh = items.filter((item) => !seenSet.has(item.id));
  if (fresh.length) saveSeen([...seen, ...fresh.map((item) => item.id)]);
  return fresh;
}

function staticBase(): string {
  return window.location.protocol === 'file:' ? GITHUB_PAGES_BASE : '';
}

/** Últimas publicaciones del sitio, ordenadas de la más reciente a la más antigua. */
export async function fetchPublicationNotices(): Promise<PublicationNotice[]> {
  if (IS_GITHUB || window.location.protocol === 'file:') {
    const response = await fetch(`${staticBase()}novedades.json`, { cache: 'no-store' });
    if (!response.ok) throw new Error('No se pudieron leer las novedades.');
    const payload = (await response.json()) as NoticesResponse;
    return Array.isArray(payload.items) ? payload.items : [];
  }

  const data = await api<NoticesResponse>('/properties/news');
  return Array.isArray(data.items) ? data.items : [];
}

/** Muestra el aviso en la web y lo envía a la barra de notificaciones de la APK. */
export function announceNotice(notice: PublicationNotice): void {
  const body = notice.summary || 'Hay novedades en AlquileresQva.';
  if ('Notification' in window && Notification.permission === 'granted') {
    try {
      new Notification(notice.title, { body, tag: notice.id });
    } catch {
      /* algunos navegadores exigen un service worker */
    }
  }
  window.AndroidBridge?.notifyPublication?.(notice.title, body);
}
