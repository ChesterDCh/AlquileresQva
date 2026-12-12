import { getToken } from './storage';

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
const BASE_URL = env?.EXPO_PUBLIC_API_URL || 'http://localhost:4000/api';

interface ApiErrorBody {
  error?: string;
  details?: { field: string; message: string }[];
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = await getToken();
  const response = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });

  const body = (await response.json().catch(() => ({}))) as T & ApiErrorBody;
  if (!response.ok) {
    throw new Error(body.details?.map((d) => d.message).join(', ') || body.error || 'Error de conexión');
  }
  return body;
}

export function buildQuery(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== '' && value !== null) search.set(key, String(value));
  });
  const query = search.toString();
  return query ? `?${query}` : '';
}

export const formatPrice = (value: number) =>
  new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 }).format(value);

export const typeLabel = (type: string) => (type === 'HOUSE' ? 'Casa' : 'Apartamento');
