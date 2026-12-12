import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, MapPin, Phone } from 'lucide-react';
import { api } from '../api';
import { CACHE_KEYS, readCache } from '../lib/publicCache';
import type { FeedResponse, LandlordType } from '../types';

interface Props {
  landlordType: LandlordType;
}

const money = (value: number) =>
  new Intl.NumberFormat('es-MX', { maximumFractionDigits: 0 }).format(value);

export function RevolicoFeed({ landlordType }: Props) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [feed, setFeed] = useState<FeedResponse | null>(
    () => readCache<FeedResponse>(CACHE_KEYS.feed(landlordType)),
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    const load = () => {
      setLoading(true);
      setError('');

      api<FeedResponse>(`/feeds/revolico?landlordType=${landlordType}`)
        .then((data) => {
          if (active) setFeed(data);
        })
        .catch((err: Error) => {
          if (!active) return;
          const cached = readCache<FeedResponse>(CACHE_KEYS.feed(landlordType));
          if (cached) setFeed(cached);
          else setError(err.message);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    };

    load();
    const onCache = () => {
      const cached = readCache<FeedResponse>(CACHE_KEYS.feed(landlordType));
      if (cached && active) setFeed(cached);
    };
    window.addEventListener('revolico-feed-updated', load);
    window.addEventListener('alquileresqva-cache-updated', onCache);

    return () => {
      active = false;
      window.removeEventListener('revolico-feed-updated', load);
      window.removeEventListener('alquileresqva-cache-updated', onCache);
    };
  }, [landlordType]);

  const isNational = landlordType === 'MONEDA_NACIONAL';
  const label = isNational ? 'Arrendador Moneda Nacional' : 'Arrendador Divisa';
  const scroll = (direction: -1 | 1) => {
    trackRef.current?.scrollBy({ left: direction * 340, behavior: 'smooth' });
  };

  return (
    <section className="container section revolico-section">
      <div className="section-heading revolico-heading">
        <div>
          <span className="eyebrow">Anuncios de Revolico · {label}</span>
          <h2>Otras opciones que podrían interesarte</h2>
          <p className="muted">
            Publicaciones de {isNational ? 'alquiler a cubanos' : 'alquiler a extranjeros'} en Revolico.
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
          {feed?.items.map((ad) => (
            <article className={`revolico-card${isNational ? ' cup-card' : ''}`} key={ad.id}>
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
              <div className="revolico-body">
                <div className={`revolico-price ${isNational ? 'cup' : 'divisa'}`}>
                  {money(ad.price)} <span>{isNational ? 'CUP' : ad.currency || 'USD'}</span>
                </div>
                <h3 title={ad.title}>{ad.title}</h3>
                <p className="revolico-location">
                  <MapPin size={14} /> {ad.location || 'Ubicación no indicada'}
                </p>
                <a className="revolico-phone" href={`tel:${ad.phone.replace(/\s/g, '')}`}>
                  <Phone size={14} /> {ad.phone}
                </a>
              </div>
            </article>
          ))}
        </div>
      )}

      <div className="revolico-footer">
        <span>
          {feed?.live === false ? 'Copia de anuncios actualizada' : 'Anuncios tomados de Revolico'}
          {feed?.fetchedAt ? ` · ${new Date(feed.fetchedAt).toLocaleDateString('es-MX')}` : ''}
        </span>
        {feed?.sourceUrl && (
          <a href={feed.sourceUrl} target="_blank" rel="noreferrer">
            Ver en Revolico ↗
          </a>
        )}
      </div>
    </section>
  );
}
