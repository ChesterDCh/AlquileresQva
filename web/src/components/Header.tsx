import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { BellRing, ClipboardList, Heart, LayoutDashboard, LogOut, PlusCircle } from 'lucide-react';

import { useAuth } from '../auth';
import { APK_DOWNLOAD_URL } from '../constants';
import { Brand } from './Brand';
import { RecoveryPasswordModal } from './RecoveryPasswordModal';

export function Header() {
  const { user, logout, recovery } = useAuth();
  const navigate = useNavigate();
  const [recoveryOpen, setRecoveryOpen] = useState(false);

  return (
    <header className="site-header">
      <div className="apk-marquee" role="status">
        <a href={APK_DOWNLOAD_URL} target="_blank" rel="noreferrer">
          📲 Descarga AlquileresQva 1.7 para Android · perfil con foto, anuncios destacados y avisos
        </a>
      </div>
      <div className="container header-inner">
        <Brand />

        <nav className="main-nav" aria-label="Navegación principal">
          <NavLink to="/" end className={({ isActive }) => (isActive ? 'active' : '')}>
            Explorar
          </NavLink>
          {user?.role === 'ARRENDADOR' && (
            <NavLink
              to="/panel?tab=publicar"
              className={({ isActive }) => (isActive ? 'active' : '')}
            >
              <PlusCircle size={16} /> Publicar
            </NavLink>
          )}
          {(user?.role === 'GESTOR' || user?.role === 'ADMIN') && (
            <NavLink to="/admin" className={({ isActive }) => (isActive ? 'active' : '')}>
              <LayoutDashboard size={16} /> Panel de control
            </NavLink>
          )}
          {user && user.role !== 'GESTOR' && user.role !== 'ADMIN' && (
            <NavLink
              to={user.role === 'ARRENDADOR' ? '/panel?tab=recibidas' : '/panel?tab=mias'}
              className={({ isActive }) => (isActive ? 'active' : '')}
            >
              <ClipboardList size={16} /> Solicitudes
            </NavLink>
          )}
        </nav>

        <div className="header-actions">
          {user ? (
            <>
              <Link to="/panel?tab=favoritos" className="icon-link" title="Favoritos">
                <Heart size={19} />
              </Link>
              {recovery?.reviewed && (
                <button
                  type="button"
                  className="recovery-alert-pill"
                  onClick={() => setRecoveryOpen(true)}
                  title={recovery.notification || 'ya puedes crear una nueva contraseña'}
                >
                  <BellRing size={15} /> ya puedes crear una nueva contraseña
                </button>
              )}
              <Link
                to="/panel?tab=perfil"
                className="user-pill"
                title={`${user.name}${user.nick ? ` (@${user.nick})` : ''} · Editar perfil`}
              >
                {user.avatarUrl ? (
                  <img src={user.avatarUrl} alt="" className="user-pill-avatar" />
                ) : (
                  <span className="user-pill-initial">{user.name.charAt(0).toUpperCase()}</span>
                )}
                <span className="user-pill-name">{user.name.split(' ')[0]}</span>
              </Link>
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  logout();
                  navigate('/');
                }}
                title="Cerrar sesión"
              >
                <LogOut size={16} /> <span className="hide-mobile">Salir</span>
              </button>
            </>
          ) : (
            <>
              <Link to="/acceso" className="btn btn-ghost btn-sm">
                Iniciar sesión
              </Link>
              <Link to="/acceso?mode=register" className="btn btn-primary btn-sm">
                Crear cuenta
              </Link>
            </>
          )}
        </div>
      </div>
      {recoveryOpen && recovery?.reviewed && (
        <RecoveryPasswordModal recovery={recovery} onClose={() => setRecoveryOpen(false)} />
      )}
    </header>
  );
}
