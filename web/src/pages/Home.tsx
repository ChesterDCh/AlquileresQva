import { useEffect, useState, type FormEvent } from 'react';
import { Search, SlidersHorizontal } from 'lucide-react';
import { api, buildQuery } from '../api';
import { AdminPropertyModal } from '../components/AdminPropertyModal';
import { PropertyCard } from '../components/PropertyCard';
import { RevolicoFeed } from '../components/RevolicoFeed';
import { CACHE_KEYS, readCache } from '../lib/publicCache';
import { useAuth } from '../auth';
import type { LandlordType, Paginated, Property, PropertyType, RentalType, VacationKind } from '../types';
import { cubanProvinces, isVacationKind } from '../constants';
import { asset } from '../assets';

interface Filters {
  q: string;
  city: string;
  type: '' | PropertyType;
  minPrice: string;
  maxPrice: string;
  rentalType: '' | RentalType | VacationKind;
  landlordType: '' | LandlordType;
  sort: 'newest' | 'price_asc' | 'price_desc';
}

const initialFilters: Filters = {
  q: '',
  city: '',
  type: '',
  minPrice: '',
  maxPrice: '',
  rentalType: '',
  landlordType: '',
  sort: 'newest',
};

const BEACH_WORDS = /playa|beach|\bmar\b|marina|costa|varadero|malec[oó]n|litoral/i;
const POOL_WORDS = /piscina|pool|alberca/i;

/** Coincidencia por palabras del título/descripción para las rentas vacacionales. */
function matchesVacation(text: string, kind: VacationKind): boolean {
  return kind === 'PLAYA' ? BEACH_WORDS.test(text) : POOL_WORDS.test(text);
}

export function Home() {
  const { user } = useAuth();
  const isLandlord = user?.role === 'ARRENDADOR';
  const [maintenance, setMaintenance] = useState(false);
  useEffect(() => {
    const check = () => {
      try {
        const raw = localStorage.getItem('rentafacil_maintenance');
        const parsed = raw ? JSON.parse(raw) : null;
        setMaintenance(Boolean(parsed?.active));
      } catch {
        setMaintenance(false);
      }
    };
    check();
    const handler = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      setMaintenance(Boolean(detail?.active));
    };
    window.addEventListener('rentafacil-maintenance', handler);
    const interval = window.setInterval(check, 4000);
    return () => {
      window.removeEventListener('rentafacil-maintenance', handler);
      window.clearInterval(interval);
    };
  }, []);
  const [filters, setFilters] = useState<Filters>(initialFilters);
  const vacationKind: '' | VacationKind = isVacationKind(filters.rentalType) ? filters.rentalType : '';
  const [items, setItems] = useState<Property[]>(
    () => readCache<Paginated<Property>>(CACHE_KEYS.properties)?.items ?? [],
  );
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reloadTick, setReloadTick] = useState(0);
  const [landlordContract, setLandlordContract] = useState<{
    active: boolean;
    landlordName: string | null;
    landlordType?: LandlordType | null;
    siteHasProperties: boolean;
  } | null>(null);
  const [adminTarget, setAdminTarget] = useState<{
    property: Property;
    mode: 'edit' | 'delete';
  } | null>(null);

  // La caché se actualiza al pulsar botones; al terminar, recarga el listado.
  useEffect(() => {
    const onCache = () => setReloadTick((value) => value + 1);
    window.addEventListener('alquileresqva-cache-updated', onCache);
    return () => window.removeEventListener('alquileresqva-cache-updated', onCache);
  }, []);

  useEffect(() => {
    let alive = true;
    const loadContract = () => {
      api<{
        active: boolean;
        landlordName: string | null;
        landlordType?: LandlordType | null;
        siteHasProperties: boolean;
      }>('/site/landlord-contract')
        .then((data) => {
          if (alive) setLandlordContract(data);
        })
        .catch(() => {
          if (alive) setLandlordContract(null);
        });
    };
    loadContract();
    const onFocus = () => loadContract();
    window.addEventListener('focus', onFocus);
    const interval = window.setInterval(loadContract, 20_000);
    return () => {
      alive = false;
      window.removeEventListener('focus', onFocus);
      window.clearInterval(interval);
    };
  }, [reloadTick]);

  const showAuthorized = Boolean(landlordContract?.active && !landlordContract?.siteHasProperties);
  const authorizedImage =
    landlordContract?.landlordType === 'MONEDA_NACIONAL'
      ? 'brand/arrendador-moneda-nacional.jpg'
      : 'logo-arrendador-divisa.jpg';

  // El modo blanco y negro también alcanza la cabecera y el pie de página.
  useEffect(() => {
    document.body.classList.toggle('authorized-bw', showAuthorized);
    return () => document.body.classList.remove('authorized-bw');
  }, [showAuthorized]);

  function update<K extends keyof Filters>(key: K, value: Filters[K]) {
    setFilters((current) => ({ ...current, [key]: value }));
    setPage(1);
  }

  function sortProperties(
    items: Property[],
    sort: Filters['sort'],
    favoritesFirst: boolean,
  ): Property[] {
    const hasImage = (property: Property) =>
      Boolean(property.imageUrls?.length || property.imageUrl);
    const bucket = (property: Property) => {
      if (property.landlordType !== 'MONEDA_NACIONAL') return 3;
      if (property.currency === 'CUP') return 0;
      if (property.currency === 'USD') return 1;
      return 2;
    };

    return [...items].sort((a, b) => {
      const bucketOrder = bucket(a) - bucket(b);
      if (bucketOrder !== 0) return bucketOrder;

      const imageOrder = Number(hasImage(b)) - Number(hasImage(a));
      if (imageOrder !== 0) return imageOrder;

      if (favoritesFirst) {
        const favoriteOrder = Number(Boolean(b.favorite)) - Number(Boolean(a.favorite));
        if (favoriteOrder !== 0) return favoriteOrder;
      }

      if (sort === 'price_asc') return a.price - b.price;
      if (sort === 'price_desc') return b.price - a.price;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }

  function filterOwnProperties(items: Property[]): Property[] {
    const q = filters.q.trim().toLowerCase();
    const city = filters.city.trim().toLowerCase();
    const filtered = items.filter((property) => {
      if (
        q &&
        ![property.title, property.city, property.address].some((value) =>
          value.toLowerCase().includes(q),
        )
      ) {
        return false;
      }
      if (city && !property.city.toLowerCase().includes(city)) return false;
      if (filters.type && property.type !== filters.type) return false;
      if (vacationKind) {
        if (property.landlordType !== 'VACACIONAL') return false;
        if (!matchesVacation(`${property.title} ${property.description}`, vacationKind)) return false;
      } else if (filters.rentalType && property.rentalType !== filters.rentalType) {
        return false;
      }
      if (filters.landlordType && property.landlordType !== filters.landlordType) return false;
      if (filters.minPrice && property.price < Number(filters.minPrice)) return false;
      if (filters.maxPrice && property.price > Number(filters.maxPrice)) return false;
      return true;
    });

    return filtered;
  }

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');

    const timer = window.setTimeout(() => {
      if (isLandlord) {
        api<{ items: Property[] }>('/properties/mine')
          .then((data) => {
            if (!active) return;
            const own = sortProperties(
              filterOwnProperties(data.items),
              filters.sort,
              user?.role === 'INQUILINO',
            );
            setItems(own);
            setTotal(own.length);
            setTotalPages(1);
          })
          .catch((err: Error) => {
            if (active) setError(err.message);
          })
          .finally(() => {
            if (active) setLoading(false);
          });
        return;
      }

      const query = buildQuery({
        q: filters.q,
        city: filters.city,
        type: filters.type || undefined,
        minPrice: filters.minPrice ? Number(filters.minPrice) : undefined,
        maxPrice: filters.maxPrice ? Number(filters.maxPrice) : undefined,
        rentalType: vacationKind ? undefined : filters.rentalType || undefined,
        landlordType: filters.landlordType || undefined,
        sort: filters.sort,
        page,
        limit: 12,
      });

      api<Paginated<Property>>(`/properties${query}`)
        .then((data) => {
          if (!active) return;
          const vacationFiltered = vacationKind
            ? data.items.filter(
                (property) =>
                  property.landlordType === 'VACACIONAL' &&
                  matchesVacation(`${property.title} ${property.description}`, vacationKind),
              )
            : data.items;
          const ordered = sortProperties(
            vacationFiltered,
            filters.sort,
            user?.role === 'INQUILINO',
          );
          setItems((current) => (page === 1 ? ordered : [...current, ...ordered]));
          setTotal(data.total);
          setTotalPages(data.totalPages);
        })
        .catch((err: Error) => {
          if (!active) return;
          const cached = readCache<Paginated<Property>>(CACHE_KEYS.properties);
          if (cached && page === 1) {
            setItems(cached.items);
            setTotal(cached.total);
            setTotalPages(cached.totalPages);
          }
          setError(err.message);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 180);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [filters, page, isLandlord, user?.id, user?.role, reloadTick]);

  function handleSearch(event: FormEvent) {
    event.preventDefault();
    setPage(1);
  }

  const feedType: LandlordType =
    filters.landlordType === 'MONEDA_NACIONAL'
      ? 'MONEDA_NACIONAL'
      : filters.landlordType === 'VACACIONAL'
        ? 'VACACIONAL'
        : 'DIVISA';

  return (
    <>
      {maintenance && (
        <div className="maintenance-banner" role="alert">
          <strong>SITIO EN MANTENIMIENTO</strong> — El sitio se está actualizando. Vuelve en unos minutos.
        </div>
      )}
      {showAuthorized && (
        <div className="authorized-backdrop" aria-hidden="true">
          <img src={asset(authorizedImage)} alt="" />
        </div>
      )}
      <div className={showAuthorized ? 'site-grayscale' : undefined}>
      <section className="hero">
        <div className="container hero-grid">
          <div className="hero-copy">
            <div className="hero-flag">
              <img src={asset('cuba-flag.svg')} alt="Bandera cubana" />
              <span>AlquileresQva · Cuba</span>
            </div>
            <span className="eyebrow">Casas y apartamentos en renta</span>
            <h1>Encuentra el lugar <em>donde quieres vivir</em></h1>
            <p>
              Explora propiedades verificadas, compara precios y envía tu solicitud en minutos.
              Sin llamadas interminables ni visitas a ciegas.
            </p>
            <div className="hero-points">
              <span>✓ Opciones para cada presupuesto</span>
              <span>✓ Contacto directo con arrendadores</span>
            </div>
          </div>

          <form className="search-panel" onSubmit={handleSearch}>
            <div className="search-panel-title">
              <Search size={18} /> Busca tu próximo hogar
            </div>
            <label>
              <span>¿Dónde quieres vivir?</span>
              <select value={filters.q} onChange={(e) => update('q', e.target.value)}>
                <option value="">Todas las provincias</option>
                {cubanProvinces.map((province) => (
                  <option key={province} value={province}>{province}</option>
                ))}
              </select>
            </label>
            <div className="search-row">
              <label>
                <span>Tipo</span>
                <select
                  value={filters.type}
                  onChange={(e) => update('type', e.target.value as Filters['type'])}
                >
                  <option value="">Todos</option>
                  <option value="APARTMENT">Apartamento</option>
                  <option value="HOUSE">Casa</option>
                </select>
              </label>
              <label>
                <span>Precio máx.</span>
                <input
                  type="number"
                  min={0}
                  value={filters.maxPrice}
                  onChange={(e) => update('maxPrice', e.target.value)}
                  placeholder="Sin límite"
                />
              </label>
            </div>
            <button className="btn btn-primary btn-block" type="submit">
              <Search size={17} /> Buscar propiedades
            </button>
          </form>
        </div>
      </section>

      {!isLandlord && <RevolicoFeed landlordType={feedType} vacationFilter={vacationKind} />}

      <section className="container section">
        <div className="section-heading">
          <div>
            <h2>{isLandlord ? 'Mis publicaciones' : 'Propiedades disponibles'}</h2>
            <p className="muted">
              {isLandlord
                ? `Solo tus propiedades · ${total} ${total === 1 ? 'publicación' : 'publicaciones'}`
                : user?.role === 'INQUILINO'
                  ? `${total} ${total === 1 ? 'resultado' : 'resultados'} · Arrendador Moneda Nacional CUP primero`
                  : `${total} ${total === 1 ? 'resultado' : 'resultados'}`}
            </p>
          </div>
          <div className="filter-icon" title="Filtros">
            <SlidersHorizontal size={18} /> Filtros
          </div>
        </div>

        <div className="filter-bar">
          <select
            aria-label="Provincia"
            value={filters.city}
            onChange={(e) => update('city', e.target.value)}
          >
            <option value="">Todas las provincias</option>
            {cubanProvinces.map((province) => (
              <option key={province} value={province}>{province}</option>
            ))}
          </select>
          <select
            aria-label="Tipo de propiedad"
            value={filters.type}
            onChange={(e) => update('type', e.target.value as Filters['type'])}
          >
            <option value="">Todos los tipos</option>
            <option value="APARTMENT">Apartamentos</option>
            <option value="HOUSE">Casas</option>
          </select>
          <input
            aria-label="Precio mínimo"
            type="number"
            min={0}
            value={filters.minPrice}
            onChange={(e) => update('minPrice', e.target.value)}
            placeholder="Precio mín."
          />
          <input
            aria-label="Precio máximo"
            type="number"
            min={0}
            value={filters.maxPrice}
            onChange={(e) => update('maxPrice', e.target.value)}
            placeholder="Precio máx."
          />
          <select
            aria-label="Tipo de renta"
            value={filters.rentalType}
            onChange={(e) => update('rentalType', e.target.value as Filters['rentalType'])}
          >
            <option value="">Tipo de renta</option>
            <option value="HOURLY">Por hora</option>
            <option value="DAILY">Por días</option>
            <option value="MONTHS">Por meses</option>
            <option value="INDEFINITE">Tiempo indefinido</option>
            <option value="PLAYA">Casa en la Playa</option>
            <option value="PISCINA">Casa con Piscina</option>
          </select>
          <button
            className={`landlord-chip${filters.landlordType === 'DIVISA' ? ' active' : ''}`}
            onClick={() => update('landlordType', filters.landlordType === 'DIVISA' ? '' : 'DIVISA')}
          >
            Arrendador Divisa
          </button>
          <button
            className={`landlord-chip national${filters.landlordType === 'MONEDA_NACIONAL' ? ' active' : ''}`}
            onClick={() =>
              update('landlordType', filters.landlordType === 'MONEDA_NACIONAL' ? '' : 'MONEDA_NACIONAL')
            }
          >
            Arrendador Moneda Nacional
          </button>
          <button
            className={`landlord-chip vacation${filters.landlordType === 'VACACIONAL' ? ' active' : ''}`}
            onClick={() =>
              update('landlordType', filters.landlordType === 'VACACIONAL' ? '' : 'VACACIONAL')
            }
          >
            Arrendador Vacacional
          </button>
          <select
            aria-label="Ordenar"
            value={filters.sort}
            onChange={(e) => update('sort', e.target.value as Filters['sort'])}
          >
            <option value="newest">Más recientes</option>
            <option value="price_asc">Precio: menor a mayor</option>
            <option value="price_desc">Precio: mayor a menor</option>
          </select>
          {(filters.q || filters.city || filters.type || filters.minPrice || filters.maxPrice || filters.rentalType || filters.landlordType) && (
            <button className="btn btn-ghost btn-sm" onClick={() => { setFilters(initialFilters); setPage(1); }}>
              Limpiar
            </button>
          )}
        </div>

        {notice && <div className="alert alert-success">{notice}</div>}
        {error && <div className="alert alert-error">{error}</div>}

        {loading && items.length === 0 ? (
          <div className="property-grid">
            {Array.from({ length: 6 }).map((_, index) => (
              <div key={index} className="property-card skeleton-card">
                <div className="skeleton skeleton-media" />
                <div className="skeleton skeleton-line" />
                <div className="skeleton skeleton-line short" />
                <div className="skeleton skeleton-line tiny" />
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="empty-state">
            <h3>{isLandlord ? 'Aún no tienes publicaciones' : 'No encontramos propiedades'}</h3>
            <p>
              {isLandlord
                ? 'Publica tu primera propiedad desde el Panel de control.'
                : 'Prueba con otros filtros o busca en otra provincia.'}
            </p>
            <button className="btn btn-outline" onClick={() => { setFilters(initialFilters); setPage(1); }}>
              Ver todas las propiedades
            </button>
          </div>
        ) : (
          <>
            <div className="property-grid">
              {items.map((property) => (
                <PropertyCard
                  key={property.id}
                  property={property}
                  showStatus={isLandlord || user?.role === 'ADMIN'}
                  showViewStatus={user?.role === 'INQUILINO'}
                  onAdminEdit={
                    user?.role === 'ADMIN'
                      ? (target) => setAdminTarget({ property: target, mode: 'edit' })
                      : undefined
                  }
                  onAdminDelete={
                    user?.role === 'ADMIN'
                      ? (target) => setAdminTarget({ property: target, mode: 'delete' })
                      : undefined
                  }
                />
              ))}
            </div>
            {page < totalPages && (
              <div className="load-more">
                <button
                  className="btn btn-outline"
                  disabled={loading}
                  onClick={() => setPage((current) => current + 1)}
                >
                  {loading ? 'Cargando…' : 'Ver más propiedades'}
                </button>
              </div>
            )}
          </>
        )}
      </section>

      {adminTarget && (
        <AdminPropertyModal
          property={adminTarget.property}
          mode={adminTarget.mode}
          onClose={() => setAdminTarget(null)}
          onSaved={(message) => {
            setNotice(message);
            setError('');
            setReloadTick((value) => value + 1);
          }}
        />
      )}
      </div>
    </>
  );
}
