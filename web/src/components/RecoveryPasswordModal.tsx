import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, CreditCard, KeyRound, Lock, ShieldCheck, X } from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../auth';
import type { RecoveryStatus } from '../types';

interface Props {
  recovery: RecoveryStatus;
  onClose: () => void;
}

/** Panel que se abre al tocar el aviso «ya puedes crear una nueva contraseña». */
export function RecoveryPasswordModal({ recovery, onClose }: Props) {
  const { refreshRecovery } = useAuth();
  const [last5, setLast5] = useState('');
  const [codeTail, setCodeTail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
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
    if (password.length < 8) {
      setError('La contraseña debe tener al menos 8 caracteres.');
      return;
    }
    if (password !== confirm) {
      setError('Las contraseñas no coinciden.');
      return;
    }

    setSaving(true);
    try {
      const data = await api<{ message: string }>('/recovery/save-password', {
        method: 'POST',
        body: JSON.stringify({ last5, codeTail: codeTail.toUpperCase(), password }),
      });
      setNotice(data.message);
      setPassword('');
      setConfirm('');
      setLast5('');
      setCodeTail('');
      await refreshRecovery();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal-card recovery-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="recovery-password-title"
        onClick={(event) => event.stopPropagation()}
      >
        <button className="modal-close" onClick={onClose} aria-label="Cerrar">
          <X size={18} />
        </button>
        <span className="eyebrow">Recuperación aprobada</span>
        <h2 id="recovery-password-title">ya puedes crear una nueva contraseña</h2>
        <p className="muted">
          Escribe la combinación que enviamos por WhatsApp y elige tu contraseña definitiva. Hasta
          guardarla no puedes publicar ni reservar alojamientos.
        </p>

        {notice && <div className="alert alert-success">{notice}</div>}
        {error && <div className="alert alert-error">{error}</div>}

        <div className="recovery-step-note">
          <ShieldCheck size={17} />
          <span>
            Combinación enviada por WhatsApp
            {recovery.expiresAt && <> · válida hasta {new Date(recovery.expiresAt).toLocaleString()}</>}.
            Si no la tienes, solicítala de nuevo en <Link to="/recuperar">Recuperar cuenta</Link>.
          </span>
        </div>

        <form className="auth-form recovery-confirm-form" onSubmit={submit} noValidate>
          <label>
            <span>Últimos 5 números del carnet *</span>
            <div className="input-icon">
              <CreditCard size={16} />
              <input
                required
                inputMode="numeric"
                maxLength={5}
                value={last5}
                onChange={(event) => setLast5(event.target.value.replace(/\D/g, '').slice(0, 5))}
                placeholder="12345"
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
                onChange={(event) =>
                  setCodeTail(
                    event.target.value.replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase(),
                  )
                }
                placeholder="ABC123"
              />
            </div>
          </label>
          <label>
            <span>Contraseña nueva *</span>
            <div className="input-icon">
              <KeyRound size={16} />
              <input
                type="password"
                minLength={8}
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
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
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                placeholder="Repite la contraseña"
              />
            </div>
          </label>
          <button className="btn btn-primary btn-block" type="submit" disabled={saving}>
            <CheckCircle2 size={17} /> {saving ? 'Guardando…' : 'Guardar nueva contraseña'}
          </button>
        </form>
      </div>
    </div>
  );
}
