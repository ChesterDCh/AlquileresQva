import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { prisma } from '../lib/prisma';
import { signToken } from '../lib/auth';
import { wrap } from '../lib/http';
import {
  authorizationUrl,
  createOAuthState,
  exchangeOAuthProfile,
  isOAuthConfigured,
  verifyOAuthState,
  type OAuthProvider,
} from '../lib/oauth';
import { publicUser } from './auth.routes';

const router = Router();
const providers: OAuthProvider[] = ['google', 'apple', 'facebook'];
const clientUrl = process.env.CLIENT_URL || 'http://localhost:5173';

function parseProvider(value: unknown): OAuthProvider | null {
  return providers.find((provider) => provider === value) ?? null;
}

function providerLabel(provider: OAuthProvider): string {
  return provider === 'google' ? 'Google' : provider === 'apple' ? 'iCloud / Apple' : 'Facebook';
}

function redirectWithError(res: import('express').Response, provider: OAuthProvider, error: string) {
  const url = new URL('/auth/oauth/callback', clientUrl);
  url.searchParams.set('error', error);
  url.searchParams.set('provider', provider);
  res.redirect(url.toString());
}

router.get('/:provider/status', (req, res) => {
  const provider = parseProvider(req.params.provider);
  if (!provider) {
    res.status(400).json({ error: 'Proveedor no soportado' });
    return;
  }
  res.json({ provider, enabled: isOAuthConfigured(provider) });
});

router.get('/:provider/start', (req, res) => {
  const provider = parseProvider(req.params.provider);
  if (!provider) {
    res.status(400).json({ error: 'Proveedor no soportado' });
    return;
  }
  if (!isOAuthConfigured(provider)) {
    res.status(400).json({
      error: `${providerLabel(provider)} no está configurado. Añade sus credenciales OAuth en api/.env.`,
    });
    return;
  }

  const { state, nonce } = createOAuthState(provider);
  res.redirect(authorizationUrl(provider, state, nonce));
});

async function handleCallback(req: import('express').Request, res: import('express').Response) {
  const provider = parseProvider(req.params.provider);
  if (!provider) {
    res.status(400).json({ error: 'Proveedor no soportado' });
    return;
  }

  const body = (req.body || {}) as Record<string, unknown>;
  const state = req.query.state ?? body.state;
  const code = req.query.code ?? body.code;
  const verified = verifyOAuthState(state, provider);
  if (!verified || typeof code !== 'string') {
    redirectWithError(res, provider, 'No se pudo validar el acceso. Inténtalo de nuevo.');
    return;
  }

  try {
    const profile = await exchangeOAuthProfile(
      provider,
      code,
      verified.nonce,
      typeof body.user === 'string' ? body.user : undefined,
    );

    let user = await prisma.user.findFirst({
      where: { oauthProvider: provider, oauthProviderId: profile.providerId },
    });

    if (!user && profile.email) {
      user = await prisma.user.findUnique({ where: { email: profile.email } });
    }

    if (user) {
      user = await prisma.user.update({
        where: { id: user.id },
        data: {
          oauthProvider: provider,
          oauthProviderId: profile.providerId,
          location: profile.location || user.location,
          lastLoginAt: new Date(),
        },
      });
    } else {
      user = await prisma.user.create({
        data: {
          name: profile.name,
          email: profile.email || null,
          role: 'INQUILINO',
          landlordType: null,
          password: await bcrypt.hash(randomBytes(32).toString('hex'), 10),
          phone: 'Pendiente',
          phoneNormalized: `oauth:${provider}:${profile.providerId}`,
          identityCard: null,
          identityDocumentUrl: null,
          oauthProvider: provider,
          oauthProviderId: profile.providerId,
          location: profile.location || null,
          lastLoginAt: new Date(),
        },
      });
    }

    const safe = publicUser(user);
    const needsIdentity =
      !user.identityCard || !user.identityDocumentUrl || !user.phone || user.phone === 'Pendiente';
    const url = new URL('/auth/oauth/callback', clientUrl);
    url.searchParams.set('token', signToken(safe));
    url.searchParams.set('needsIdentity', needsIdentity ? '1' : '0');
    res.redirect(url.toString());
  } catch (error) {
    console.error('[OAuth]', error);
    redirectWithError(res, provider, (error as Error).message || 'No se pudo completar el acceso');
  }
}

router.get('/:provider/callback', wrap(handleCallback));
router.post('/:provider/callback', wrap(handleCallback));

export default router;
