import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, X } from 'lucide-react';
import { announceNotice, fetchPublicationNotices, takeUnseenNotices } from '../lib/publicationNotices';
import type { PublicationNotice } from '../types';

/**
 * Vigila las nuevas publicaciones mientras la app está abierta y avisa con un
 * aviso emergente en la web y una notificación nativa en la APK Android.
 */
export function PublicationNotifier() {
  const [toasts, setToasts] = useState<PublicationNotice[]>([]);

  useEffect(() => {
    let active = true;
    const isStatic =
      import.meta.env.VITE_GITHUB === 'true' || window.location.protocol === 'file:';

    const check = async () => {
      // La APK puede seguir abierta en segundo plano: se revisa igualmente.
      if (document.visibilityState !== 'visible' && !('AndroidBridge' in window)) return;
      try {
        const items = await fetchPublicationNotices();
        if (!active) return;
        const fresh = takeUnseenNotices(items);
        if (!fresh.length) return;
        setToasts((current) => [...fresh, ...current].slice(0, 3));
        fresh.forEach((notice) => {
          announceNotice(notice);
          window.setTimeout(
            () => setToasts((current) => current.filter((item) => item.id !== notice.id)),
            15000,
          );
        });
      } catch {
        // Sin conexión o sin API: se reintenta en la próxima vuelta.
      }
    };

    void check();
    const timer = window.setInterval(() => void check(), isStatic ? 5 * 60_000 : 60_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void check();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  if (!toasts.length) return null;

  return (
    <div className="request-notifications" role="status" aria-live="polite">
      {toasts.map((notice) => (
        <div className="request-toast" key={notice.id}>
          <span className="request-toast-icon"><Bell size={18} /></span>
          <div className="request-toast-copy">
            <strong>{notice.title}</strong>
            <p>{notice.summary}</p>
            {notice.propertyId ? (
              <Link
                to={`/propiedad/${notice.propertyId}`}
                onClick={() => setToasts((current) => current.filter((item) => item.id !== notice.id))}
              >
                Ver publicación →
              </Link>
            ) : notice.url ? (
              <a href={notice.url} target="_blank" rel="noreferrer">
                Abrir la web →
              </a>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => setToasts((current) => current.filter((item) => item.id !== notice.id))}
            aria-label="Cerrar aviso"
          >
            <X size={16} />
          </button>
        </div>
      ))}
    </div>
  );
}
