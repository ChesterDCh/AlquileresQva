import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { LoaderCircle } from 'lucide-react';
import { useAuth } from '../auth';

export function OAuthCallback() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { finishOAuth } = useAuth();
  const [error, setError] = useState('');
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const providerError = searchParams.get('error');
    if (providerError) {
      setError(providerError);
      return;
    }

    const token = searchParams.get('token');
    if (!token) {
      setError('No recibimos la confirmación del proveedor. Intenta entrar de nuevo.');
      return;
    }

    void finishOAuth(token)
      .then(() => navigate('/', { replace: true }))
      .catch((err: Error) => setError(err.message));
  }, [finishOAuth, navigate, searchParams]);

  return (
    <div className="container section auth-callback">
      <div className="auth-card">
        {error ? (
          <>
            <h1>No se pudo completar el acceso</h1>
            <div className="alert alert-error">{error}</div>
            <Link to="/acceso" className="btn btn-primary btn-block">
              Volver a iniciar sesión
            </Link>
          </>
        ) : (
          <>
            <LoaderCircle className="spin" size={30} />
            <h1>Entrando…</h1>
            <p className="muted">Estamos confirmando tu cuenta. Un momento.</p>
          </>
        )}
      </div>
    </div>
  );
}
