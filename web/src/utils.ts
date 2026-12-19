import type { ApplicationStatus, Currency, LandlordType, PropertyType, RentalType } from './types';

export function formatPrice(value: number, currency: Currency | string = 'MXN'): string {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency,
    maximumFractionDigits: currency === 'CUP' ? 2 : 0,
  }).format(value);
}

export function formatDate(value?: string | null): string {
  if (!value) return '—';
  return new Intl.DateTimeFormat('es-MX', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(value));
}

/** Fecha de publicación en lenguaje natural: minutos, horas o días. */
export function formatRelativeTime(value?: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  const elapsed = Date.now() - date.getTime();
  if (Number.isNaN(elapsed)) return '—';
  if (elapsed < 60_000) return 'Ahora mismo';

  const minutes = Math.floor(elapsed / 60_000);
  if (minutes < 60) return `Hace ${minutes} ${minutes === 1 ? 'minuto' : 'minutos'}`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Hace ${hours} ${hours === 1 ? 'hora' : 'horas'}`;

  const days = Math.floor(hours / 24);
  if (days < 30) return `Hace ${days} ${days === 1 ? 'día' : 'días'}`;

  return formatDate(value);
}

export const typeLabel: Record<PropertyType, string> = {
  APARTMENT: 'Apartamento',
  HOUSE: 'Casa',
};

export const rentalTypeLabel: Record<RentalType, string> = {
  HOURLY: 'Por hora',
  DAILY: 'Por días',
  MONTHS: 'Por meses',
  INDEFINITE: 'Tiempo indefinido',
};

export const landlordTypeLabel: Record<LandlordType, string> = {
  DIVISA: 'Arrendador Divisa',
  MONEDA_NACIONAL: 'Arrendador Moneda Nacional',
  VACACIONAL: 'Arrendador Vacacional',
};

export const statusLabel: Record<ApplicationStatus, string> = {
  PENDING: 'Pendiente',
  APPROVED: 'Aprobada',
  REJECTED: 'Rechazada',
};
