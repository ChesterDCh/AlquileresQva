import type { FeedAd, FeedResponse, LandlordType } from '../types';

/**
 * Lectura directa de Revolico desde el navegador/WebView.
 * En la WebView de Android (file:// con acceso universal) no hay CORS, así que
 * la app puede descargar los anuncios nuevos sin pasar por la API.
 */
const FEED_URLS: Record<LandlordType, string> = {
  MONEDA_NACIONAL:
    'https://www.revolico.com/search?category=inmobiliaria&subcategory=inmobiliaria-alquiler-a-cubanos',
  DIVISA:
    'https://www.revolico.com/search?category=inmobiliaria&subcategory=inmobiliaria-alquiler-a-extranjeros',
  VACACIONAL:
    'https://www.revolico.com/search?category=inmobiliaria&subcategory=inmobiliaria-alquiler-vacacional',
};

export const revolicoSourceUrl = (type: LandlordType): string => FEED_URLS[type];

const BEACH_WORDS = /playa|beach|\bmar\b|marina|costa|varadero|malec[oó]n|litoral/i;
const POOL_WORDS = /piscina|pool|alberca/i;

function parseNextData(html: string, type: LandlordType): FeedAd[] {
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
    .filter(Boolean)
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
        imageUrl: ad.mainImage?.gcsKey
          ? `https://pic.revolico.com/${ad.mainImage.gcsKey}_item_photo_desktop.jpg`
          : null,
        ...(type === 'VACACIONAL'
          ? { vacation: true, beach: BEACH_WORDS.test(title), pool: POOL_WORDS.test(title) }
          : {}),
      } satisfies FeedAd;
    })
    .filter((ad) => ad.title && Number.isFinite(ad.price) && ad.price > 0 && ad.phone)
    .slice(0, 24);
}

export async function fetchRevolicoFeed(type: LandlordType): Promise<FeedResponse | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(FEED_URLS[type], {
      headers: { Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' },
      signal: controller.signal,
      cache: 'no-store',
    });
    if (!response.ok) return null;
    const items = parseNextData(await response.text(), type);
    if (!items.length) return null;
    return {
      landlordType: type,
      sourceUrl: FEED_URLS[type],
      fetchedAt: new Date().toISOString(),
      live: true,
      items,
    };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}
