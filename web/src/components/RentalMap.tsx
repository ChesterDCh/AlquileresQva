import { useEffect, useMemo, useRef, useState } from 'react';
import { LocateFixed, MapPin } from 'lucide-react';

/** Centro de referencia: La Habana, igual que el enlace de Google Maps compartido. */
const DEFAULT_CENTER = { lat: 23.0881618, lng: -82.3853062 };
/** Distancia mínima (en grados, ~500 m) para recargar el mapa al moverse. */
const MOVE_THRESHOLD = 0.005;

interface Coords {
  lat: number;
  lng: number;
}

function embedUrl(center: Coords): string {
  const ll = `${center.lat.toFixed(5)},${center.lng.toFixed(5)}`;
  return `https://www.google.com/maps?q=rentas%20y%20alquileres&ll=${ll}&z=13&hl=es&output=embed`;
}

function openUrl(center: Coords): string {
  const at = `@${center.lat.toFixed(5)},${center.lng.toFixed(5)},13z`;
  return `https://www.google.com/maps/search/rentas/${at}?hl=es`;
}

/**
 * Mapa de Google con las rentas y alquileres cercanos. Se centra en la
 * ubicación del usuario (GPS, datos móviles o Wi-Fi) y se actualiza cuando
 * el dispositivo informa un desplazamiento.
 */
export function RentalMap() {
  const [center, setCenter] = useState<Coords>(DEFAULT_CENTER);
  const [live, setLive] = useState(false);
  const [status, setStatus] = useState('Ubicación de referencia: La Habana');
  const centerRef = useRef<Coords>(DEFAULT_CENTER);
  const liveRef = useRef(false);

  useEffect(() => {
    if (!('geolocation' in navigator)) {
      setStatus('Este dispositivo no ofrece ubicación; se muestra La Habana.');
      return;
    }

    const watch = navigator.geolocation.watchPosition(
      (position) => {
        const next = { lat: position.coords.latitude, lng: position.coords.longitude };
        const moved =
          Math.abs(next.lat - centerRef.current.lat) +
          Math.abs(next.lng - centerRef.current.lng);
        if (liveRef.current && moved < MOVE_THRESHOLD) return;

        centerRef.current = next;
        liveRef.current = true;
        setCenter(next);
        setLive(true);
        setStatus('Mapa actualizado con GPS, datos móviles o Wi-Fi cercana.');
      },
      () => {
        liveRef.current = false;
        setLive(false);
        setStatus('No se pudo leer tu ubicación; se muestra La Habana.');
      },
      { enableHighAccuracy: true, maximumAge: 15000, timeout: 12000 },
    );

    return () => navigator.geolocation.clearWatch(watch);
  }, []);

  const src = useMemo(() => embedUrl(center), [center]);
  const external = useMemo(() => openUrl(center), [center]);

  return (
    <div className="search-panel map-panel">
      <div className="map-heading">
        <span className="map-title"><MapPin size={18} /> Rentas y alquileres cerca de ti</span>
        <span className={`map-live${live ? ' active' : ''}`}>
          <LocateFixed size={14} /> {live ? 'En vivo' : 'La Habana'}
        </span>
      </div>
      <iframe
        className="map-frame"
        title="Mapa de rentas y alquileres"
        src={src}
        loading="lazy"
        referrerPolicy="no-referrer-when-downgrade"
        allowFullScreen
      />
      <div className="map-footer">
        <p className="map-status">{status}</p>
        <a className="map-link" href={external} target="_blank" rel="noreferrer">
          Abrir en Google Maps
        </a>
      </div>
    </div>
  );
}
