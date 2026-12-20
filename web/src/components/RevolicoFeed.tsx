import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, MapPin, Palmtree, Phone, Waves } from 'lucide-react';
import { api } from '../api';
import { vacationKinds } from '../constants';
import { CACHE_KEYS, readCache } from '../lib/publicCache';
import type { FeedAd, FeedResponse, LandlordType, VacationKind } from '../types';

interface Props {
  /** Vacío = Todos los arrendadores: se muestran destacados de los tres tipos. */
  landlordType: LandlordType | '';
  /** Filtro compartido con la barra de filtros de la página principal. */
  vacationFilter?: '' | VacationKind;
}

interface FeedItem extends FeedAd {
  source: LandlordType;
  featured?: boolean;
}

/** Cantidad de anuncios destacados que aporta cada tipo de arrendador. */
const FEATURED_PER_TYPE = 2;

const BEACH_WORDS = /playa|beach|\bmar\b|marina|costa|varadero|malec[oó]n|litoral/i;
const POOL_WORDS = /piscina|pool|alberca/i;

const money = (value: number) =>
  new Intl.NumberFormat('es-MX', { maximumFractionDigits: 0 }).format(value);

function withVacationFlags(ad: FeedAd, source: LandlordType): FeedItem {
  const vacation = source === 'VACACIONAL' || Boolean(ad.vacation);
  if (!vacation) return { ...ad, source };
  const title = ad.title || '';
  return {
    ...ad,
    source,
    vacation: true,
    beach: BEACH_WORDS.test(title),
    pool: POOL_WORDS.test(title),
  };
}

/** Une los anuncios nacionales con los vacacionales intercalando uno de cada dos. */
function mergeFeeds(feeds: FeedResponse[]): FeedItem[] {
  if (!feeds.length) return [];
  const [primary, ...rest] = feeds;
  const primaryItems = (primary.items || []).map((ad) => withVacationFlags(ad, primary.landlordType));
  const extras = rest.flatMap((feed) =>
    (feed.items || []).map((ad) => withVacationFlags(ad, feed.landlordType)),
  );

  const seen = new Set<string>();
  const merged: FeedItem[] = [];
  const push = (item: FeedItem) => {
    const key = `${item.source}:${item.id}`;
    if (seen.has(key)) return;
    seen.add(key);
    merged.push(item);
  };

  let extraIndex = 0;
  primaryItems.forEach((item, index) => {
    push(item);
    if ((index + 1) % 2 === 0 && extraIndex < extras.length) push(extras[extraIndex++]);
  });
  while (extraIndex < extras.length) push(extras[extraIndex++]);
  return merged;
}

function cacheFeeds(types: LandlordType[]): FeedResponse[] {
  return types
    .map((type) => readCache<FeedResponse>(CACHE_KEYS.feed(type)))
    .filter((feed): feed is FeedResponse => Boolean(feed));
}

function feedTypesFor(landlordType: LandlordType | ''): LandlordType[] {
  // Sin filtro se combinan los tres tipos de anuncios.
  if (!landlordType) return ['DIVISA', 'MONEDA_NACIONAL', 'VACACIONAL'];
  // La renta vacacional se muestra junto a los alquileres nacionales.
  return landlordType === 'MONEDA_NACIONAL' ? ['MONEDA_NACIONAL', 'VACACIONAL'] : [landlordType];
}

/** Elige hasta dos anuncios destacados de cada tipo, conservando el orden mezclado. */
function pickFeatured(items: FeedItem[]): FeedItem[] {
  const counts: Partial<Record<LandlordType, number>> = {};
  const featured: FeedItem[] = [];
  for (const item of items) {
    const count = counts[item.source] || 0;
    if (count >= FEATURED_PER_TYPE) continue;
    counts[item.source] = count + 1;
    featured.push({ ...item, featured: true });
  }
  return featured;
}

export function RevolicoFeed({ landlordType, vacationFilter = '' }: Props) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [feeds, setFeeds] = useState<FeedResponse[]>(() => cacheFeeds(feedTypesFor(landlordType)));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [kind, setKind] = useState<'' | VacationKind>(vacationFilter);

  useEffect(() => {
    setKind(vacationFilter);
  }, [vacationFilter]);

  useEffect(() => {
    let active = true;
    const types = feedTypesFor(landlordType);

    const load = () => {
      const cached = cacheFeeds(types);
      if (cached.length) setFeeds(cached);
      setLoading(true);
      setError('');

      Promise.allSettled(
        types.map((type) => api<FeedResponse>(`/feeds/revolico?landlordType=${type}`)),
      )
        .then((results) => {
          if (!active) return;
          const loaded = results
            .filter((result): result is PromiseFulfilledResult<FeedResponse> => result.status === 'fulfilled')
            .map((result) => result.value);
          if (loaded.length) {
            setFeeds(loaded);
            return;
          }
          const reason = results.find((result) => result.status === 'rejected') as
            | PromiseRejectedResult
            | undefined;
          setError(reason?.reason?.message || 'No se pudieron cargar los anuncios de Revolico');
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    };

    load();
    const onCache = () => {
      const cached = cacheFeeds(types);
      if (cached.length && active) setFeeds(cached);
    };
    // El carrusel se actualiza cada vez que la página vuelve a mostrarse.
    const onVisible = () => {
      if (document.visibilityState === 'visible') load();
    };
    window.addEventListener('revolico-feed-updated', load);
    window.addEventListener('alquileresqva-cache-updated', onCache);
    window.addEventListener('pageshow', load);
    window.addEventListener('focus', load);
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      active = false;
      window.removeEventListener('revolico-feed-updated', load);
      window.removeEventListener('alquileresqva-cache-updated', onCache);
      window.removeEventListener('pageshow', load);
      window.removeEventListener('focus', load);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [landlordType]);

  const isAllLandlords = !landlordType;
  const items = useMemo(() => mergeFeeds(feeds), [feeds]);
  const featured = useMemo(
    () => (isAllLandlords ? pickFeatured(items) : []),
    [items, isAllLandlords],
  );
  const baseItems = isAllLandlords ? featured : items;
  const hasVacation = baseItems.some((item) => item.vacation);
  const visible = kind
    ? baseItems.filter((item) => item.vacation && (kind === 'PLAYA' ? item.beach : item.pool))
    : baseItems;

  const isNational = landlordType === 'MONEDA_NACIONAL';
  const isVacation = landlordType === 'VACACIONAL';
  const label = isAllLandlords
    ? 'Todos los arrendadores'
    : isVacation
      ? 'Arrendador Vacacional'
      : isNational
        ? 'Arrendador Moneda Nacional y Vacacional'
        : 'Arrendador Divisa';
  const sourceUrls = Array.from(new Set(feeds.map((feed) => feed.sourceUrl).filter(Boolean)));
  const fetchedAt = feeds
    .map((feed) => feed.fetchedAt)
    .filter(Boolean)
    .sort()
    .pop();

  const scroll = (direction: -1 | 1) => {
    trackRef.current?.scrollBy({ left: direction * 340, behavior: 'smooth' });
  };

  const kindLabel = (ad: FeedItem) =>
    ad.beach && ad.pool
      ? 'Casa en la Playa · Piscina'
      : ad.beach
        ? 'Casa en la Playa'
        : ad.pool
          ? 'Casa con Piscina'
          : '';

  return (
    <section className="container section revolico-section">
      <div className="section-heading revolico-heading">
        <div>
          <span className="eyebrow">Anuncios de Revolico · {label}</span>
          <h2>Otras opciones que podrían interesarte</h2>
          <p className="muted">
            {isAllLandlords
              ? 'Solo los alquileres destacados de Divisa, Moneda Nacional y Vacacional.'
              : isVacation
                ? 'Casas de renta vacacional: en la playa o con piscina.'
                : isNational
                  ? 'Publicaciones de alquiler nacional y vacacional en Revolico.'
                  : 'Publicaciones de alquiler a extranjeros en Revolico.'}
          </p>
        </div>
        <div className="carousel-controls">
          <button type="button" aria-label="Anuncios anteriores" onClick={() => scroll(-1)}>
            <ChevronLeft size={18} />
          </button>
          <button type="button" aria-label="Anuncios siguientes" onClick={() => scroll(1)}>
            <ChevronRight size={18} />
          </button>
        </div>
      </div>

      {hasVacation && (
        <div className="revolico-kind-filter" role="group" aria-label="Tipo de renta vacacional">
          <button
            type="button"
            className={kind === '' ? 'active' : ''}
            onClick={() => setKind('')}
          >
            Todas
          </button>
          {vacationKinds.map((option) => (
            <button
              type="button"
              key={option.value}
              className={`${kind === option.value ? 'active' : ''} vacation`}
              onClick={() => setKind(kind === option.value ? '' : option.value)}
            >
              {option.value === 'PLAYA' ? <Waves size={14} /> : <Palmtree size={14} />}
              {option.label}
            </button>
          ))}
        </div>
      )}

      {error && <div className="alert alert-error">{error}</div>}

      {loading ? (
        <div className="revolico-track">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="revolico-card skeleton-card">
              <div className="skeleton skeleton-media" />
              <div className="skeleton skeleton-line" />
              <div className="skeleton skeleton-line short" />
            </div>
          ))}
        </div>
      ) : (
        <div className="revolico-track" ref={trackRef}>
          {visible.map((ad) => (
            <article
              className={`revolico-card${isNational && ad.source === 'MONEDA_NACIONAL' ? ' cup-card' : ''}${ad.vacation ? ' vacation-card' : ''}${ad.featured ? ' featured-card' : ''}`}
              key={`${ad.source}-${ad.id}`}
            >
              {ad.imageUrl && (
                <img
                  className="revolico-media"
                  src={ad.imageUrl}
                  alt={ad.title}
                  loading="lazy"
                  onError={(event) => {
                    event.currentTarget.style.display = 'none';
                  }}
                />
              )}
              {ad.vacation && (
                <span className="revolico-vacation-badge">
                  <Palmtree size={12} /> Renta vacacional
                </span>
              )}
              <div className="revolico-body">
                {ad.featured && (
                  <span className="revolico-featured-badge">
                    ★ Destacado ·{' '}
                    {ad.source === 'MONEDA_NACIONAL'
                      ? 'Moneda Nacional'
                      : ad.source === 'VACACIONAL'
                        ? 'Vacacional'
                        : 'Divisa'}
                  </span>
                )}
                <div
                  className={`revolico-price ${
                    ad.source === 'MONEDA_NACIONAL' ? 'cup' : 'divisa'
                  }`}
                >
                  {money(ad.price)} <span>{ad.currency || (ad.source === 'MONEDA_NACIONAL' ? 'CUP' : 'USD')}</span>
                </div>
                <h3 className={ad.featured ? 'revolico-featured-title' : undefined} title={ad.title}>
                  {ad.title}
                </h3>
                <p className="revolico-location">
                  <MapPin size={14} /> {ad.location || 'Ubicación no indicada'}
                </p>
                {ad.vacation && (
                  <p className="revolico-vacation-note">
                    {ad.beach ? <Waves size={13} /> : <Palmtree size={13} />}
                    Renta vacacional{kindLabel(ad) ? ` · ${kindLabel(ad)}` : ''}
                  </p>
                )}
                <a className="revolico-phone" href={`tel:${ad.phone.replace(/\s/g, '')}`}>
                  <Phone size={14} /> {ad.phone}
                </a>
              </div>
            </article>
          ))}
        </div>
      )}

      {!loading && visible.length === 0 && (
        <p className="muted">No hay anuncios que coincidan con el filtro seleccionado.</p>
      )}

      <div className="revolico-footer">
        <span>
          {feeds.some((feed) => feed.live === false)
            ? 'Copia de anuncios actualizada'
            : 'Anuncios tomados de Revolico'}
          {fetchedAt ? ` · ${new Date(fetchedAt).toLocaleDateString('es-MX')}` : ''}
        </span>
        {sourceUrls.map((url) => (
          <a key={url} href={url} target="_blank" rel="noreferrer">
            Ver en Revolico →
          </a>
        ))}
      </div>
    </section>
  );
}
