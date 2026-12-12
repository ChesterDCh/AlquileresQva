import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  CreditCard,
  KeyRound,
  Mail,
  Phone,
  ShieldCheck,
  Smartphone,
  Trash2,
} from 'lucide-react';
import {
  api,
  apiWithToken,
  getChallengeToken,
  setChallengeToken,
  setResetToken,
} from '../api';

interface PendingApplication {
  id: string;
  status: string;
  createdAt: string;
  property: { id: string; title: string; price: number; currency: string; city: string };
  tenant: { id: string; name: string; phone: string | null };
}

type Step = 'request' | 'challenge' | 'confirm';

const emptyForm = { identityCard: '', email: '', phone: '', message: '' };

export function Recovery() {
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>('request');
  const [form, setForm] = useState(emptyForm);
  const [last5, setLast5] = useState('');
  const [codeTail, setCodeTail] = useState('');
  const [challengeToken, setToken] = useState<string | null>(getChallengeToken());
  const [expiresAt, setExpiresAt] = useState('');
  const [pending, setPending] = useState<PendingApplication[]>([]);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!challengeToken) return;
    setStep('confirm');
    void apiWithToken<{ items: PendingApplication[] }>('/recovery/pending-applications', challengeToken)
      .then((data) => setPending(data.items))
      .catch((err: Error) => setError(err.message));
  }, [challengeToken]);

  async function submitRequest(event: FormEvent) {
    event.preventDefault();
    setError('');
    setNotice('');

    if (!/^\d{11}$/.test(form.identityCard)) {
      setError('El carnet debe tener 11 números.');
      return;
    }

    setSending(true);
    try {
      const data = await api<{ message: string }>('/recovery/request', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      setNotice(data.message);
      setLast5(form.identityCard.slice(-5));
      setForm(emptyForm);
      setStep('challenge');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  }

  async function requestChallenge(event: FormEvent) {
    event.preventDefault();
    setError('');
    setNotice('');
    if (!/^\d{5}$/.test(last5)) {
      setError('Escribe los últimos 5 números del carnet.');
      return;
    }
    setSending(true);
    try {
      const data = await api<{
        ok: boolean;
        token: string;
        expiresAt: string;
        message: string;
        adminSent: boolean;
      }>('/recovery/challenge', {
        method: 'POST',
        body: JSON.stringify({ last5 }),
      });
      setChallengeToken(data.token);
      setToken(data.token);
      setExpiresAt(data.expiresAt);
      setNotice(
        data.adminSent
          ? data.message
          : `${data.message} El aviso al administrador no pudo confirmarse.`,
      );
      const list = await apiWithToken<{ items: PendingApplication[] }>(
        '/recovery/pending-applications',
        data.token,
      );
      setPending(list.items);
      setStep('confirm');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  }

  async function removeProperty(id: string) {
    if (pendingDeleteId !== id) {
      setPendingDeleteId(id);
      setError('');
      return;
    }
    setSending(true);
    setError('');
    try {
      await apiWithToken(`/recovery/properties/${id}`, challengeToken, { method: 'DELETE' });
      setPending((items) => items.filter((item) => item.property.id !== id));
      setPendingDeleteId(null);
      setNotice('Publicación eliminada.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  }

  async function confirmRecovery(event: FormEvent) {
    event.preventDefault();
    setError('');
    setNotice('');
    if (!/^\d{5}$/.test(last5)) {
      setError('Escribe los últimos 5 números del carnet.');
      return;
    }
    if (!/^[A-Za-z0-9]{6}$/.test(codeTail)) {
      setError('Escribe los 6 últimos caracteres del código de contrato.');
      return;
    }
    setSending(true);
    try {
      const data = await api<{
        ok: boolean;
        resetToken: string;
        emailSentTo: string | null;
        message: string;
      }>('/recovery/confirm', {
        method: 'POST',
        body: JSON.stringify({ last5, codeTail: codeTail.toUpperCase() }),
      });
      setResetToken(data.resetToken);
      setChallengeToken(null);
      setToken(null);
      navigate('/acceso?mode=reset', {
        replace: true,
        state: { recovered: true, emailSentTo: data.emailSentTo },
      });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="container section legal-page">
      <div className="page-heading">
        <span className="eyebrow">Acceso seguro</span>
        <h1>Recuperar cuenta</h1>
        <p className="muted">
          Identifícate con tu carnet. Después de 30 minutos podrás solicitar la combinación por
          WhatsApp y restablecer tu cuenta.
        </p>
      </div>

      <div className="panel-card support-card">
        {notice && <div className="alert alert-success">{notice}</div>}
        {error && <div className="alert alert-error">{error}</div>}

        {step === 'request' && (
          <form className="auth-form" onSubmit={submitRequest} noValidate>
            <label>
              <span>Carnet de identidad *</span>
              <div className="input-icon">
                <CreditCard size={16} />
                <input
                  required
                  inputMode="numeric"
                  maxLength={11}
                  value={form.identityCard}
                  onChange={(e) =>
                    setForm({ ...form, identityCard: e.target.value.replace(/\D/g, '') })
                  }
                  placeholder="11 números"
                />
              </div>
            </label>
            <label>
              <span>Correo de recuperación (opcional)</span>
              <div className="input-icon">
                <Mail size={16} />
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="donde quieres recibir la respuesta"
                />
              </div>
            </label>
            <label>
              <span>Teléfono (opcional)</span>
              <div className="input-icon">
                <Phone size={16} />
                <input
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="Tu número de contacto"
                />
              </div>
            </label>
            <label>
              <span>Detalle adicional (opcional)</span>
              <textarea
                rows={4}
                maxLength={1000}
                value={form.message}
                onChange={(e) => setForm({ ...form, message: e.target.value })}
                placeholder="Cuéntanos qué necesitas recuperar"
              />
            </label>
            <button className="btn btn-recover btn-block" type="submit" disabled={sending}>
              <KeyRound size={17} /> {sending ? 'Enviando…' : 'Recuperar cuenta'}
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => {
                setLast5(form.identityCard.replace(/\D/g, '').slice(-5));
                setStep('challenge');
                setError('');
                setNotice('');
              }}
            >
              Ya envié una solicitud, quiero la combinación
            </button>
          </form>
        )}

        {step === 'challenge' && (
          <form className="auth-form" onSubmit={requestChallenge} noValidate>
            <div className="recovery-step-note">
              <Clock size={17} /> La combinación se habilita 30 minutos después de la solicitud.
            </div>
            <label>
              <span>Últimos 5 números del carnet *</span>
              <div className="input-icon">
                <CreditCard size={16} />
                <input
                  required
                  inputMode="numeric"
                  maxLength={5}
                  value={last5}
                  onChange={(e) => setLast5(e.target.value.replace(/\D/g, '').slice(0, 5))}
                  placeholder="12345"
                />
              </div>
            </label>
            <button className="btn btn-recover btn-block" type="submit" disabled={sending}>
              <Smartphone size={17} /> {sending ? 'Enviando…' : 'Enviar combinación por WhatsApp'}
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => {
                setStep('request');
                setError('');
                setNotice('');
              }}
            >
              Enviar otra solicitud
            </button>
          </form>
        )}

        {step === 'confirm' && (
          <>
            <div className="recovery-step-note">
              <CheckCircle2 size={17} /> Combinación enviada al WhatsApp del usuario y al
              administrador.
              {expiresAt && <span> Válida hasta {new Date(expiresAt).toLocaleString()}.</span>}
            </div>

            <div className="recovery-pending-block">
              <h2>Solicitudes pendientes de aprobación</h2>
              <p className="muted">
                Solo están visibles las solicitudes pendientes. Hasta que valides la combinación no
                puedes editar nada; únicamente puedes eliminar tus publicaciones.
              </p>
              {pending.length === 0 ? (
                <p className="muted">No hay solicitudes pendientes visibles.</p>
              ) : (
                <div className="recovery-pending-list">
                  {pending.map((item) => (
                    <div className="recovery-pending-item" key={item.id}>
                      <div>
                        <strong>{item.property.title}</strong>
                        <small>
                          {item.tenant.name} · {item.property.city}
                        </small>
                      </div>
                      <button
                        className={pendingDeleteId === item.property.id ? 'btn btn-danger btn-sm' : 'btn btn-outline btn-sm'}
                        disabled={sending}
                        onClick={() => void removeProperty(item.property.id)}
                      >
                        <Trash2 size={14} />
                        {pendingDeleteId === item.property.id
                          ? 'Confirmar eliminación'
                          : 'Eliminar publicación'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <form className="auth-form recovery-confirm-form" onSubmit={confirmRecovery} noValidate>
              <label>
                <span>Últimos 5 números del carnet *</span>
                <div className="input-icon">
                  <CreditCard size={16} />
                  <input
                    required
                    inputMode="numeric"
                    maxLength={5}
                    value={last5}
                    onChange={(e) => setLast5(e.target.value.replace(/\D/g, '').slice(0, 5))}
                  />
                </div>
              </label>
              <label>
                <span>Últimos 6 caracteres del código de contrato *</span>
                <div className="input-icon">
                  <ShieldCheck size={16} />
                  <input
                    required
                    maxLength={6}
                    value={codeTail}
                    onChange={(e) => setCodeTail(e.target.value.replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase())}
                    placeholder="ABC123"
                  />
                </div>
              </label>
              <button className="btn btn-recover btn-block" type="submit" disabled={sending}>
                <KeyRound size={17} /> {sending ? 'Validando…' : 'Validar y restablecer cuenta'}
              </button>
            </form>
          </>
        )}

        <p className="muted support-hint">
          <ShieldCheck size={15} /> No compartas tu contraseña. Solo necesitamos tu carnet y la
          combinación recibida por WhatsApp. <Link to="/acceso">Volver a iniciar sesión</Link>.
        </p>
      </div>
    </div>
  );
}
