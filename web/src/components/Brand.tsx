import { Link } from 'react-router-dom';
import { asset } from '../assets';

const icons = [
  { src: asset('Alquiler.jpg'), alt: 'AlquileresQva' },
];

export function Brand({ footer = false }: { footer?: boolean }) {
  return (
    <Link to="/" className={`brand${footer ? ' brand-footer' : ''}`} aria-label="AlquileresQva, ir al inicio">
      <span className="brand-icons">
        {icons.map((icon) => (
          <img key={icon.src} src={icon.src} alt={icon.alt} title={icon.alt} />
        ))}
      </span>
      <span>
        Alquileres<b>Qva</b>
      </span>
    </Link>
  );
}
