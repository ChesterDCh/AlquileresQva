import { createPublicKey, createVerify } from 'node:crypto';
import jwt from 'jsonwebtoken';

export type OAuthProvider = 'google' | 'apple' | 'facebook';

export interface OAuthProfile {
  provider: OAuthProvider;
  providerId: string;
  name: string;
  email?: string;
  location?: string;
}

const secret = process.env.JWT_SECRET || 'dev-secret-change-me';
const apiBase = process.env.OAUTH_API_BASE || 'http://localhost:4000';

export const oauthRedirectUri = (provider: OAuthProvider) =>
  `${apiBase}/api/auth/oauth/${provider}/callback`;

function env(name: string): string {
  return process.env[name] || '';
}

export function isOAuthConfigured(provider: OAuthProvider): boolean {
  if (provider === 'google') return Boolean(env('GOOGLE_CLIENT_ID') && env('GOOGLE_CLIENT_SECRET'));
  if (provider === 'facebook') return Boolean(env('FACEBOOK_APP_ID') && env('FACEBOOK_APP_SECRET'));
  return Boolean(
    env('APPLE_CLIENT_ID') &&
      env('APPLE_TEAM_ID') &&
      env('APPLE_KEY_ID') &&
      env('APPLE_PRIVATE_KEY'),
  );
}

export function createOAuthState(provider: OAuthProvider): { state: string; nonce: string } {
  const nonce = Math.random().toString(36).slice(2) + Date.now().toString(36);
  const state = jwt.sign({ provider, nonce, purpose: 'oauth-login' }, secret, { expiresIn: '10m' });
  return { state, nonce };
}

export function verifyOAuthState(
  token: unknown,
  provider: OAuthProvider,
): { nonce: string } | null {
  if (typeof token !== 'string') return null;
  try {
    const payload = jwt.verify(token, secret) as jwt.JwtPayload;
    if (payload.provider !== provider || payload.purpose !== 'oauth-login') return null;
    return { nonce: String(payload.nonce || '') };
  } catch {
    return null;
  }
}

export function authorizationUrl(provider: OAuthProvider, state: string, nonce: string): string {
  if (provider === 'google') {
    const params = new URLSearchParams({
      client_id: env('GOOGLE_CLIENT_ID'),
      redirect_uri: oauthRedirectUri(provider),
      response_type: 'code',
      scope: 'openid email profile',
      state,
      access_type: 'online',
      prompt: 'select_account',
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  if (provider === 'facebook') {
    const params = new URLSearchParams({
      client_id: env('FACEBOOK_APP_ID'),
      redirect_uri: oauthRedirectUri(provider),
      response_type: 'code',
      scope: 'email,public_profile',
      state,
    });
    return `https://www.facebook.com/v19.0/dialog/oauth?${params.toString()}`;
  }

  const params = new URLSearchParams({
    client_id: env('APPLE_CLIENT_ID'),
    redirect_uri: oauthRedirectUri(provider),
    response_type: 'code',
    scope: 'name email',
    response_mode: 'form_post',
    state,
    nonce,
  });
  return `https://appleid.apple.com/auth/authorize?${params.toString()}`;
}

async function postForm(url: string, body: Record<string, string>): Promise<any> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body).toString(),
    signal: AbortSignal.timeout(15000),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`Error al autorizar con el proveedor (${response.status})`);
  try {
    return JSON.parse(text);
  } catch {
    return Object.fromEntries(new URLSearchParams(text));
  }
}

async function getJson(url: string): Promise<any> {
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`Error al leer el perfil (${response.status})`);
  return response.json();
}

function appleClientSecret(): string {
  const privateKey = env('APPLE_PRIVATE_KEY').replace(/\\n/g, '\n');
  return jwt.sign({}, privateKey, {
    algorithm: 'ES256',
    keyid: env('APPLE_KEY_ID'),
    issuer: env('APPLE_TEAM_ID'),
    audience: 'https://appleid.apple.com',
    expiresIn: '5m',
  });
}

function verifyAppleIdToken(idToken: string, nonce: string): Record<string, any> {
  const parts = idToken.split('.');
  if (parts.length !== 3) throw new Error('Token de Apple inválido');
  const [headerPart, payloadPart] = parts;
  JSON.parse(Buffer.from(headerPart, 'base64url').toString('utf8'));
  const claims = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8'));

  const now = Math.floor(Date.now() / 1000);
  if (claims.exp && claims.exp < now) throw new Error('El acceso de Apple venció');
  if (claims.aud !== env('APPLE_CLIENT_ID')) throw new Error('El token no es para esta aplicación');
  if (claims.iss !== 'https://appleid.apple.com') throw new Error('Emisor de Apple inválido');
  if (nonce && claims.nonce && claims.nonce !== nonce) {
    throw new Error('No se pudo confirmar la solicitud de Apple');
  }

  return claims;
}

async function verifyAppleSignature(idToken: string): Promise<void> {
  const [headerPart, payloadPart, signaturePart] = idToken.split('.');
  const header = JSON.parse(Buffer.from(headerPart, 'base64url').toString('utf8'));
  const keys = await getJson('https://appleid.apple.com/auth/keys');
  const jwk = keys.keys?.find((key: { kid?: string }) => key.kid === header.kid);
  if (!jwk) throw new Error('No se encontró la clave de verificación de Apple');

  const publicKey = createPublicKey({ key: jwk, format: 'jwk' });
  const valid = createVerify('RSA-SHA256')
    .update(`${headerPart}.${payloadPart}`)
    .verify(publicKey, Buffer.from(signaturePart, 'base64url'));
  if (!valid) throw new Error('Firma de Apple inválida');
}

export async function exchangeOAuthProfile(
  provider: OAuthProvider,
  code: string,
  nonce: string,
  appleUserName?: string,
): Promise<OAuthProfile> {
  if (provider === 'google') {
    const tokens = await postForm('https://oauth2.googleapis.com/token', {
      code,
      client_id: env('GOOGLE_CLIENT_ID'),
      client_secret: env('GOOGLE_CLIENT_SECRET'),
      redirect_uri: oauthRedirectUri(provider),
      grant_type: 'authorization_code',
    });
    const info = await getJson(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(tokens.id_token)}`,
    );
    if (info.aud !== env('GOOGLE_CLIENT_ID')) throw new Error('Token de Google inválido');

    let location = '';
    if (tokens.access_token) {
      const profile = await getJson(
        `https://www.googleapis.com/oauth2/v3/userinfo?access_token=${encodeURIComponent(tokens.access_token)}`,
      );
      location = profile.locale ? String(profile.locale).replace(/_/g, '-') : '';
    }

    return {
      provider,
      providerId: String(info.sub),
      name: String(info.name || '').trim() || 'Usuario Google',
      email: info.email ? String(info.email).toLowerCase() : undefined,
      location: location || undefined,
    };
  }

  if (provider === 'facebook') {
    const tokens = await postForm('https://graph.facebook.com/v19.0/oauth/access_token', {
      code,
      client_id: env('FACEBOOK_APP_ID'),
      client_secret: env('FACEBOOK_APP_SECRET'),
      redirect_uri: oauthRedirectUri(provider),
    });
    const accessToken = String(tokens.access_token || '');
    if (!accessToken) throw new Error('Facebook no devolvió un access token');

    const debug = await getJson(
      `https://graph.facebook.com/debug_token?input_token=${encodeURIComponent(accessToken)}` +
        `&access_token=${encodeURIComponent(`${env('FACEBOOK_APP_ID')}|${env('FACEBOOK_APP_SECRET')}`)}`,
    );
    if (!debug.data?.is_valid || debug.data?.app_id !== env('FACEBOOK_APP_ID')) {
      throw new Error('Token de Facebook inválido');
    }

    const profile = await getJson(
      `https://graph.facebook.com/v19.0/me?fields=id,name,email,location&access_token=${encodeURIComponent(accessToken)}`,
    );
    return {
      provider,
      providerId: String(profile.id),
      name: String(profile.name || '').trim() || 'Usuario Facebook',
      email: profile.email ? String(profile.email).toLowerCase() : undefined,
      location: profile.location?.name ? String(profile.location.name) : undefined,
    };
  }

  const tokens = await postForm('https://appleid.apple.com/auth/token', {
    code,
    client_id: env('APPLE_CLIENT_ID'),
    client_secret: appleClientSecret(),
    redirect_uri: oauthRedirectUri(provider),
    grant_type: 'authorization_code',
  });
  const idToken = String(tokens.id_token || '');
  if (!idToken) throw new Error('Apple no devolvió un identity token');
  await verifyAppleSignature(idToken);
  const claims = verifyAppleIdToken(idToken, nonce);

  let name = 'Usuario Apple';
  if (appleUserName) {
    try {
      const parsed = JSON.parse(appleUserName) as {
        name?: { firstName?: string; lastName?: string };
      };
      const fullName = [parsed.name?.firstName, parsed.name?.lastName].filter(Boolean).join(' ');
      if (fullName) name = fullName;
    } catch {
      // Apple solo envía el nombre la primera vez; si no viene, se completa después.
    }
  }

  return {
    provider,
    providerId: String(claims.sub),
    name,
    email: claims.email ? String(claims.email).toLowerCase() : undefined,
  };
}
