import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { Bell, CalendarDays, Camera, Check, CheckCircle2, Clock, Filter, Heart, ImagePlus, ListChecks, Pencil, PlusCircle, Trash2, UserRound, Wrench, X, XCircle } from 'lucide-react';
import { api, apiWithToken, buildQuery, getChallengeToken } from '../api';
import { fetchPublicationNotices } from '../lib/publicationNotices';
import { useAuth } from '../auth';
import { PropertyCard } from '../components/PropertyCard';
import { formatDate, formatPrice, landlordTypeLabel, rentalTypeLabel, statusLabel, typeLabel } from '../utils';
import type { Application, Currency, Property, PublicationNotice } from '../types';
import { cubanProvinces } from '../constants';

type Tab = 'propiedades' | 'publicar' | 'recibidas' | 'mias' | 'favoritos' | 'incidencias' | 'notificaciones' | 'perfil';
const tabs: { key: Tab; label: string; icon: ReactNode }[] = [
  { key: 'notificaciones', label: 'Notificaciones', icon: <Bell size={16} /> },
  { key: 'perfil', label: 'Mi perfil', icon: <UserRound size={16} /> },
  { key: 'propiedades', label: 'Mis propiedades', icon: <ListChecks size={16} /> },
  { key: 'publicar', label: 'Publicar', icon: <PlusCircle size={16} /> },
  { key: 'recibidas', label: 'Solicitudes recibidas', icon: <CheckCircle2 size={16} /> },
  { key: 'mias', label: 'Mis solicitudes', icon: <Clock size={16} /> },
  { key: 'favoritos', label: 'Favoritos', icon: <Heart size={16} /> },
  { key: 'incidencias', label: 'Incidencias', icon: <Wrench size={16} /> },
];

interface WorkOrder {
  id: string;
  title: string;
  description: string;
  status: string;
  priority: string;
  propertyTitle: string;
  createdAt: string;
}

type ApplicationFilter = 'TODAS' | Application['status'];
const applicationFilters: { key: ApplicationFilter; label: string }[] = [
  { key: 'TODAS', label: 'Todas' },
  { key: 'PENDING', label: 'Pendientes' },
  { key: 'APPROVED', label: 'Aprobadas' },
  { key: 'REJECTED', label: 'Rechazadas' },
];
const tenantApplicationFilters: { key: ApplicationFilter; label: string }[] = [
  { key: 'TODAS', label: 'Todas' },
  { key: 'PENDING', label: 'Pendientes' },
  { key: 'APPROVED', label: 'Disponibles' },
  { key: 'REJECTED', label: 'Ocupadas' },
];

const statusOrder: Record<Application['status'], number> = {
  PENDING: 0,
  APPROVED: 1,
  REJECTED: 2,
};

const propertyStatusLabels: Record<string, string> = {
  DISPONIBLE: 'Disponible',
  RESERVADA: 'Reservada',
  OCUPADA: 'Ocupada',
  RECHAZADA: 'Rechazada',
};

function tenantApplicationRank(application: Application): number {
  if (application.reservationConfirmed) return 0;
  if (application.status === 'APPROVED') return 1;
  if (application.status === 'PENDING') return 2;
  return 3;
}

const emptyPropertyForm = {
  title: '',
  description: '',
  type: 'APARTMENT' as 'APARTMENT' | 'HOUSE',
  rentalType: 'MONTHS' as 'MONTHS' | 'HOURLY' | 'DAILY' | 'INDEFINITE',
  landlordType: 'DIVISA' as 'DIVISA' | 'MONEDA_NACIONAL' | 'VACACIONAL',
  currency: 'CUP' as Currency,
  price: '',
  city: '',
  address: '',
  bedrooms: '2',
  imageUrl: '',
  imageUrls: [] as string[],
};

export function Dashboard() {
  const { user, recovery, loading: authLoading, updatePreferences } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [properties, setProperties] = useState<Property[]>([]);
  const [received, setReceived] = useState<Application[]>([]);
  const [receivedFilter, setReceivedFilter] = useState<ApplicationFilter>('TODAS');
  const [mine, setMine] = useState<Application[]>([]);
  const [mineFilter, setMineFilter] = useState<ApplicationFilter>('TODAS');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deletePassword, setDeletePassword] = useState('');
  const [favorites, setFavorites] = useState<Property[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [form, setForm] = useState(emptyPropertyForm);
  const [publishing, setPublishing] = useState(false);
  const [uploadingImages, setUploadingImages] = useState(false);
  const [savingPreferences, setSavingPreferences] = useState(false);
  const [notifyForm, setNotifyForm] = useState({
    phone: '',
    whatsappPhone: '',
    whatsappAlerts: false,
  });
  const [incidents, setIncidents] = useState<WorkOrder[]>([]);
  const [notifications, setNotifications] = useState<Application[]>([]);
  const [publicationNotices, setPublicationNotices] = useState<PublicationNotice[]>([]);
  const [profileForm, setProfileForm] = useState({ name: '', nick: '', avatarUrl: '' });
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [incidentForm, setIncidentForm] = useState({
    propertyId: '',
    title: '',
    description: '',
    priority: 'MEDIA' as 'BAJA' | 'MEDIA' | 'ALTA',
  });
  const [reportingIncident, setReportingIncident] = useState(false);

  const isArrendador = user?.role === 'ARRENDADOR';
  const recoveryRestricted = Boolean(recovery?.pending || recovery?.reviewed);
  const canRecoverDelete = Boolean(recovery?.canDelete && getChallengeToken());
  const visibleTabs = recoveryRestricted
    ? tabs.filter(
        (item) => item.key === 'propiedades' || item.key === 'recibidas' || item.key === 'perfil',
      )
    : tabs.filter(
        (item) =>
          item.key === 'notificaciones' ||
          item.key === 'perfil' ||
          isArrendador ||
          item.key === 'mias' ||
          item.key === 'favoritos' ||
          item.key === 'incidencias',
      );
  const param = searchParams.get('tab') as Tab | null;
  const tab: Tab = param && visibleTabs.some((t) => t.key === param)
    ? param
    : recoveryRestricted || isArrendador
      ? 'propiedades'
      : 'mias';

  useEffect(() => {
    if (!user) return;
    setNotifyForm({
      phone: user.phone || '',
      whatsappPhone: user.whatsappPhone || '',
      whatsappAlerts: Boolean(user.whatsappAlerts),
    });
  }, [user?.id, user?.phone, user?.whatsappPhone, user?.whatsappAlerts]);

  useEffect(() => {
    if (user?.landlordType) {
      setForm((prev) => ({ ...prev, landlordType: user.landlordType as typeof prev.landlordType }));
    }
  }, [user?.id, user?.landlordType]);

  useEffect(() => {
    if (!user) return;
    setProfileForm({
      name: user.name || '',
      nick: user.nick || '',
      avatarUrl: user.avatarUrl || '',
    });
  }, [user?.id, user?.name, user?.nick, user?.avatarUrl]);

  function changeTab(next: Tab) {
    setSearchParams({ tab: next });
  }

  const effectiveReceivedFilter: ApplicationFilter = recoveryRestricted ? 'PENDING' : receivedFilter;

  const visibleReceived = received
    .filter(
      (application) =>
        effectiveReceivedFilter === 'TODAS' || application.status === effectiveReceivedFilter,
    )
    .sort((a, b) => {
      const byStatus = statusOrder[a.status] - statusOrder[b.status];
      return byStatus || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

  const visibleMine = mine
    .filter((application) => mineFilter === 'TODAS' || application.status === mineFilter)
    .sort((a, b) => {
      const byRank = tenantApplicationRank(a) - tenantApplicationRank(b);
      return byRank || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

  useEffect(() => {
    if (!user) return;
    let active = true;
    setLoading(true);
    setError('');

    const endpoint =
      tab === 'propiedades'
        ? '/properties/mine'
        : tab === 'recibidas'
          ? '/applications/received'
          : tab === 'mias'
            ? '/applications/mine'
            : tab === 'favoritos'
              ? '/properties/favorites'
              : tab === 'incidencias'
                ? '/work-orders/mine'
                : tab === 'notificaciones'
                  ? isArrendador
                    ? '/applications/received'
                    : '/applications/mine'
                  : null;

    if (!endpoint) {
      setLoading(false);
      return;
    }

    api<{ items: Property[] | Application[] | WorkOrder[] }>(endpoint)
      .then(async (data) => {
        if (!active) return;
        if (tab === 'propiedades') setProperties(data.items as Property[]);
        if (tab === 'recibidas') setReceived(data.items as Application[]);
        if (tab === 'mias') setMine(data.items as Application[]);
        if (tab === 'favoritos') setFavorites(data.items as Property[]);
        if (tab === 'notificaciones') setNotifications(data.items as Application[]);
        if (tab === 'incidencias') {
          setIncidents(data.items as WorkOrder[]);
          if (isArrendador) {
            const owned = await api<{ items: Property[] }>('/properties/mine');
            if (active) setProperties(owned.items);
          }
        }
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
  }, [tab, user?.id, isArrendador]);

  useEffect(() => {
    if (tab !== 'notificaciones') return;
    let active = true;
    fetchPublicationNotices()
      .then((items) => {
        if (active) setPublicationNotices(items);
      })
      .catch(() => {
        if (active) setPublicationNotices([]);
      });
    return () => {
      active = false;
    };
  }, [tab]);

  if (authLoading) return <div className="container section"><div className="skeleton skeleton-detail" /></div>;
  if (!user) {
    return <Navigate to={`/acceso${buildQuery({ next: `/panel?tab=${tab}` })}`} replace />;
  }

  async function addImages(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (!files.length) return;

    const available = 5 - form.imageUrls.length;
    if (available <= 0) {
      setError('Puedes agregar un máximo de 5 imágenes.');
      return;
    }

    const selected = files.slice(0, available);
    setError('');
    setNotice('');
    setUploadingImages(true);
    try {
      const images = await Promise.all(
        selected.map(
          (file) =>
            new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result));
              reader.onerror = () => reject(new Error(`No se pudo leer ${file.name}`));
              reader.readAsDataURL(file);
            }),
        ),
      );
      const data = await api<{ urls: string[] }>('/uploads/property', {
        method: 'POST',
        body: JSON.stringify({ images }),
      });
      setForm((current) => ({
        ...current,
        imageUrls: [...current.imageUrls, ...data.urls].slice(0, 5),
      }));
      if (files.length > available) {
        setNotice('Solo se agregaron las imágenes necesarias para llegar a 5.');
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUploadingImages(false);
    }
  }

  function removeImage(url: string) {
    setForm((current) => ({
      ...current,
      imageUrls: current.imageUrls.filter((item) => item !== url),
    }));
  }

  async function publish(event: FormEvent) {
    event.preventDefault();
    setPublishing(true);
    setError('');
    setNotice('');
    const payload = {
      title: form.title,
      description: form.description,
      type: form.type,
      rentalType: form.rentalType,
      landlordType: form.landlordType,
      currency: form.currency,
      price: Number(form.price),
      city: form.city,
      address: form.address,
      bedrooms: Number(form.bedrooms),
      imageUrl: form.imageUrls[0] || form.imageUrl || undefined,
      imageUrls: form.imageUrls,
    };

    try {
      if (editingId) {
        const data = await api<{ property: Property }>(`/properties/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setProperties((current) =>
          current.map((item) => (item.id === editingId ? { ...item, ...data.property } : item)),
        );
        setNotice('Propiedad actualizada correctamente.');
      } else {
        await api('/properties', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setNotice('Propiedad publicada correctamente.');
      }
      setForm(emptyPropertyForm);
      setEditingId(null);
      changeTab('propiedades');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPublishing(false);
    }
  }

  function startEditing(property: Property) {
    setEditingId(property.id);
    setForm({
      title: property.title,
      description: property.description,
      type: property.type,
      rentalType: property.rentalType || 'MONTHS',
      landlordType: property.landlordType || 'DIVISA',
      currency: property.currency || 'CUP',
      price: String(property.price),
      city: property.city,
      address: property.address,
      bedrooms: String(property.bedrooms),
      imageUrl: '',
      imageUrls: property.imageUrls?.length
        ? property.imageUrls
        : property.imageUrl
          ? [property.imageUrl]
          : [],
    });
    setError('');
    setNotice('');
    changeTab('publicar');
  }

  function cancelEditing() {
    setEditingId(null);
    setForm(emptyPropertyForm);
    setError('');
    changeTab('propiedades');
  }

  async function removeProperty(id: string) {
    if (pendingDeleteId !== id) {
      setPendingDeleteId(id);
      setDeletePassword('');
      setError('');
      return;
    }
    const recoveryToken = recoveryRestricted ? getChallengeToken() : null;
    if (!recoveryToken && !deletePassword) {
      setError('Escribe tu contraseña para confirmar la eliminación.');
      return;
    }
    try {
      if (recoveryToken && recovery?.canDelete) {
        await apiWithToken(`/recovery/properties/${id}`, recoveryToken, { method: 'DELETE' });
      } else {
        await api(`/properties/${id}`, {
          method: 'DELETE',
          body: JSON.stringify({ password: deletePassword }),
        });
      }
      setProperties((current) => current.filter((property) => property.id !== id));
      setPendingDeleteId(null);
      setDeletePassword('');
      setNotice('Propiedad eliminada.');
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function savePreferences(event: FormEvent) {
    event.preventDefault();
    setSavingPreferences(true);
    setError('');
    setNotice('');
    try {
      await updatePreferences({
        phone: notifyForm.phone,
        whatsappPhone: notifyForm.whatsappPhone,
        whatsappAlerts: notifyForm.whatsappAlerts,
      });
      setNotice(notifyForm.whatsappAlerts
        ? 'Avisos por WhatsApp activados.'
        : 'Avisos por WhatsApp desactivados.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSavingPreferences(false);
    }
  }

  async function uploadAvatar(file: File) {
    setError('');
    setNotice('');
    if (!file.type.startsWith('image/')) {
      setError('Selecciona una foto JPG, PNG o WebP.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setError('La foto debe pesar menos de 8 MB.');
      return;
    }
    setUploadingAvatar(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('No se pudo leer la foto.'));
        reader.readAsDataURL(file);
      });
      const data = await api<{ url: string }>('/uploads/avatar', {
        method: 'POST',
        body: JSON.stringify({ dataUrl, fileName: file.name }),
      });
      setProfileForm((current) => ({ ...current, avatarUrl: data.url }));
      setNotice('Foto lista. Pulsa Guardar perfil para aplicarla.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    setSavingProfile(true);
    setError('');
    setNotice('');
    try {
      await updatePreferences({
        name: profileForm.name,
        nick: profileForm.nick,
        avatarUrl: profileForm.avatarUrl,
      });
      setNotice('Perfil actualizado.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSavingProfile(false);
    }
  }

  async function reportIncident(event: FormEvent) {
    event.preventDefault();
    setReportingIncident(true);
    setError('');
    setNotice('');
    try {
      const data = await api<{ message: string }>('/work-orders', {
        method: 'POST',
        body: JSON.stringify(incidentForm),
      });
      setNotice(data.message);
      setIncidentForm({ propertyId: '', title: '', description: '', priority: 'MEDIA' });
      const result = await api<{ items: WorkOrder[] }>('/work-orders/mine');
      setIncidents(result.items);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setReportingIncident(false);
    }
  }

  async function enableBrowserAlerts() {
    if (!('Notification' in window)) {
      setError('Tu navegador no admite avisos emergentes.');
      return;
    }
    const permission = await Notification.requestPermission();
    setNotice(
      permission === 'granted'
        ? 'Avisos emergentes activados mientras tengas la cuenta abierta.'
        : 'No se concedió permiso para los avisos emergentes.',
    );
  }

  async function updateStatus(id: string, status: 'APPROVED' | 'REJECTED') {
    try {
      const data = await api<{ application: Application }>(`/applications/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setReceived((current) =>
        current.map((item) => (item.id === id ? { ...item, status: data.application.status } : item)),
      );
      setNotice(status === 'APPROVED' ? 'Solicitud aprobada.' : 'Solicitud rechazada.');
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="container section dashboard-page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">Mi espacio</span>
          <h1>Hola, {user.name.split(' ')[0]}</h1>
          <p className="muted">
            {isArrendador
              ? 'Gestiona tus propiedades, solicitudes y favoritos.'
              : 'Gestiona tus solicitudes y tus propiedades favoritas.'}
          </p>
        </div>
      </div>

      <div className="dashboard-tabs">
        {visibleTabs.map((item) => (
          <button
            key={item.key}
            className={tab === item.key ? 'active' : ''}
            onClick={() => changeTab(item.key)}
          >
            {item.icon} {item.label}
          </button>
        ))}
      </div>

      {recoveryRestricted && (
        <div className="alert alert-warning recovery-banner">
          Tu cuenta está en recuperación. Solo se muestran las solicitudes pendientes de aprobación y
          no puedes publicar ni reservar hasta guardar tu nueva contraseña.{' '}
          {recovery?.reviewed ? (
            <button className="link-button" type="button" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
              Usa el aviso «ya puedes crear una nueva contraseña» en la cabecera
            </button>
          ) : (
            <Link to="/recuperar">Continuar en Recuperar cuenta</Link>
          )}
        </div>
      )}

      {isArrendador && !recoveryRestricted && (
      <div className="panel-card notify-card">
        <div className="notify-head">
          <span className="eyebrow"><Bell size={14} /> WhatsApp</span>
          <h2>Avisos de nuevas solicitudes</h2>
          <p className="muted">
            Activa esta opción para recibir un mensaje cuando un inquilino envíe una solicitud pendiente a tus propiedades.
          </p>
        </div>
        <form onSubmit={savePreferences} className="notify-form">
          <label className="notify-check">
            <input
              type="checkbox"
              checked={notifyForm.whatsappAlerts}
              onChange={(e) => setNotifyForm({ ...notifyForm, whatsappAlerts: e.target.checked })}
            />
            <span>Recibir avisos por WhatsApp de solicitudes nuevas pendientes</span>
          </label>
          <div className="notify-fields">
            <label>
              <span>Teléfono de contacto</span>
              <input
                value={notifyForm.phone}
                onChange={(e) => setNotifyForm({ ...notifyForm, phone: e.target.value })}
                placeholder="55 1234 5678"
              />
            </label>
            <label>
              <span>WhatsApp para avisos (opcional)</span>
              <input
                value={notifyForm.whatsappPhone}
                onChange={(e) => setNotifyForm({ ...notifyForm, whatsappPhone: e.target.value })}
                placeholder="Si es distinto al teléfono de contacto"
              />
            </label>
          </div>
          <div className="form-actions">
            <button className="btn btn-primary btn-sm" disabled={savingPreferences}>
              {savingPreferences ? 'Guardando…' : 'Guardar preferencias'}
            </button>
          </div>
        </form>
        <p className="muted notify-hint">
          El número debe estar activado en CallMeBot para recibir los mensajes. Mientras tanto, los avisos también llegan al WhatsApp del administrador.
        </p>
        <div className="push-alerts">
          <p className="muted">
            Además, mientras tu cuenta esté abierta verás un aviso emergente en esta web cuando
            llegue una solicitud nueva.
          </p>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => void enableBrowserAlerts()}>
            <Bell size={14} /> Activar avisos del navegador
          </button>
        </div>
      </div>
      )}

      {notice && <div className="alert alert-success">{notice}</div>}
      {error && <div className="alert alert-error">{error}</div>}

      {tab === 'notificaciones' && (
        <div className="panel-card notification-panel">
          <h2>Avisos y novedades</h2>
          <p className="muted">
            {isArrendador
              ? 'Solicitudes recibidas en tus propiedades y cambios de estado.'
              : 'Estado de tus solicitudes y avisos de alquiler.'}
          </p>
          {recovery?.reviewed && (
            <div className="alert alert-warning">
              Ya puedes crear una nueva contraseña. Revisa el aviso de la cabecera.
            </div>
          )}
          {loading ? (
            <p className="muted">Cargando notificaciones…</p>
          ) : notifications.length ? (
            <div className="notification-list">
              {notifications.slice(0, 20).map((item) => (
                <div className="notification-item" key={item.id}>
                  <div>
                    <strong>
                      {isArrendador
                        ? item.tenant?.name || 'Un inquilino'
                        : item.property?.title || 'Tu solicitud'}
                    </strong>
                    <p className="muted">
                      {statusLabel[item.status]} · {formatDate(item.createdAt)}
                      {item.reservationConfirmed ? ' · Reserva pagada' : ''}
                    </p>
                  </div>
                  <Link
                    className="btn btn-ghost btn-sm"
                    to={isArrendador ? '/panel?tab=recibidas' : '/panel?tab=mias'}
                  >
                    Ver solicitud
                  </Link>
                </div>
              ))}
            </div>
          ) : (
            <p className="muted">No tienes notificaciones por ahora.</p>
          )}
        </div>
      )}

      {tab === 'notificaciones' && (
        <div className="panel-card notification-panel">
          <h2>Nuevas publicaciones</h2>
          <p className="muted">
            Propiedades recién publicadas y novedades del sitio. La APK también las muestra
            como aviso en la barra del teléfono.
          </p>
          {publicationNotices.length ? (
            <div className="notification-list">
              {publicationNotices.slice(0, 20).map((item) => (
                <div className="notification-item" key={item.id}>
                  <div>
                    <strong>{item.title}</strong>
                    <p className="muted">
                      {item.summary} · {formatDate(item.createdAt)}
                    </p>
                  </div>
                  {item.propertyId ? (
                    <Link className="btn btn-ghost btn-sm" to={`/propiedad/${item.propertyId}`}>
                      Ver publicación
                    </Link>
                  ) : item.url ? (
                    <a className="btn btn-ghost btn-sm" href={item.url} target="_blank" rel="noreferrer">
                      Abrir web
                    </a>
                  ) : null}
                </div>
              ))}
            </div>
          ) : (
            <p className="muted">No hay novedades por ahora.</p>
          )}
        </div>
      )}

      {tab === 'perfil' && (
        <div className="panel-card profile-panel">
          <h2>Mi perfil</h2>
          <p className="muted">
            Tu nombre, nick y foto aparecen junto al botón Salir de la cuenta. Todos los campos
            son opcionales.
          </p>
          <div className="profile-head">
            <span className="profile-avatar">
              {profileForm.avatarUrl ? (
                <img src={profileForm.avatarUrl} alt="Foto de perfil" />
              ) : (
                (profileForm.name || 'A').charAt(0).toUpperCase()
              )}
            </span>
            <label className="upload-box profile-upload">
              <Camera size={16} />
              <span>{uploadingAvatar ? 'Subiendo foto…' : 'Agregar foto de perfil (opcional)'}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) void uploadAvatar(file);
                }}
              />
            </label>
          </div>
          <form className="publish-form profile-form" onSubmit={saveProfile}>
            <label>
              <span>Nombre de perfil</span>
              <input
                value={profileForm.name}
                onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
                placeholder="Tu nombre"
              />
            </label>
            <label>
              <span>Nick</span>
              <input
                value={profileForm.nick}
                onChange={(e) => setProfileForm({ ...profileForm, nick: e.target.value })}
                placeholder="Ej. Chester"
              />
            </label>
            <div className="form-actions full">
              <button className="btn btn-primary btn-sm" disabled={savingProfile || uploadingAvatar}>
                {savingProfile ? 'Guardando…' : 'Guardar perfil'}
              </button>
            </div>
          </form>
        </div>
      )}

      {tab === 'publicar' && (
        <div className="panel-card publish-card">
          <h2>{editingId ? 'Editar propiedad' : 'Publicar una propiedad'}</h2>
          <p className="muted">
            {editingId
              ? 'Actualiza los datos de tu publicación. Los campos con * son obligatorios.'
              : 'Los campos con * son obligatorios.'}
          </p>
          {editingId && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={cancelEditing}>
              <X size={15} /> Cancelar edición
            </button>
          )}
          <form onSubmit={publish} className="publish-form">
            <label className="full">
              <span>Título *</span>
              <input
                required
                minLength={4}
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="Ej. Departamento con balcón en Roma Norte"
              />
            </label>
            <label className="full">
              <span>Descripción *</span>
              <textarea
                required
                minLength={10}
                rows={4}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Cuenta las características, ubicación y servicios…"
              />
            </label>
            <label>
              <span>Tipo *</span>
              <select
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value as typeof form.type })}
              >
                <option value="APARTMENT">Apartamento</option>
                <option value="HOUSE">Casa</option>
              </select>
            </label>
            <label>
              <span>Tipo de renta *</span>
              <select
                value={form.rentalType}
                onChange={(e) => setForm({ ...form, rentalType: e.target.value as typeof form.rentalType })}
              >
                <option value="HOURLY">Por hora</option>
                <option value="DAILY">Por días</option>
                <option value="MONTHS">Por meses</option>
                <option value="INDEFINITE">Tiempo indefinido</option>
              </select>
            </label>
            <label>
              <span>Arrendador *</span>
              <select
                className="blue-select"
                value={form.landlordType}
                onChange={(e) => setForm({ ...form, landlordType: e.target.value as typeof form.landlordType })}
              >
                <option value="DIVISA">Arrendador Divisa</option>
                <option value="MONEDA_NACIONAL">Arrendador Moneda Nacional</option>
                <option value="VACACIONAL">Arrendador Vacacional</option>
              </select>
            </label>
            <label>
              <span>Precio de Alquiler *</span>
              <input
                type="number"
                required
                min={1}
                value={form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value })}
                placeholder="Ej. 15000"
              />
            </label>
            <label>
              <span>Moneda *</span>
              <select
                value={form.currency}
                onChange={(e) => setForm({ ...form, currency: e.target.value as Currency })}
              >
                <option value="CUP">CUP</option>
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
              </select>
            </label>
            <label>
              <span>Provincia *</span>
              <select
                required
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
              >
                <option value="">Selecciona una provincia</option>
                {cubanProvinces.map((province) => (
                  <option key={province} value={province}>{province}</option>
                ))}
              </select>
              <small className="field-hint">Ej. La Isla de la Juventud</small>
            </label>
            <label>
              <span>Dirección *</span>
              <input
                required
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                placeholder="Calle, número y colonia"
              />
            </label>
            <label>
              <span>Cuartos</span>
              <input
                type="number"
                min={0}
                value={form.bedrooms}
                onChange={(e) => setForm({ ...form, bedrooms: e.target.value })}
              />
            </label>
            <div className="full image-uploader">
              <span className="field-title">Fotos de la propiedad (máximo 5)</span>
              <div className="image-previews">
                {form.imageUrls.map((url) => (
                  <div className="image-preview" key={url}>
                    <img src={url} alt="Foto de la propiedad" />
                    <button
                      type="button"
                      onClick={() => removeImage(url)}
                      aria-label="Quitar imagen"
                      title="Quitar imagen"
                    >
                      <X size={15} />
                    </button>
                  </div>
                ))}
                {form.imageUrls.length < 5 && (
                  <label className={`image-add${uploadingImages ? ' busy' : ''}`}>
                    <ImagePlus size={22} />
                    <span>{uploadingImages ? 'Subiendo…' : 'Agregar imágenes'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      disabled={uploadingImages}
                      onChange={addImages}
                    />
                  </label>
                )}
              </div>
              <small className="field-hint">
                JPG, PNG o WebP · hasta 5 MB por imagen · {form.imageUrls.length}/5 seleccionadas
              </small>
              <label className="image-url-field">
                <span>URL de una imagen (opcional)</span>
                <input
                  type="url"
                  value={form.imageUrl}
                  onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                  placeholder="https://…"
                />
              </label>
            </div>
            <div className="full form-actions">
              <button className="btn btn-primary" disabled={publishing}>
                {editingId ? <Pencil size={16} /> : <PlusCircle size={16} />}{' '}
                {publishing
                  ? editingId ? 'Guardando…' : 'Publicando…'
                  : editingId ? 'Guardar cambios' : 'Publicar propiedad'}
              </button>
            </div>
          </form>
        </div>
      )}

      {loading && tab !== 'publicar' ? (
        <div className="skeleton skeleton-detail" />
      ) : (
        <>
          {tab === 'propiedades' && (
            <div className="panel-card">
              {properties.length === 0 ? (
                <div className="empty-state small">
                  <h3>Aún no tienes propiedades</h3>
                  <p>Publica tu primera propiedad para comenzar a recibir solicitudes.</p>
                  <button className="btn btn-primary" onClick={() => changeTab('publicar')}>
                    <PlusCircle size={16} /> Publicar propiedad
                  </button>
                </div>
              ) : (
                <div className="list">
                  {properties.map((property) => (
                    <div className="list-row" key={property.id}>
                      <div className="list-thumb">
                        {property.imageUrl ? (
                          <img src={property.imageUrl} alt="" />
                        ) : (
                          <Heart size={20} />
                        )}
                      </div>
                      <div className="list-info">
                        <strong className={property.hidden ? 'property-removed-title' : undefined}>
                          {property.title}
                        </strong>
                        <span className="muted">
                          {typeLabel[property.type]}
                          {property.rentalType ? ` · ${rentalTypeLabel[property.rentalType]}` : ''}
                          {property.landlordType ? ` · ${landlordTypeLabel[property.landlordType]}` : ''}
                          {' · '}{property.city} · {property.bedrooms} rec.
                        </span>
                        {property.status && (
                          <span className="muted">Estado: {propertyStatusLabels[property.status] || property.status}</span>
                        )}
                        {property.canEdit === false && (
                          <span className="edit-blocked">{property.editBlockReason}</span>
                        )}
                        {property.hidden && (
                          <div className="admin-removed-notice">
                            <Trash2 size={14} />
                            <div>
                              <strong>Publicación eliminada de la página principal</strong>
                              <span>Motivo: {property.hiddenReason || 'Sin motivo indicado'}</span>
                              <span>
                                Solo tú puedes verla
                                {property.hiddenByName ? ` · Eliminada por ${property.hiddenByName}` : ''}.
                              </span>
                            </div>
                          </div>
                        )}
                        {property.adminEditAt && (
                          <div className="admin-edit-notice">
                            <Pencil size={14} />
                            <div>
                              <strong>
                                El administrador editó tu publicación
                                {property.adminEditByName ? ` (${property.adminEditByName})` : ''}
                              </strong>
                              <span>Motivo: {property.adminEditReason || 'Sin motivo indicado'}</span>
                              {Boolean(property.adminEditChanges?.length) && (
                                <ul>
                                  {property.adminEditChanges!.map((change) => (
                                    <li key={change}>{change}</li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          </div>
                        )}
                        {property.adminEditChanges?.some((change) =>
                          change.startsWith('Descripción:'),
                        ) && (
                          <p className="admin-edited-description">{property.description}</p>
                        )}
                      </div>
                      <div className="list-meta">
                        <strong>{formatPrice(property.price)}</strong>
                        <span className="muted">
                          {property.applicationsCount ?? 0} solicitudes · {property.favoritesCount ?? 0} favoritos
                        </span>
                      </div>
                      <div className="list-actions">
                        <Link className="btn btn-ghost btn-sm" to={`/propiedad/${property.id}`}>Ver</Link>
                        {!recoveryRestricted && !property.hidden && (
                          <button
                            className="btn btn-ghost btn-sm"
                            onClick={() => startEditing(property)}
                            disabled={property.canEdit === false}
                            title={property.canEdit === false ? property.editBlockReason || 'Edición no disponible' : 'Editar propiedad'}
                          >
                            <Pencil size={15} /> Editar
                          </button>
                        )}
                        {pendingDeleteId === property.id && !recoveryRestricted && !property.hidden && (
                          <input
                            className="delete-password"
                            type="password"
                            autoFocus
                            placeholder="Contraseña"
                            value={deletePassword}
                            onChange={(event) => setDeletePassword(event.target.value)}
                            aria-label="Contraseña para eliminar la propiedad"
                          />
                        )}
                        {(!recoveryRestricted || canRecoverDelete) && !property.hidden && (
                          <button
                            className={`btn btn-sm ${pendingDeleteId === property.id ? 'btn-danger' : 'btn-icon btn-danger'}`}
                            onClick={() => void removeProperty(property.id)}
                            title={pendingDeleteId === property.id ? 'Confirmar eliminación' : 'Eliminar'}
                          >
                            <Trash2 size={16} />
                            {pendingDeleteId === property.id && ' Confirmar eliminación'}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'recibidas' && (
            <div className="panel-card">
              {received.length === 0 ? (
                <div className="empty-state small">
                  <h3>Sin solicitudes por ahora</h3>
                  <p>Cuando alguien solicite alguna de tus propiedades aparecerá aquí.</p>
                </div>
              ) : (
                <>
                  {!recoveryRestricted && (
                    <div className="application-filter-bar">
                      <span className="filter-label"><Filter size={15} /> Filtrar:</span>
                      <div className="filter-buttons" role="group" aria-label="Filtrar solicitudes recibidas">
                        {applicationFilters.map((filter) => {
                          const count = filter.key === 'TODAS'
                            ? received.length
                            : received.filter((item) => item.status === filter.key).length;
                          return (
                            <button
                              key={filter.key}
                              type="button"
                              className={`filter-btn${receivedFilter === filter.key ? ' active' : ''}`}
                              onClick={() => setReceivedFilter(filter.key)}
                            >
                              {filter.label} <span className="count">{count}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  {recoveryRestricted && (
                    <p className="muted recovery-filter-note">
                      Mostrando solo solicitudes pendientes de aprobación.
                    </p>
                  )}

                  {visibleReceived.length === 0 ? (
                    <div className="empty-state small">
                      <h3>No hay solicitudes en este filtro</h3>
                      <p>Prueba con otro estado.</p>
                    </div>
                  ) : (
                    <div className="application-list">
                      {visibleReceived.map((application) => (
                        <div className="application-item" key={application.id}>
                          <div className="application-top">
                            <div>
                              <strong>{application.tenant?.name}</strong>
                              <span className="muted"> · {application.tenant?.email}</span>
                              <div className="application-property">
                                Sobre: <Link to={`/propiedad/${application.property?.id}`}>
                                  {application.property?.title}
                                </Link>
                              </div>
                            </div>
                            <div className="application-badges">
                              <StatusBadge status={application.status} />
                              {application.reservationConfirmed && (
                                <span className="reservation-badge">
                                  <Bell size={14} /> Reserva ·{' '}
                                  {formatPrice(
                                    application.reservationAmount ?? 0,
                                    application.reservationCurrency || application.property?.currency || 'CUP',
                                  )}{' '}
                                  pagado
                                </span>
                              )}
                            </div>
                          </div>
                          {application.reservationConfirmed && (
                            <div className="reservation-notice">
                              <CalendarDays size={15} /> Reserva confirmada el{' '}
                              {formatDate(application.reservedAt)} · Monto pagado:{' '}
                              <strong>
                                {formatPrice(
                                  application.reservationAmount ?? 0,
                                  application.reservationCurrency || application.property?.currency || 'CUP',
                                )}
                              </strong>
                            </div>
                          )}
                          <p className="application-message">“{application.message}”</p>
                          <div className="application-meta">
                            <span>Mudanza: {formatDate(application.moveInDate)}</span>
                            <span>Recibida: {formatDate(application.createdAt)}</span>
                          </div>
                          {application.status === 'PENDING' && (
                            <div className="application-actions">
                              <button className="btn btn-primary btn-sm" onClick={() => updateStatus(application.id, 'APPROVED')}>
                                <Check size={15} /> Aprobar
                              </button>
                              <button className="btn btn-outline btn-sm" onClick={() => updateStatus(application.id, 'REJECTED')}>
                                <X size={15} /> Rechazar
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {tab === 'mias' && (
            <div className="panel-card">
              {mine.length === 0 ? (
                <div className="empty-state small">
                  <h3>No has enviado solicitudes</h3>
                  <p>Explora el catálogo y aplica a la propiedad que te guste.</p>
                  <Link className="btn btn-primary" to="/">Explorar propiedades</Link>
                </div>
              ) : (
                <>
                  <div className="application-filter-bar">
                    <span className="filter-label"><Filter size={15} /> Filtrar:</span>
                    <div className="filter-buttons" role="group" aria-label="Filtrar mis solicitudes">
                      {tenantApplicationFilters.map((filter) => {
                        const count = filter.key === 'TODAS'
                          ? mine.length
                          : mine.filter((item) => item.status === filter.key).length;
                        return (
                          <button
                            key={filter.key}
                            type="button"
                            className={`filter-btn${mineFilter === filter.key ? ' active' : ''}`}
                            onClick={() => setMineFilter(filter.key)}
                          >
                            {filter.label} <span className="count">{count}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {visibleMine.length === 0 ? (
                    <div className="empty-state small">
                      <h3>No hay solicitudes en este filtro</h3>
                      <p>Prueba con otro estado.</p>
                    </div>
                  ) : (
                    <div className="application-list">
                      {visibleMine.map((application) => (
                        <div className="application-item compact" key={application.id}>
                          <div className="application-top">
                            <div>
                              <strong>{application.property?.title}</strong>
                              <div className="muted">
                                {application.property?.city} · {formatPrice(application.property?.price ?? 0)}/mes
                              </div>
                            </div>
                            <div className="application-badges">
                              <StatusBadge status={application.status} tenantView />
                              {application.reservationConfirmed && (
                                <span className="reservation-badge">
                                  <Bell size={14} /> Reserva pagada
                                </span>
                              )}
                            </div>
                          </div>
                          {application.reservationConfirmed && (
                            <div className="reservation-notice">
                              <CalendarDays size={15} /> Monto pagado:{' '}
                              <strong>
                                {formatPrice(
                                  application.reservationAmount ?? 0,
                                  application.reservationCurrency || application.property?.currency || 'CUP',
                                )}
                              </strong>
                            </div>
                          )}
                          <p className="application-message">“{application.message}”</p>
                          <div className="application-meta">
                            <span>Enviada: {formatDate(application.createdAt)}</span>
                          </div>
                          <Link className="btn btn-ghost btn-sm" to={`/propiedad/${application.propertyId}`}>
                            Ver propiedad
                          </Link>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {tab === 'incidencias' && (
            <div className="incident-panel">
              <div className="page-heading">
                <span className="eyebrow"><Wrench size={14} /> Operaciones y mantenimiento</span>
                <h2>Reportar una incidencia</h2>
                <p className="muted">
                  Tu reporte queda registrado en el panel de control del administrador con seguimiento
                  Pendiente → En curso → Resuelto.
                </p>
              </div>

              <form className="panel-card incident-form" onSubmit={reportIncident}>
                {isArrendador && (
                  <label>
                    <span>Propiedad (opcional)</span>
                    <select
                      value={incidentForm.propertyId}
                      onChange={(e) => setIncidentForm({ ...incidentForm, propertyId: e.target.value })}
                    >
                      <option value="">General / no aplica</option>
                      {properties.map((property) => (
                        <option key={property.id} value={property.id}>{property.title}</option>
                      ))}
                    </select>
                  </label>
                )}
                <label>
                  <span>Título de la incidencia *</span>
                  <input
                    required
                    minLength={3}
                    maxLength={120}
                    value={incidentForm.title}
                    onChange={(e) => setIncidentForm({ ...incidentForm, title: e.target.value })}
                    placeholder="Ej. Aire acondicionado no enfría"
                  />
                </label>
                <label>
                  <span>Descripción *</span>
                  <textarea
                    required
                    minLength={5}
                    maxLength={2000}
                    rows={4}
                    value={incidentForm.description}
                    onChange={(e) => setIncidentForm({ ...incidentForm, description: e.target.value })}
                    placeholder="Cuéntanos qué ocurrió y desde cuándo"
                  />
                </label>
                <label>
                  <span>Prioridad</span>
                  <select
                    value={incidentForm.priority}
                    onChange={(e) =>
                      setIncidentForm({
                        ...incidentForm,
                        priority: e.target.value as typeof incidentForm.priority,
                      })
                    }
                  >
                    <option value="BAJA">Baja</option>
                    <option value="MEDIA">Media</option>
                    <option value="ALTA">Alta</option>
                  </select>
                </label>
                <button className="btn btn-primary" type="submit" disabled={reportingIncident}>
                  <Wrench size={16} /> {reportingIncident ? 'Enviando…' : 'Enviar incidencia'}
                </button>
              </form>

              <div className="panel-card incident-list">
                <h3>Mis incidencias</h3>
                {incidents.length === 0 ? (
                  <p className="muted">Aún no has reportado incidencias.</p>
                ) : (
                  incidents.map((order) => (
                    <article className="incident-item" key={order.id}>
                      <div>
                        <strong>{order.title}</strong>
                        <p>{order.description}</p>
                        <small className="muted">
                          {order.propertyTitle} · {formatDate(order.createdAt)}
                        </small>
                      </div>
                      <div className="application-badges">
                        <span className={`status-badge status-${order.priority.toLowerCase()}`}>
                          {order.priority}
                        </span>
                        <span className={`status-badge status-${order.status.toLowerCase()}`}>
                          {order.status.replace('_', ' ')}
                        </span>
                      </div>
                    </article>
                  ))
                )}
              </div>
            </div>
          )}

          {tab === 'favoritos' && (
            favorites.length === 0 ? (
              <div className="panel-card">
                <div className="empty-state small">
                  <h3>Aún no tienes favoritos</h3>
                  <p>Guarda las propiedades que te gusten para verlas después.</p>
                  <Link className="btn btn-primary" to="/">Explorar propiedades</Link>
                </div>
              </div>
            ) : (
              <div className="property-grid">
                {favorites.map((property) => (
                  <PropertyCard
                    key={property.id}
                    property={property}
                    showViewStatus={user?.role === 'INQUILINO'}
                  />
                ))}
              </div>
            )
          )}
        </>
      )}
    </div>
  );
}

function StatusBadge({
  status,
  tenantView = false,
}: {
  status: Application['status'];
  tenantView?: boolean;
}) {
  const icon =
    status === 'APPROVED' ? <CheckCircle2 size={14} />
      : status === 'REJECTED' ? <XCircle size={14} />
        : <Clock size={14} />;
  // Para el inquilino: aprobada = "Disponible" y rechazo = "Ocupado" (otra persona tomó la propiedad).
  const label =
    tenantView && status === 'APPROVED'
      ? 'Disponible'
      : tenantView && status === 'REJECTED'
        ? 'Ocupado'
        : statusLabel[status];
  return <span className={`status-badge status-${status.toLowerCase()}`}>{icon} {label}</span>;
}

function WalletInline() {
  return <span aria-hidden>💰</span>;
}
