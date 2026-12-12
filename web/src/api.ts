export const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';
const BASE_URL = API_BASE_URL;
const TOKEN_KEY = 'rentafacil_token';
const CHALLENGE_KEY = 'rentafacil_challenge_token';
const RESET_KEY = 'rentafacil_reset_token';

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export function getChallengeToken(): string | null {
  return sessionStorage.getItem(CHALLENGE_KEY);
}

export function setChallengeToken(token: string | null): void {
  if (token) sessionStorage.setItem(CHALLENGE_KEY, token);
  else sessionStorage.removeItem(CHALLENGE_KEY);
}

export function getResetToken(): string | null {
  return sessionStorage.getItem(RESET_KEY);
}

export function setResetToken(token: string | null): void {
  if (token) sessionStorage.setItem(RESET_KEY, token);
  else sessionStorage.removeItem(RESET_KEY);
}

interface ApiErrorBody {
  error?: string;
  details?: { field: string; message: string }[];
}

async function request<T>(path: string, options: RequestInit, token: string | null): Promise<T> {
  const response = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string> | undefined),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });

  const body = (await response.json().catch(() => ({}))) as T & ApiErrorBody;

  if (!response.ok) {
    const detail = body.details?.map((d) => d.message).join(', ');
    throw new Error(detail || body.error || 'Ocurrió un error. Intenta de nuevo.');
  }

  return body;
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  return request<T>(path, options, getToken());
}

/** Llamadas con el token temporal de recuperación, nunca con la sesión normal. */
export async function apiWithToken<T>(
  path: string,
  token: string | null,
  options: RequestInit = {},
): Promise<T> {
  return request<T>(path, options, token);
}

export function buildQuery(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== '' && value !== null) search.set(key, String(value));
  });
  const query = search.toString();
  return query ? `?${query}` : '';
}
