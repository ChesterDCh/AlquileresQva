import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Camera, CheckCircle2, CreditCard, KeyRound, Lock, Mail, Phone, User } from 'lucide-react';
import { api, apiWithToken, API_BASE_URL, getResetToken, setResetToken } from '../api';
import { useAuth } from '../auth';
import type { LandlordType, User as UserType, UserRole } from '../types';

const emptyForm = {
  name: '',
  email: '',
  nick: '',
  password: '',
  phone: '',
  identityCard: '',
  residentNational: false,
  role: 'INQUILINO' as UserRole,
  landlordType: 'DIVISA' as LandlordType,
};

const invalidIdentity = (value: string) => !/^\d{11}$/.test(value);

export function AuthPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { login, register, finishRecovery, user } = useAuth();
  const location = useLocation();
  const resetState = location.state as { recovered?: boolean; emailSentTo?: string | null } | null;
  const isReset = searchParams.get('mode') === 'reset';
  const [isRegister, setIsRegister] = useState(searchParams.get('mode') === 'register');
  const [resetForm, setResetForm] = useState({ password: '', confirm: '' });
  const [resetReady] = useState(() => Boolean(getResetToken()));
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState('');
  const [identityError, setIdentityError] = useState('');
  const [documentError, setDocumentError] = useState('');
  const [identityDocumentUrl, setIdentityDocumentUrl] = useState('');
  const [uploadingDocument, setUploadingDocument] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [oauthEnabled, setOauthEnabled] = useState<Record<string, boolean>>({});

  const requestedNext = searchParams.get('next') || '/';
  const invertAuthColors = isRegister && form.residentNational;

  useEffect(() => {
    setIsRegister(searchParams.get('mode') === 'register');
  }, [searchParams]);

  useEffect(() => {
    if (user && !isReset) {
      const panelRole = user.role === 'GESTOR' || user.role === 'ADMIN';
      navigate(panelRole && requestedNext === '/' ? '/admin' : requestedNext, {
        replace: true,
      });
    }
  }, [user, isReset, requestedNext, navigate]);

  useEffect(() => {
    let active = true;
    void Promise.all(
      ['google', 'apple', 'facebook'].map(async (provider) => {
        try {
          const response = await fetch(`${API_BASE_URL}/auth/oauth/${provider}/status`);
          const data = (await response.json()) as { enabled?: boolean };
          return [provider, Boolean(data.enabled)] as const;
        } catch {
          return [provider, false] as const;
        }
      }),
    ).then((entries) => {
      if (active) setOauthEnabled(Object.fromEntries(entries));
    });
    return () => {
      active = false;
    };
  }, []);

  async function uploadIdentityPhoto(file: File) {
    setDocumentError('');
    if (!file.type.startsWith('image/')) {
      setDocumentError('Selecciona una foto JPG, PNG o WebP.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setDocumentError('La foto debe pesar menos de 8 MB.');
      return;
    }

    setUploadingDocument(true);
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
      setIdentityDocumentUrl(result.url);
    } catch (err) {
      setDocumentError((err as Error).message);
    } finally {
      setUploadingDocument(false);
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setIdentityError('');
    setDocumentError('');

    if (isRegister) {
      const problems: string[] = [];
      if (form.name.trim().length < 2) problems.push('Escribe tu nombre completo.');
      if (form.phone.trim().length < 8) problems.push('El teléfono es obligatorio.');
      if (form.password.length < 8) problems.push('La contraseña debe tener al menos 8 caracteres.');
      if (form.email && !/^\S+@\S+\.\S+$/.test(form.email)) problems.push('Revisa el correo electrónico.');
      if (invalidIdentity(form.identityCard)) {
        setIdentityError('El carnet debe tener 11 números.');
        problems.push('El carnet de identidad debe tener 11 números.');
      }
      if (!identityDocumentUrl) {
        setDocumentError('Sube una foto de tu carnet de identidad o pasaporte.');
        problems.push('Confirma tu identidad subiendo una foto del carnet o pasaporte.');
      }
      if (problems.length > 0) {
        setError(problems[0]);
        return;
      }
    }

    setSubmitting(true);
    try {
      if (isRegister) {
        await register({
          name: form.name,
          email: form.email,
          nick: form.nick,
          password: form.password,
          phone: form.phone,
          identityCard: form.identityCard,
          identityDocumentUrl,
          role: form.role,
          landlordType: form.landlordType,
          residentNational: form.residentNational,
        });
      } else {
        const loggedUser = await login(form.email, form.password);
        const panelRole = loggedUser.role === 'GESTOR' || loggedUser.role === 'ADMIN';
        navigate(panelRole ? '/admin' : requestedNext, { replace: true });
        return;
      }
      navigate(requestedNext, { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  async function submitReset(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (resetForm.password.length < 8) {
      setError('La contraseña debe tener al menos 8 caracteres.');
      return;
    }
    if (resetForm.password !== resetForm.confirm) {
      setError('Las contraseñas no coinciden.');
      return;
    }
    const token = getResetToken();
    if (!token) {
      setError('El enlace de recuperación no es válido o ya se usó.');
      return;
    }

    setSubmitting(true);
    try {
      const data = await apiWithToken<{ token: string; user: UserType; message: string }>(
        '/auth/reset-password',
        token,
        { method: 'POST', body: JSON.stringify({ password: resetForm.password }) },
      );
      setResetToken(null);
      finishRecovery(data.token, data.user);
      const panelRole = data.user.role === 'GESTOR' || data.user.role === 'ADMIN';
      navigate(panelRole ? '/admin' : '/panel', { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  function fillDemo(identifier: string) {
    setIsRegister(false);
    setForm({ ...emptyForm, email: identifier, password: 'demo1234' });
    setError('');
    setIdentityError('');
    setDocumentError('');
  }

  function startOAuth(provider: 'google' | 'apple' | 'facebook') {
    if (!oauthEnabled[provider]) {
      setError('Este proveedor aún no está configurado en el servidor.');
      return;
    }
    window.location.assign(`${API_BASE_URL}/auth/oauth/${provider}/start`);
  }

  function focusEmailField() {
    setIsRegister(false);
    window.setTimeout(() => document.getElementById('auth-identifier')?.focus(), 0);
  }

  if (isReset) {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <span className="eyebrow">Cuenta restablecida</span>
          <h1>Crea una nueva contraseña</h1>
          <p className="muted">
            La combinación fue validada. Elige una contraseña definitiva para entrar de nuevo.
          </p>

          {resetState?.recovered && (
            <div className="alert alert-success">
              Cuenta restablecida.{' '}
              {resetState.emailSentTo
                ? `También enviamos una contraseña temporal a ${resetState.emailSentTo}.`
                : 'Crea tu contraseña definitiva para continuar.'}
            </div>
          )}
          {!resetReady && (
            <div className="alert alert-error">
              El enlace de recuperación no es válido o ya se usó. Solicita una nueva recuperación.
            </div>
          )}
          {error && <div className="alert alert-error">{error}</div>}

          <form onSubmit={submitReset} className="auth-form" noValidate>
            <label>
              <span>Nueva contraseña *</span>
              <div className="input-icon">
                <KeyRound size={16} />
                <input
                  type="password"
                  minLength={8}
                  required
                  value={resetForm.password}
                  onChange={(e) => setResetForm({ ...resetForm, password: e.target.value })}
                  placeholder="Mínimo 8 caracteres"
                />
              </div>
            </label>
            <label>
              <span>Confirmar contraseña *</span>
              <div className="input-icon">
                <Lock size={16} />
                <input
                  type="password"
                  minLength={8}
                  required
                  value={resetForm.confirm}
                  onChange={(e) => setResetForm({ ...resetForm, confirm: e.target.value })}
                  placeholder="Repite la contraseña"
                />
              </div>
            </label>
            <button className="btn btn-primary btn-block" disabled={submitting || !resetReady}>
              <CheckCircle2 size={17} /> {submitting ? 'Guardando…' : 'Guardar nueva contraseña'}
            </button>
          </form>

          <p className="auth-footer">
            <Link to="/acceso">← Volver a iniciar sesión</Link>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={`auth-page${invertAuthColors ? ' auth-resident' : ''}`}>
      <div className="auth-card">
        <div className="auth-tabs">
          <button
            className={!isRegister ? 'active' : ''}
            onClick={() => { setIsRegister(false); setError(''); }}
          >
            Iniciar sesión
          </button>
          <button
            className={isRegister ? 'active' : ''}
            onClick={() => { setIsRegister(true); setError(''); }}
          >
            Crear cuenta
          </button>
        </div>

        <h1>{isRegister ? 'Crea tu cuenta' : 'Bienvenido de nuevo'}</h1>
        <p className="muted">
          {isRegister
            ? 'Publica propiedades o solicita tu próximo hogar.'
            : 'Entra para gestionar tus propiedades y solicitudes.'}
        </p>

        <form onSubmit={handleSubmit} className="auth-form" noValidate={isRegister}>
          {isRegister && (
            <label>
              <span>Nombre</span>
              <div className="input-icon"><User size={16} />
                <input
                  required
                  minLength={2}
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Tu nombre completo"
                />
              </div>
            </label>
          )}

          <label>
            <span>{isRegister ? 'Correo (opcional)' : 'Correo, teléfono, nick o carnet'}</span>
            <div className="input-icon"><Mail size={16} />
              <input
                id="auth-identifier"
                type={isRegister ? 'email' : 'text'}
                required={!isRegister}
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder={isRegister ? 'tu@correo.com' : 'correo, 55 1234 5678, nick o carnet'}
              />
            </div>
          </label>

          {isRegister && (
            <label>
              <span>Nick (opcional)</span>
              <input
                value={form.nick}
                onChange={(e) => setForm({ ...form, nick: e.target.value })}
                placeholder="Ej. yesterman"
              />
            </label>
          )}

          {isRegister && (
            <label>
              <span>Teléfono *</span>
              <div className="input-icon"><Phone size={16} />
                <input
                  required
                  minLength={8}
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="55 1234 5678"
                />
              </div>
            </label>
          )}

          {isRegister && (
            <label>
              <span>Carnet de identidad (11 números) *</span>
              <div className="input-icon"><CreditCard size={16} />
                <input
                  className={identityError ? 'input-error' : ''}
                  inputMode="numeric"
                  pattern="[0-9]{11}"
                  maxLength={11}
                  required
                  value={form.identityCard}
                  onChange={(e) => {
                    const value = e.target.value.replace(/\D/g, '').slice(0, 11);
                    setForm({ ...form, identityCard: value });
                    setIdentityError(
                      value.length > 0 && invalidIdentity(value) ? 'El carnet debe tener 11 números.' : '',
                    );
                  }}
                  placeholder="12345678901"
                />
              </div>
              {identityError && <small className="field-error">{identityError}</small>}
            </label>
          )}

          <label>
            <span>Contraseña</span>
            <div className="input-icon"><Lock size={16} />
              <input
                type="password"
                required
                minLength={isRegister ? 8 : 1}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder={isRegister ? 'Mínimo 8 caracteres' : 'Tu contraseña'}
              />
            </div>
          </label>

          {isRegister && (
            <>
              <div className="auth-role">
                <span>Tipo de cuenta *</span>
                <div className="auth-role-options">
                  <label className={form.role === 'INQUILINO' ? 'selected' : ''}>
                    <input
                      type="radio"
                      name="role"
                      checked={form.role === 'INQUILINO'}
                      onChange={() => setForm({ ...form, role: 'INQUILINO' })}
                    />
                    <span>Inquilino</span>
                  </label>
                  <label className={form.role === 'ARRENDADOR' ? 'selected' : ''}>
                    <input
                      type="radio"
                      name="role"
                      checked={form.role === 'ARRENDADOR'}
                      onChange={() => setForm({ ...form, role: 'ARRENDADOR' })}
                    />
                    <span>Arrendador</span>
                  </label>
                </div>
              </div>

              {form.role === 'ARRENDADOR' && (
                <label>
                  <span>Tipo de arrendador *</span>
                  <select
                    value={form.landlordType}
                    onChange={(e) => setForm({ ...form, landlordType: e.target.value as LandlordType })}
                  >
                    <option value="DIVISA">Arrendador Divisa</option>
                    <option value="MONEDA_NACIONAL">Arrendador Nacional</option>
                    <option value="VACACIONAL">Arrendador Vacacional</option>
                  </select>
                </label>
              )}

              <div className="identity-upload">
                <span className="field-label">Foto del carnet o pasaporte *</span>
                <label className={`upload-box${documentError ? ' input-error' : ''}`}>
                  <Camera size={18} />
                  <span>
                    {uploadingDocument
                      ? 'Subiendo foto…'
                      : identityDocumentUrl
                        ? 'Foto confirmada · cambiar'
                        : 'Sube una foto legible de tu carnet o pasaporte'}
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
                {identityDocumentUrl && (
                  <div className="identity-preview">
                    <CheckCircle2 size={16} /> Documento listo para verificar.
                  </div>
                )}
                {documentError && <small className="field-error">{documentError}</small>}
              </div>

              <label className="auth-check">
                <input
                  type="checkbox"
                  checked={form.residentNational}
                  onChange={(e) => setForm({ ...form, residentNational: e.target.checked })}
                />
                <span>Soy residente nacional</span>
              </label>
            </>
          )}

          {error && <div className="alert alert-error">{error}</div>}

          <button className="btn btn-primary btn-block" disabled={submitting || uploadingDocument}>
            {submitting ? 'Un momento…' : isRegister ? 'Crear cuenta' : 'Entrar'}
          </button>
        </form>

        {!isRegister && (
          <div className="auth-recovery-link">
            <Link to="/recuperar">Recuperar cuenta</Link>
          </div>
        )}

        {!isRegister && (
          <div className="oauth-section">
            <div className="oauth-divider"><span>o entra con</span></div>
            <div className="oauth-grid">
              <button
                type="button"
                className="oauth-btn"
                disabled={!oauthEnabled.google}
                title={oauthEnabled.google ? 'Continuar con Google' : 'Google no está configurado'}
                onClick={() => startOAuth('google')}
              >
                <span className="oauth-mark google">G</span> Entrar con Google
              </button>
              <button
                type="button"
                className="oauth-btn"
                disabled={!oauthEnabled.apple}
                title={oauthEnabled.apple ? 'Continuar con iCloud' : 'Apple no está configurado'}
                onClick={() => startOAuth('apple')}
              >
                <span className="oauth-mark apple">●</span> Entrar con iCloud
              </button>
              <button
                type="button"
                className="oauth-btn"
                disabled={!oauthEnabled.facebook}
                title={oauthEnabled.facebook ? 'Continuar con Facebook' : 'Facebook no está configurado'}
                onClick={() => startOAuth('facebook')}
              >
                <span className="oauth-mark facebook">f</span> Entrar con Facebook
              </button>
              <button type="button" className="oauth-btn" onClick={focusEmailField}>
                <span className="oauth-mark email"><Mail size={15} /></span> Entrar con correo
              </button>
            </div>
            <small className="oauth-note">
              El acceso social usa el permiso oficial de cada proveedor. Nunca pedimos su contraseña.
            </small>
          </div>
        )}

        {!isRegister && (
          <div className="demo-box">
            <strong>Prueba con una cuenta demo</strong>
            <button onClick={() => fillDemo('arrendador@demo.com')}>
              Arrendador · arrendador@demo.com
            </button>
            <button onClick={() => fillDemo('ana@demo.com')}>
              Arrendador Nacional · ana@demo.com
            </button>
            <button onClick={() => fillDemo('inquilino@demo.com')}>
              Inquilino · inquilino@demo.com
            </button>
            <span>
              Contraseña: demo1234 · También puedes entrar con teléfono, nick o carnet (12345678901).
            </span>
          </div>
        )}

        <p className="auth-footer">
          <Link to="/">← Volver al catálogo</Link>
        </p>
      </div>
    </div>
  );
}
