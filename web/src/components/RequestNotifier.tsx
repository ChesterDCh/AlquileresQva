import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, X } from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../auth';
import type { Application } from '../types';

interface Toast {
  id: string;
  title: string;
  body: string;
}

/** Avisos emergentes mientras la cuenta del arrendador está abierta. */
export function RequestNotifier() {
  const { user } = useAuth();
  const knownIds = useRef<Set<string> | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(() => {
    if (user?.role !== 'ARRENDADOR') {
      knownIds.current = null;
      setToasts([]);
      return;
    }

    let active = true;

    const check = async () => {
      // Solo mientras la pestaña está visible: la cuenta está activa/abierta.
      if (document.visibilityState !== 'visible') return;
      try {
        const data = await api<{ items: Application[] }>('/applications/received');
        if (!active) return;
        const pending = data.items.filter((item) => item.status === 'PENDING');

        if (knownIds.current === null) {
          knownIds.current = new Set(pending.map((item) => item.id));
          return;
        }

        const fresh = pending.filter((item) => !knownIds.current!.has(item.id));
        pending.forEach((item) => knownIds.current!.add(item.id));
        if (!fresh.length) return;

        const next: Toast[] = fresh.map((item) => ({
          id: item.id,
          title: 'Nueva solicitud recibida',
          body: `${item.tenant?.name || 'Un inquilino'} quiere alquilar ${
            item.property?.title || 'tu propiedad'
          }`,
        }));

        setToasts((current) => [...current, ...next].slice(-3));
        next.forEach((toast) => {
          window.setTimeout(
            () => setToasts((current) => current.filter((item) => item.id !== toast.id)),
            14000,
          );
          if ('Notification' in window && Notification.permission === 'granted') {
            new Notification(toast.title, { body: toast.body, tag: toast.id });
          }
        });
      } catch {
        // Los avisos no deben interrumpir la navegación del arrendador.
      }
    };

    void check();
    const timer = window.setInterval(() => void check(), 15000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [user?.id, user?.role]);

  if (!toasts.length) return null;

  return (
    <div className="request-notifications" role="status" aria-live="polite">
      {toasts.map((toast) => (
        <div className="request-toast" key={toast.id}>
          <span className="request-toast-icon"><Bell size={18} /></span>
          <div className="request-toast-copy">
            <strong>{toast.title}</strong>
            <p>{toast.body}</p>
            <Link
              to="/panel?tab=recibidas"
              onClick={() => setToasts((current) => current.filter((item) => item.id !== toast.id))}
            >
              Ver solicitud →
            </Link>
          </div>
          <button
            type="button"
            onClick={() => setToasts((current) => current.filter((item) => item.id !== toast.id))}
            aria-label="Cerrar aviso"
          >
            <X size={16} />
          </button>
        </div>
      ))}
    </div>
  );
}
