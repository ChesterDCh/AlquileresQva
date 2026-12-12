import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Send } from 'lucide-react';
import { api } from '../api';

type ReportType = 'FALLO' | 'VIOLACION' | 'OTRO';

export function Support() {
  const [form, setForm] = useState({
    name: '',
    contact: '',
    type: 'FALLO' as ReportType,
    description: '',
  });
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSending(true);
    setNotice('');
    setError('');
    try {
      const data = await api<{ message: string }>('/support/report', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      setNotice(data.message);
      setForm({ name: '', contact: '', type: 'FALLO', description: '' });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="container section legal-page">
      <div className="page-heading">
        <span className="eyebrow">Estamos para ayudarte</span>
        <h1>Contactar a Soporte Técnico</h1>
        <p className="muted">
          Informa un fallo o una violación de derechos. Tu mensaje llega directamente al equipo
          administrador por WhatsApp.
        </p>
      </div>

      <div className="panel-card support-card">
        {notice && <div className="alert alert-success">{notice}</div>}
        {error && <div className="alert alert-error">{error}</div>}

        <form className="auth-form" onSubmit={submit}>
          <label>
            <span>Nombre *</span>
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Tu nombre"
            />
          </label>
          <label>
            <span>Teléfono o correo *</span>
            <input
              required
              value={form.contact}
              onChange={(e) => setForm({ ...form, contact: e.target.value })}
              placeholder="Para poder responderte"
            />
          </label>
          <label>
            <span>Tipo de reporte *</span>
            <select
              value={form.type}
              onChange={(e) => setForm({ ...form, type: e.target.value as ReportType })}
            >
              <option value="FALLO">Informar un Fallo</option>
              <option value="VIOLACION">Violación de Derechos</option>
              <option value="OTRO">Otro asunto</option>
            </select>
          </label>
          <label>
            <span>Descripción del reporte *</span>
            <textarea
              required
              rows={7}
              minLength={15}
              maxLength={2000}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Cuéntanos qué ocurrió, qué propiedad o anuncio está implicado y qué fecha tuvo lugar."
            />
          </label>
          <button className="btn btn-primary btn-block" type="submit" disabled={sending}>
            <Send size={17} /> {sending ? 'Enviando…' : 'Enviar reporte'}
          </button>
        </form>

        <p className="muted support-hint">
          Para asuntos urgentes relacionados con tu seguridad, contacta también con las autoridades
          competentes. Revisa nuestras <Link to="/condiciones">Condiciones de uso</Link>.
        </p>
      </div>
    </div>
  );
}
