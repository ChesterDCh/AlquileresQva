import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  BedDouble,
  CalendarDays,
  Camera,
  CheckCircle2,
  CreditCard,
  Heart,
  House,
  MapPin,
  MessageCircle,
  Palmtree,
  Phone,
  Send,
  Wallet,
  X,
} from 'lucide-react';
import { api } from '../api';
import { asset } from '../assets';
import { useAuth } from '../auth';
import {
  formatDate,
  formatPrice,
  formatRelativeTime,
  landlordTypeLabel,
  rentalTypeLabel,
  typeLabel,
} from '../utils';
import type { Property } from '../types';

export function PropertyDetail() {
  const { id } = useParams();
  const { user, completeIdentity } = useAuth();
  const [property, setProperty] = useState<Property | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [favorite, setFavorite] = useState(false);
  const [applied, setApplied] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [activeImage, setActiveImage] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState('');
  const [form, setForm] = useState({ message: '', moveInDate: '' });
  const [identityForm, setIdentityForm] = useState({
    phone: '',
    identityCard: '',
    identityDocumentUrl: '',
  });
  const [identityError, setIdentityError] = useState('');
  const [uploadingIdentity, setUploadingIdentity] = useState(false);
  const [savingIdentity, setSavingIdentity] = useState(false);
  const [reservationOpen, setReservationOpen] = useState(false);
  const [reservationStep, setReservationStep] = useState<1 | 2 | 3>(1);
  const [reservationPassword, setReservationPassword] = useState('');
  const [reservationError, setReservationError] = useState('');
  const [reserving, setReserving] = useState(false);
  const [reservationNotice, setReservationNotice] = useState('');

  const needsIdentity = Boolean(
    user &&
      (!user.identityCard ||
        !user.identityDocumentUrl ||
        !user.phone ||
        user.phone === 'Pendiente'),
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');

    api<Property>(`/properties/${id}`)
      .then((data) => {
        if (!active) return;
        setProperty(data);
        setFavorite(Boolean(data.favorite));
        setApplied(Boolean(data.applied));
        setActiveImage(0);
        setImageError(false);
      })
      .catch((err: Error) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [id, user?.id]);

  // Los inquilinos dejan constancia de la visita para mostrar "Visto recientemente".
  useEffect(() => {
    if (!id || user?.role !== 'INQUILINO' || !property || property.owner.id === user.id) return;

    let active = true;
    api<{ viewedAt: string | null }>(`/properties/${id}/view`, { method: 'POST' })
      .then((data) => {
        if (!active || !data.viewedAt) return;
        setProperty((current) =>
          current ? { ...current, viewedAt: data.viewedAt, viewStatus: 'VISTO_RECIENTEMENTE' } : current,
        );
      })
      .catch(() => {
        // Un fallo del aviso no debe impedir ver la propiedad.
      });

    return () => {
      active = false;
    };
  }, [id, property?.id, property?.owner.id, user?.id, user?.role]);

  useEffect(() => {
    if (!user) return;
    setIdentityForm({
      phone: user.phone && user.phone !== 'Pendiente' ? user.phone : '',
      identityCard: user.identityCard || '',
      identityDocumentUrl: user.identityDocumentUrl || '',
    });
    setIdentityError('');
  }, [user?.id, user?.phone, user?.identityCard, user?.identityDocumentUrl]);

  async function uploadIdentityPhoto(file: File) {
    setIdentityError('');
    if (!file.type.startsWith('image/')) {
      setIdentityError('Selecciona una foto JPG, PNG o WebP.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setIdentityError('La foto debe pesar menos de 8 MB.');
      return;
    }

    setUploadingIdentity(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('No se pudo leer la foto.'));
        reader.readAsDataURL(file);
      });
      const result = await api<{ url: string }>('/uploads/identity', {
        method: 'POST',
        body: JSON.stringify({ dataUrl, fileName: file.name }),
      });
      setIdentityForm((current) => ({ ...current, identityDocumentUrl: result.url }));
    } catch (err) {
      setIdentityError((err as Error).message);
    } finally {
      setUploadingIdentity(false);
    }
  }

  async function saveIdentity(event: FormEvent) {
    event.preventDefault();
    setIdentityError('');
    if (identityForm.phone.trim().length < 8) {
      setIdentityError('Escribe un teléfono válido.');
      return;
    }
    if (!/^\d{11}$/.test(identityForm.identityCard)) {
      setIdentityError('El carnet debe tener 11 números.');
      return;
    }
    if (!identityForm.identityDocumentUrl) {
      setIdentityError('Sube una foto de tu carnet de identidad o pasaporte.');
      return;
    }

    setSavingIdentity(true);
    try {
      await completeIdentity({
        phone: identityForm.phone.trim(),
        identityCard: identityForm.identityCard,
        identityDocumentUrl: identityForm.identityDocumentUrl,
      });
    } catch (err) {
      setIdentityError((err as Error).message);
    } finally {
      setSavingIdentity(false);
    }
  }

  async function toggleFavorite() {
    if (!user) {
      setError('Inicia sesión para guardar propiedades en favoritos.');
      return;
    }
    try {
      const data = await api<{ favorite: boolean }>(`/properties/${id}/favorites`, {
        method: 'POST',
      });
      setFavorite(data.favorite);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function submitApplication(event: FormEvent) {
    event.preventDefault();
    if (needsIdentity) {
      setError('Confirma tu teléfono, carnet y foto antes de enviar la solicitud.');
      return;
    }
    setSubmitting(true);
    setError('');
    setSuccess('');
    try {
      await api(`/applications/property/${id}`, {
        method: 'POST',
        body: JSON.stringify({
          message: form.message,
          moveInDate: form.moveInDate || undefined,
        }),
      });
      setApplied(true);
      setSuccess('¡Solicitud enviada! El arrendador la revisará pronto.');
      setForm({ message: '', moveInDate: '' });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  async function confirmReservation() {
    if (!property) return;
    setReserving(true);
    setReservationError('');
    try {
      const data = await api<{ message: string }>('/applications/reserve', {
        method: 'POST',
        body: JSON.stringify({ propertyId: property.id, password: reservationPassword }),
      });
      setReservationOpen(false);
      setApplied(true);
      setReservationNotice(data.message);
      setReservationPassword('');
    } catch (err) {
      setReservationError((err as Error).message);
    } finally {
      setReserving(false);
    }
  }

  if (loading) {
    return (
      <div className="container section">
        <div className="skeleton skeleton-detail" />
      </div>
    );
  }

  if (error && !property) {
    return (
      <div className="container section">
        <div className="alert alert-error">{error}</div>
        <Link to="/" className="btn btn-outline">Volver al catálogo</Link>
      </div>
    );
  }

  if (!property) return null;

  const isOwner = user?.id === property.owner.id;
  const images = property.imageUrls?.length
    ? property.imageUrls
    : property.imageUrl
      ? [property.imageUrl]
      : [];
  const ownerPhoneDigits = (property.owner.phone || '').replace(/\D/g, '');
  const whatsappUrl = ownerPhoneDigits
    ? `https://wa.me/${ownerPhoneDigits}?text=${encodeURIComponent(property.description)}`
    : '';

  return (
    <div className="container section detail-page">
      <Link to="/" className="back-link">
        <ArrowLeft size={16} /> Volver a las propiedades
      </Link>

      {property.landlordType === 'VACACIONAL' && (
        <div className="vacation-notice">
          <Palmtree size={17} />
          Renta vacacional
          {[
            /playa|beach|\bmar\b|marina|costa|varadero|malec[oó]n|litoral/i.test(
              `${property.title} ${property.description}`,
            )
              ? 'Casa en la Playa'
              : '',
            /piscina|pool|alberca/i.test(`${property.title} ${property.description}`)
              ? 'Casa con Piscina'
              : '',
          ]
            .filter(Boolean)
            .map((kind) => ` · ${kind}`)
            .join('')}
        </div>
      )}

      <div className="detail-grid">
        <div className="detail-main">
          <div className="detail-media">
            {images.length > 0 && !imageError ? (
              <img
                src={images[Math.min(activeImage, images.length - 1)]}
                alt={property.title}
                onError={() => setImageError(true)}
              />
            ) : (
              <div className="card-media-fallback large">
                <House size={64} />
              </div>
            )}
            <span className="card-type">{typeLabel[property.type]}</span>
            {property.rentalType && (
              <span className="card-type rental-type">{rentalTypeLabel[property.rentalType]}</span>
            )}
            <button
              className={`favorite-btn ${favorite ? 'is-active' : ''}`}
              onClick={toggleFavorite}
              title="Guardar en favoritos"
            >
              <Heart size={20} fill={favorite ? 'currentColor' : 'none'} />
            </button>
          </div>

          {images.length > 1 && (
            <div className="detail-thumbnails" aria-label="Fotos de la propiedad">
              {images.map((url, index) => (
                <button
                  type="button"
                  key={url}
                  className={index === activeImage ? 'active' : ''}
                  onClick={() => {
                    setActiveImage(index);
                    setImageError(false);
                  }}
                  aria-label={`Ver foto ${index + 1}`}
                >
                  <img src={url} alt="" />
                </button>
              ))}
            </div>
          )}

          <div className="detail-header">
            <div>
              <h1>{property.title}</h1>
              <p className="detail-address">
                <MapPin size={16} /> {property.address}, {property.city}
              </p>
            </div>
            <div className="detail-price">
              {formatPrice(property.price, property.currency || 'CUP')}
            </div>
          </div>

          <div className="feature-strip">
            <div><BedDouble size={20} /><strong>{property.bedrooms}</strong><span>Cuartos</span></div>
            <div>
              <CalendarDays size={20} />
              <strong title={formatDate(property.createdAt)}>
                {formatRelativeTime(property.createdAt)}
              </strong>
              <span>Publicado</span>
            </div>
          </div>

          <section className="detail-section">
            <h2>Descripción</h2>
            <p className="description">{property.description}</p>
          </section>

          <section className="detail-section">
            <h2>Datos de la propiedad</h2>
            <div className="spec-list">
              <div><span>Tipo</span><strong>{typeLabel[property.type]}</strong></div>
              {property.rentalType && (
                <div><span>Tipo de renta</span><strong>{rentalTypeLabel[property.rentalType]}</strong></div>
              )}
              {property.landlordType && (
                <div><span>Arrendador</span><strong>{landlordTypeLabel[property.landlordType]}</strong></div>
              )}
              <div><span>Precio de Alquiler</span><strong>{formatPrice(property.price, property.currency || 'CUP')}</strong></div>
              <div><span>Provincia</span><strong>{property.city}</strong></div>
              <div><span>Disponibilidad</span><strong>{property.available ? 'Disponible' : 'No disponible'}</strong></div>
            </div>
          </section>
        </div>

        <aside className="detail-aside">
          <div className="owner-card">
            <div className="owner-avatar">{property.owner.name.charAt(0).toUpperCase()}</div>
            <div>
              <span className="muted">Publicado por</span>
              <strong>{property.owner.name}</strong>
            </div>
            {ownerPhoneDigits && (
              <div className="owner-actions">
                <a className="btn btn-outline btn-block btn-sm" href={`tel:${ownerPhoneDigits}`}>
                  <Phone size={15} /> Llamar a {property.owner.phone}
                </a>
                <a
                  className="btn btn-whatsapp btn-block btn-sm"
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <MessageCircle size={15} /> WhatsApp
                </a>
              </div>
            )}
          </div>

          <div className="apply-card">
            {isOwner ? (
              <div className="alert alert-info">
                Esta propiedad es tuya. No puedes enviarte una solicitud a ti mismo.
              </div>
            ) : applied ? (
              <div className="applied-state">
                <CheckCircle2 size={34} />
                <h3>Solicitud enviada</h3>
                <p>Ya aplicaste a esta propiedad. Revisa el estado en tu panel.</p>
                <Link to="/panel?tab=mias" className="btn btn-outline btn-block">
                  Ver mis solicitudes
                </Link>
              </div>
            ) : (
              <>
                <h3>¿Te interesa?</h3>
                <p className="muted">Envía una solicitud al arrendador.</p>
                {!user && (
                  <div className="alert alert-info">
                    <Link to={`/acceso?next=/propiedad/${id}`}>Inicia sesión</Link> para aplicar.
                  </div>
                )}
                {user && needsIdentity && (
                  <form onSubmit={saveIdentity} className="identity-check">
                    <h4>Confirma tu identidad</h4>
                    <p className="muted">
                      Necesitamos tu teléfono, carnet y una foto del documento antes de enviar la solicitud.
                    </p>
                    <label>
                      <span>Teléfono *</span>
                      <input
                        required
                        value={identityForm.phone}
                        onChange={(e) =>
                          setIdentityForm({ ...identityForm, phone: e.target.value })
                        }
                        placeholder="55 1234 5678"
                      />
                    </label>
                    <label>
                      <span>Carnet de identidad (11 números) *</span>
                      <div className="input-icon">
                        <CreditCard size={16} />
                        <input
                          required
                          inputMode="numeric"
                          maxLength={11}
                          value={identityForm.identityCard}
                          onChange={(e) =>
                            setIdentityForm({
                              ...identityForm,
                              identityCard: e.target.value.replace(/\D/g, '').slice(0, 11),
                            })
                          }
                          placeholder="12345678901"
                        />
                      </div>
                    </label>
                    <label className="upload-box">
                      <Camera size={17} />
                      <span>
                        {uploadingIdentity
                          ? 'Subiendo foto…'
                          : identityForm.identityDocumentUrl
                            ? 'Foto confirmada · cambiar'
                            : 'Sube la foto de tu carnet o pasaporte'}
                      </span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) void uploadIdentityPhoto(file);
                        }}
                      />
                    </label>
                    {identityError && <small className="field-error">{identityError}</small>}
                    <button
                      className="btn btn-outline btn-block btn-sm"
                      disabled={savingIdentity || uploadingIdentity}
                    >
                      {savingIdentity ? 'Guardando…' : 'Guardar identidad'}
                    </button>
                  </form>
                )}
                <form onSubmit={submitApplication} className="apply-form">
                  <label>
                    <span>Mensaje</span>
                    <textarea
                      required
                      minLength={10}
                      rows={4}
                      value={form.message}
                      onChange={(e) => setForm({ ...form, message: e.target.value })}
                      placeholder="Cuéntale al arrendador por qué te interesa…"
                    />
                  </label>
                  <label>
                    <span>Fecha de mudanza (opcional)</span>
                    <input
                      type="date"
                      value={form.moveInDate}
                      onChange={(e) => setForm({ ...form, moveInDate: e.target.value })}
                    />
                  </label>
                  {user?.role === 'INQUILINO' && (
                    <button
                      type="button"
                      className="btn btn-outline btn-block reserve-btn"
                      onClick={() => {
                        setReservationStep(1);
                        setReservationPassword('');
                        setReservationError('');
                        setReservationNotice('');
                        setReservationOpen(true);
                      }}
                    >
                      <CalendarDays size={16} /> Reservar Alojamiento
                    </button>
                  )}
                  <button
                    className="btn btn-primary btn-block"
                    disabled={!user || submitting || needsIdentity}
                  >
                    <Send size={16} /> {submitting ? 'Enviando…' : 'Enviar solicitud'}
                  </button>
                </form>
              </>
            )}
            {error && <div className="alert alert-error">{error}</div>}
            {success && <div className="alert alert-success">{success}</div>}
            {reservationNotice && <div className="alert alert-info">{reservationNotice}</div>}
          </div>
        </aside>
      </div>

      {reservationOpen && property && (
        <div className="modal-backdrop" onClick={() => setReservationOpen(false)}>
          <div
            className="reservation-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="reservation-title"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              className="modal-close"
              aria-label="Cerrar"
              onClick={() => setReservationOpen(false)}
            >
              <X size={18} />
            </button>

            <div className="reservation-head">
              <AlertTriangle size={20} />
              <h2 id="reservation-title">Reservar alojamiento</h2>
            </div>

            <p className="reservation-lead">Debes pagar la tercera parte del precio.</p>
            <p className="reservation-amount">
              {formatPrice(property.price / 3, property.currency || 'CUP')}
            </p>

            {reservationStep >= 2 && (
              <div className="reservation-risk">
                <AlertTriangle size={18} />
                <div>
                  <strong>Advertencia: queda bajo tu propio riesgo.</strong>
                  <p>
                    AlquileresQva no garantiza ni se hace responsable de este pago. Confirma solo
                    si aceptas realizarlo por tu cuenta y riesgo.
                  </p>
                </div>
              </div>
            )}

            <div
              className="reservation-payment"
              style={{ backgroundImage: `url("${asset('transferencia.jpg')}")` }}
            >
              <div className="reservation-pay-panel">
                {reservationStep < 3 ? (
                  <button
                    className={`reservation-pay-btn${reservationStep === 2 ? ' risk' : ''}`}
                    onClick={() => {
                      if (reservationStep === 1) {
                        setReservationStep(2);
                        return;
                      }
                      setReservationStep(3);
                    }}
                  >
                    <AlertTriangle size={18} /> Realizar pago
                  </button>
                ) : (
                  <form
                    className="reservation-password-form"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void confirmReservation();
                    }}
                  >
                    <label>
                      <span>Contraseña de tu cuenta *</span>
                      <input
                        type="password"
                        required
                        autoFocus
                        value={reservationPassword}
                        onChange={(e) => setReservationPassword(e.target.value)}
                        placeholder="Escribe tu contraseña para confirmar"
                      />
                    </label>
                    {reservationError && (
                      <div className="alert alert-error">{reservationError}</div>
                    )}
                    <button className="btn btn-primary btn-block" disabled={reserving}>
                      <AlertTriangle size={17} />{' '}
                      {reserving ? 'Confirmando…' : 'Confirmar pago'}
                    </button>
                  </form>
                )}
              </div>
            </div>

            <p className="reservation-hint">
              {reservationStep === 1
                ? 'Toca el botón dos veces: la segunda muestra la advertencia final.'
                : reservationStep === 2
                  ? 'Segundo toque: continúa para confirmar con tu contraseña.'
                  : 'Confirma con tu contraseña. El arrendador verá la reserva y el monto pagado.'}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
