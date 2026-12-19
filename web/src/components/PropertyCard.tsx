import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BedDouble, Clock3, Eye, EyeOff, Heart, House, MapPin, Palmtree, Pencil, Trash2 } from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../auth';
import { formatDate, formatPrice, formatRelativeTime, rentalTypeLabel, typeLabel } from '../utils';
import type { Property } from '../types';

export function PropertyCard({
  property,
  onChanged,
  showStatus = false,
  showViewStatus = false,
  onAdminEdit,
  onAdminDelete,
}: {
  property: Property;
  onChanged?: () => void;
  showStatus?: boolean;
  showViewStatus?: boolean;
  onAdminEdit?: (property: Property) => void;
  onAdminDelete?: (property: Property) => void;
}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [favorite, setFavorite] = useState(Boolean(property.favorite));
  const [busy, setBusy] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const images = property.imageUrls?.length
    ? property.imageUrls
    : property.imageUrl
      ? [property.imageUrl]
      : [];
  const national = property.landlordType === 'MONEDA_NACIONAL';
  const vacation = property.landlordType === 'VACACIONAL';
  const propertyStatus =
    property.status || (property.available ? 'DISPONIBLE' : 'OCUPADA');
  const statusClass =
    propertyStatus === 'DISPONIBLE'
      ? 'available'
      : propertyStatus === 'RESERVADA'
        ? 'reserved'
        : 'occupied';
  const statusLabel =
    propertyStatus === 'DISPONIBLE'
      ? 'Disponible'
      : propertyStatus === 'RESERVADA'
        ? 'Reservada'
        : propertyStatus === 'RECHAZADA'
          ? 'Rechazada'
          : 'Ocupado';
  const publishedLabel = formatRelativeTime(property.createdAt);
  const viewLabel =
    property.viewStatus === 'VISTO_RECIENTEMENTE'
      ? 'Visto recientemente'
      : property.viewStatus === 'VISTO'
        ? 'Visto'
        : 'No visto';
  const viewClass = property.viewStatus === 'NO_VISTO' || !property.viewStatus ? 'unseen' : 'seen';
  const canAdminAct = user?.role === 'ADMIN' && Boolean(onAdminEdit || onAdminDelete);
  const deleteBlocked = Boolean(property.adminPolicy && !property.adminPolicy.canDelete);
  const adminActions = canAdminAct ? (
    <div className="admin-card-actions">
      {onAdminEdit && (
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onAdminEdit(property);
          }}
        >
          <Pencil size={14} /> Editar
        </button>
      )}
      {onAdminDelete && (
        <button
          type="button"
          className={`btn btn-ghost btn-sm admin-delete-action${deleteBlocked ? ' is-blocked' : ''}`}
          title={property.adminPolicy?.reason || 'Eliminar publicación de la página principal'}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onAdminDelete(property);
          }}
        >
          <Trash2 size={14} /> Eliminar
        </button>
      )}
    </div>
  ) : null;

  useEffect(() => setFavorite(Boolean(property.favorite)), [property.favorite]);
  useEffect(() => {
    setActiveIndex(0);
    setImageError(false);
  }, [property.id]);

  async function toggleFavorite(event: React.MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (!user) {
      navigate('/acceso');
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      const data = await api<{ favorite: boolean }>(`/properties/${property.id}/favorites`, {
        method: 'POST',
      });
      setFavorite(data.favorite);
      onChanged?.();
    } catch {
      // Si falla, mantenemos el estado anterior.
    } finally {
      setBusy(false);
    }
  }

  const meta = (
    <div className="card-meta">
      <span className="card-date" title={formatDate(property.createdAt)}>
        <Clock3 size={13} /> {publishedLabel}
      </span>
      {showViewStatus && (
        <span className={`view-status ${viewClass}`}>
          {viewClass === 'unseen' ? <EyeOff size={13} /> : <Eye size={13} />} {viewLabel}
        </span>
      )}
    </div>
  );

  // Sin fotos: vista de lista reducida, agrupada dentro de su tipo de arrendador.
  if (images.length === 0) {
    return (
      <article className={`property-card compact-card${national ? ' cup-card' : ''}`}>
        <Link to={`/propiedad/${property.id}`} className="compact-inner">
          <div className="card-price">{formatPrice(property.price, property.currency || 'CUP')}</div>
          <span className="card-title">{property.title}</span>
          {meta}
          {showStatus && <span className={`property-status ${statusClass}`}>{statusLabel}</span>}
        </Link>
        {adminActions}
      </article>
    );
  }

  return (
    <article className={`property-card${national ? ' cup-card' : ''}`}>
      <Link to={`/propiedad/${property.id}`} className="card-media">
        {!imageError ? (
          <img
            src={images[activeIndex]}
            alt={property.title}
            loading="lazy"
            onError={() => setImageError(true)}
          />
        ) : (
          <div className="card-media-fallback">
            <House size={42} />
          </div>
        )}
        <span className="card-type">{typeLabel[property.type]}</span>
        {vacation ? (
          <span className="card-type vacation-type">Renta vacacional</span>
        ) : (
          property.rentalType && (
            <span className="card-type rental-type">{rentalTypeLabel[property.rentalType]}</span>
          )
        )}
        {showStatus && <span className={`property-status ${statusClass}`}>{statusLabel}</span>}
        <button
          className={`favorite-btn ${favorite ? 'is-active' : ''}`}
          onClick={toggleFavorite}
          aria-label={favorite ? 'Quitar de favoritos' : 'Guardar en favoritos'}
          title={favorite ? 'Quitar de favoritos' : 'Guardar en favoritos'}
        >
          <Heart size={19} fill={favorite ? 'currentColor' : 'none'} />
        </button>
      </Link>

      {images.length > 1 && (
        <div className="card-thumbnails" aria-label="Fotos de la propiedad">
          {images.map((url, index) => (
            <button
              type="button"
              key={url}
              className={index === activeIndex ? 'active' : ''}
              onClick={() => {
                setActiveIndex(index);
                setImageError(false);
              }}
              aria-label={`Ver foto ${index + 1}`}
            >
              <img src={url} alt="" />
            </button>
          ))}
        </div>
      )}

      <div className={`card-description ${vacation ? 'vacation' : national ? 'national' : 'divisa'}`}>
        <span className="description-label">
          {vacation ? 'Renta Vacacional' : national ? 'Arrendamiento Nacional' : 'Arrendado Divisa'}
        </span>
        <p>{property.description}</p>
      </div>

      <div className="card-body">
        <div className="card-price">{formatPrice(property.price, property.currency || 'CUP')}</div>
        <Link to={`/propiedad/${property.id}`} className="card-title">
          {property.title}
        </Link>
        <div className="card-location">
          <MapPin size={14} /> {property.city} · {property.address}
        </div>
        {meta}
        <div className="card-features">
          <span><BedDouble size={15} /> {property.bedrooms} cuartos</span>
        </div>
      </div>
      {adminActions}
    </article>
  );
}
