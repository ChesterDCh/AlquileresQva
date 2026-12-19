import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Router } from 'express';
import { z } from 'zod';
import { wrap } from '../lib/http';

const router = Router();

type FeedType = 'MONEDA_NACIONAL' | 'DIVISA' | 'VACACIONAL';

interface FeedAd {
  id: string;
  title: string;
  price: number;
  currency: string;
  location: string;
  phone: string;
  imageUrl: string | null;
  /** Renta vacacional (playa o piscina): se avisa en el detalle del anuncio. */
  vacation?: boolean;
  beach?: boolean;
  pool?: boolean;
}

interface FeedResponse {
  landlordType: FeedType;
  sourceUrl: string;
  fetchedAt: string;
  snapshotAt?: string;
  live: boolean;
  items: FeedAd[];
}

const feedConfig: Record<FeedType, { url: string; label: string }> = {
  MONEDA_NACIONAL: {
    url: 'https://www.revolico.com/search?category=inmobiliaria&subcategory=inmobiliaria-alquiler-a-cubanos',
    label: 'Alquiler a Cubanos',
  },
  DIVISA: {
    url: 'https://www.revolico.com/search?category=inmobiliaria&subcategory=inmobiliaria-alquiler-a-extranjeros',
    label: 'Alquiler a Extranjeros',
  },
  VACACIONAL: {
    url: 'https://www.revolico.com/search?category=inmobiliaria&subcategory=inmobiliaria-alquiler-vacacional',
    label: 'Alquiler Vacacional',
  },
};

/** Palabras que clasifican una renta vacacional como casa en la playa o con piscina. */
const BEACH_WORDS = /playa|beach|\bmar\b|marina|costa|varadero|malec[oó]n|litoral/i;
const POOL_WORDS = /piscina|pool|alberca/i;

function vacationFlags(title: string): Pick<FeedAd, 'beach' | 'pool'> {
  return { beach: BEACH_WORDS.test(title), pool: POOL_WORDS.test(title) };
}

const MAX_ITEMS = 24;
const cache = new Map<FeedType, FeedResponse>();

interface FeedSnapshot extends Partial<Record<FeedType, FeedAd[]>> {
  fetchedAt?: string;
  snapshotAt?: string;
}

function snapshotPath(): string {
  return path.join(process.cwd(), 'data', 'revolico-feeds.json');
}

async function readSnapshot(type: FeedType): Promise<FeedResponse | null> {
  const raw = await readFile(snapshotPath(), 'utf8');
  const parsed = JSON.parse(raw) as FeedSnapshot;
  const items = parsed[type];
  if (!Array.isArray(items) || !items.length) return null;
  return {
    landlordType: type,
    sourceUrl: feedConfig[type].url,
    fetchedAt: parsed.fetchedAt || parsed.snapshotAt || new Date().toISOString(),
    snapshotAt: parsed.snapshotAt || parsed.fetchedAt,
    live: true,
    items: items.slice(0, MAX_ITEMS).map((item) => ({
      ...item,
      ...(type === 'VACACIONAL' ? { vacation: true, ...vacationFlags(item.title) } : {}),
    })),
  };
}

function parseNextData(html: string, type: FeedType): FeedAd[] {
  const script = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
  if (!script) throw new Error('Revolico no devolvió datos de anuncios');

  const next = JSON.parse(script[1]) as {
    props?: { pageProps?: { __APOLLO_STATE__?: Record<string, any> } };
  };
  const state = next.props?.pageProps?.__APOLLO_STATE__;
  const root = state?.ROOT_QUERY;
  if (!root || !state) throw new Error('No se pudo leer la estructura de Revolico');

  const queryKey = Object.keys(root).find((key) => key.startsWith('adsPerPage'));
  const edges: { node?: { __ref?: string } }[] = queryKey ? root[queryKey]?.edges ?? [] : [];
  const province = (id?: string | null) => (id ? state[`ProvinceType:${id}`]?.name ?? '' : '');
  const municipality = (id?: string | null) => (id ? state[`MunicipalityType:${id}`]?.name ?? '' : '');

  return edges
    .map(({ node }) => state[node?.__ref ?? ''] as any)
    .filter((ad) => Boolean(ad))
    .map((ad) => {
      const phoneInfo = ad.phoneInfo?.firstPhone || ad.phoneInfo?.secondPhone;
      const phone =
        phoneInfo?.type === 'CELLPHONE'
          ? `${phoneInfo.prefix || ''}${phoneInfo.number || ''}`
          : '';
      const title = String(ad.title || '').trim();
      return {
        id: String(ad.id),
        title,
        price: Number(ad.price),
        currency: String(ad.currency || ''),
        location: [municipality(ad.municipalityId), province(ad.provinceId)]
          .filter(Boolean)
          .join(', '),
        phone,
        imageUrl: ad.mainImage?.gcsKey ? `./revolico/${type}/${String(ad.id)}.jpg` : null,
        ...(type === 'VACACIONAL' ? { vacation: true, ...vacationFlags(title) } : {}),
      } satisfies FeedAd;
    })
    .filter((ad) => ad.title && Number.isFinite(ad.price) && ad.price > 0 && ad.phone)
    .slice(0, MAX_ITEMS);
}

async function fetchLive(type: FeedType): Promise<FeedAd[]> {
  const response = await fetch(feedConfig[type].url, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'es-ES,es;q=0.9',
    },
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error(`Revolico respondió ${response.status}`);
  return parseNextData(await response.text(), type);
}

async function getFeed(type: FeedType): Promise<FeedResponse> {
  // La instantánea la genera scripts/refresh-revolico.cjs con anuncios y fotos reales.
  // Se sirve primero para que la web use exactamente el mismo contenido que Pages y el APK.
  const snapshot = await readSnapshot(type).catch(() => null);
  if (snapshot) {
    const cached = cache.get(type);
    if (!cached || cached.fetchedAt !== snapshot.fetchedAt) cache.set(type, snapshot);
    return snapshot;
  }

  const cached = cache.get(type);
  if (cached) return cached;

  try {
    const items = await fetchLive(type);
    const result: FeedResponse = {
      landlordType: type,
      sourceUrl: feedConfig[type].url,
      fetchedAt: new Date().toISOString(),
      live: true,
      items,
    };
    cache.set(type, result);
    return result;
  } catch (error) {
    console.warn(`[Revolico] No hay instantánea ni acceso a Revolico para ${type}:`, (error as Error).message);
    return {
      landlordType: type,
      sourceUrl: feedConfig[type].url,
      fetchedAt: new Date().toISOString(),
      live: false,
      items: [],
    };
  }
}

router.get(
  '/revolico',
  wrap(async (req, res) => {
    const parsed = z.enum(['MONEDA_NACIONAL', 'DIVISA', 'VACACIONAL']).safeParse(req.query.landlordType);
    const type: FeedType = parsed.success ? parsed.data : 'DIVISA';
    res.json(await getFeed(type));
  }),
);

export default router;
