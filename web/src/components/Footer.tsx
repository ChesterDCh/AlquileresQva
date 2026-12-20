import { Link } from 'react-router-dom';
import { useAuth } from '../auth';
import { Brand } from './Brand';
import { asset } from '../assets';
import { APK_DOWNLOAD_URL } from '../constants';

export function Footer() {
  const { user } = useAuth();
  const isArrendador = user?.role === 'ARRENDADOR';

  return (
    <footer className="site-footer">
      <div className="container footer-inner">
        <div className="footer-group footer-group-left">
          <Brand footer />
          <p className="muted">Encuentra tu próximo hogar sin complicaciones.</p>
          <div className="footer-links">
            <Link to="/">Explorar propiedades</Link>
            {isArrendador && <Link to="/panel?tab=publicar">Publicar una propiedad</Link>}
            {user && (
              <Link to={isArrendador ? '/panel?tab=recibidas' : '/panel?tab=mias'}>
                Mis solicitudes
              </Link>
            )}
            <Link to="/soporte">Contactar a Soporte Técnico</Link>
          </div>
        </div>
        <img src={asset('marca-pais.jpg')} alt="Marca paisa" className="footer-flag" />
        <div className="footer-group footer-group-right">
          <div className="footer-legal">
            <Link to="/aviso-legal">Aviso Legal</Link>
            <Link to="/privacidad">Política de privacidad</Link>
            <Link to="/condiciones">Condiciones de uso</Link>
          </div>
        </div>
      </div>
      <div className="apk-marquee apk-marquee-footer" role="status">
        <a href={APK_DOWNLOAD_URL} target="_blank" rel="noreferrer">
          📲 Descarga la app AlquileresQva 1.5 · Explorar, Solicitudes, Publicar, Notificaciones y Entrar/Salir
        </a>
      </div>
      <div className="container footer-bottom">
        © {new Date().getFullYear()} AlquileresQva · Creado y desarrollado por Yesterman Duboys
      </div>
    </footer>
  );
}
