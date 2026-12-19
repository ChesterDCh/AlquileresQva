import { useState, type FormEvent } from 'react';
import { AlertTriangle, Pencil, Trash2, X } from 'lucide-react';
import { api } from '../api';
import { cubanProvinces } from '../constants';
import type { Currency, LandlordType, Property, PropertyType, RentalType } from '../types';

export type AdminPropertyMode = 'edit' | 'delete';

export type AdminPropertyTarget = Pick<
  Property,
  | 'id'
  | 'title'
  | 'description'
  | 'type'
  | 'rentalType'
  | 'landlordType'
  | 'currency'
  | 'price'
  | 'city'
  | 'address'
  | 'bedrooms'
  | 'bathrooms'
  | 'area'
  | 'available'
  | 'adminPolicy'
>;

interface AdminPropertyModalProps {
  property: AdminPropertyTarget;
  mode: AdminPropertyMode;
  onClose: () => void;
  onSaved: (message: string) => void;
}

export function AdminPropertyModal({ property, mode, onClose, onSaved }: AdminPropertyModalProps) {
  const [form, setForm] = useState({
    title: property.title,
    description: property.description,
    type: property.type as PropertyType,
    rentalType: (property.rentalType || 'MONTHS') as RentalType,
    landlordType: (property.landlordType || 'DIVISA') as LandlordType,
    currency: (property.currency || 'CUP') as Currency,
    price: String(property.price),
    city: property.city,
    address: property.address,
    bedrooms: String(property.bedrooms),
    bathrooms: property.bathrooms === null || property.bathrooms === undefined ? '' : String(property.bathrooms),
    area: property.area === null || property.area === undefined ? '' : String(property.area),
    available: property.available,
  });
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const canDelete = property.adminPolicy?.canDelete === true;
  const deleteReason = property.adminPolicy?.reason;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (mode === 'delete') {
        await api(`/properties/${property.id}`, {
          method: 'DELETE',
          body: JSON.stringify({ reason }),
        });
        onSaved(`Publicación «${property.title}» eliminada de la página principal.`);
      } else {
        const data = await api<{ changes?: string[] }>(`/properties/${property.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            title: form.title,
            description: form.description,
            type: form.type,
            rentalType: form.rentalType,
            landlordType: form.landlordType,
            currency: form.currency,
            price: Number(form.price),
            city: form.city,
            address: form.address,
            bedrooms: Number(form.bedrooms),
            bathrooms: form.bathrooms === '' ? undefined : Number(form.bathrooms),
            area: form.area === '' ? undefined : Number(form.area),
            available: form.available,
            reason,
          }),
        });
        onSaved(
          `Publicación «${property.title}» actualizada. ${
            data.changes?.length ? `Cambios: ${data.changes.join(' · ')}` : ''
          }`,
        );
      }
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={mode === 'edit' ? 'Editar publicación' : 'Eliminar publicación'}>
      <div className="modal-card admin-property-modal">
        <button type="button" className="modal-close" onClick={onClose} aria-label="Cerrar">
          <X size={18} />
        </button>
        <div className="reservation-head">
          {mode === 'edit' ? <Pencil size={20} /> : <Trash2 size={20} />}
          <h2>{mode === 'edit' ? 'Editar publicación' : 'Eliminar publicación'}</h2>
        </div>
        <p className="muted admin-property-subject">{property.title}</p>

        {mode === 'delete' ? (
          <form onSubmit={submit} className="publish-form">
            {!canDelete && (
              <div className="alert alert-error full">
                <AlertTriangle size={16} />{' '}
                {deleteReason || 'Esta publicación no se puede eliminar según su estado actual.'}
              </div>
            )}
            {canDelete && (
              <div className="admin-delete-note full">
                La publicación dejará de mostrarse en la página principal y solo quedará visible
                para quien la publicó, con el motivo indicado.
              </div>
            )}
            <label className="full">
              <span>Motivo de la eliminación *</span>
              <textarea
                required
                minLength={3}
                maxLength={500}
                rows={3}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="Explica por qué se elimina la publicación"
              />
            </label>
            {error && <div className="alert alert-error full">{error}</div>}
            <div className="admin-modal-actions full">
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-danger" disabled={busy || !canDelete}>
                <Trash2 size={16} /> {busy ? 'Eliminando…' : 'Eliminar publicación'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={submit} className="publish-form">
            <label className="full">
              <span>Título *</span>
              <input
                required
                minLength={4}
                value={form.title}
                onChange={(event) => setForm({ ...form, title: event.target.value })}
              />
            </label>
            <label className="full">
              <span>Descripción *</span>
              <textarea
                required
                minLength={10}
                rows={4}
                value={form.description}
                onChange={(event) => setForm({ ...form, description: event.target.value })}
              />
            </label>
            <label>
              <span>Tipo *</span>
              <select
                value={form.type}
                onChange={(event) => setForm({ ...form, type: event.target.value as PropertyType })}
              >
                <option value="APARTMENT">Apartamento</option>
                <option value="HOUSE">Casa</option>
              </select>
            </label>
            <label>
              <span>Tipo de renta *</span>
              <select
                value={form.rentalType}
                onChange={(event) => setForm({ ...form, rentalType: event.target.value as RentalType })}
              >
                <option value="HOURLY">Por hora</option>
                <option value="DAILY">Por días</option>
                <option value="MONTHS">Por meses</option>
                <option value="INDEFINITE">Tiempo indefinido</option>
              </select>
            </label>
            <label>
              <span>Arrendador *</span>
              <select
                value={form.landlordType}
                onChange={(event) => setForm({ ...form, landlordType: event.target.value as LandlordType })}
              >
                <option value="DIVISA">Arrendador Divisa</option>
                <option value="MONEDA_NACIONAL">Arrendador Moneda Nacional</option>
                <option value="VACACIONAL">Arrendador Vacacional</option>
              </select>
            </label>
            <label>
              <span>Precio de Alquiler *</span>
              <input
                type="number"
                required
                min={1}
                value={form.price}
                onChange={(event) => setForm({ ...form, price: event.target.value })}
              />
            </label>
            <label>
              <span>Moneda *</span>
              <select
                value={form.currency}
                onChange={(event) => setForm({ ...form, currency: event.target.value as Currency })}
              >
                <option value="CUP">CUP</option>
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
              </select>
            </label>
            <label>
              <span>Provincia *</span>
              <select
                required
                value={form.city}
                onChange={(event) => setForm({ ...form, city: event.target.value })}
              >
                <option value="">Selecciona una provincia</option>
                {cubanProvinces.map((province) => (
                  <option key={province} value={province}>{province}</option>
                ))}
              </select>
            </label>
            <label>
              <span>Dirección *</span>
              <input
                required
                value={form.address}
                onChange={(event) => setForm({ ...form, address: event.target.value })}
              />
            </label>
            <label>
              <span>Cuartos</span>
              <input
                type="number"
                min={0}
                value={form.bedrooms}
                onChange={(event) => setForm({ ...form, bedrooms: event.target.value })}
              />
            </label>
            <label>
              <span>Baños</span>
              <input
                type="number"
                min={0}
                value={form.bathrooms}
                onChange={(event) => setForm({ ...form, bathrooms: event.target.value })}
              />
            </label>
            <label>
              <span>Área (m²)</span>
              <input
                type="number"
                min={1}
                value={form.area}
                onChange={(event) => setForm({ ...form, area: event.target.value })}
              />
            </label>
            <label className="admin-available-toggle">
              <input
                type="checkbox"
                checked={form.available}
                onChange={(event) => setForm({ ...form, available: event.target.checked })}
              />
              <span>Publicación disponible</span>
            </label>
            <label className="full">
              <span>Motivo de la edición *</span>
              <textarea
                required
                minLength={3}
                maxLength={500}
                rows={3}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="Explica qué cambió y por qué. El arrendador verá este aviso."
              />
            </label>
            {error && <div className="alert alert-error full">{error}</div>}
            <div className="admin-modal-actions full">
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                <Pencil size={16} /> {busy ? 'Guardando…' : 'Guardar cambios'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
