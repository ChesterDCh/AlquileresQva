import { randomUUID } from 'node:crypto';
import jwt, { type JwtPayload } from 'jsonwebtoken';
import type { Request, RequestHandler } from 'express';

const secret = process.env.JWT_SECRET || 'dev-secret-change-me';

export interface AuthUser {
  id: string;
  name: string;
  email?: string | null;
  role?: string;
}

export interface AuthedRequest extends Request {
  user?: AuthUser;
}

export type RecoveryScope = 'challenge' | 'reset';

export interface RecoveryClaims {
  userId: string;
  recoveryId: string;
  jti: string;
  scope: RecoveryScope;
}

export interface AuthedRecoveryRequest extends Request {
  recovery?: RecoveryClaims;
}

const recoveryAudience = 'alquileresqva-recovery';

export function signRecoveryToken(
  claims: Omit<RecoveryClaims, 'jti'> & { jti?: string },
): { token: string; jti: string } {
  const jti = claims.jti || randomUUID();
  const token = jwt.sign(
    {
      sub: claims.userId,
      recoveryId: claims.recoveryId,
      scope: claims.scope,
      purpose: 'recovery',
    },
    secret,
    {
      audience: recoveryAudience,
      jwtid: jti,
      expiresIn: claims.scope === 'reset' ? '30m' : '15m',
    },
  );
  return { token, jti };
}

function readRecoveryToken(header: string | undefined): RecoveryClaims | null {
  if (!header || !header.startsWith('Bearer ')) return null;
  try {
    const payload = jwt.verify(header.slice(7), secret, { audience: recoveryAudience }) as JwtPayload;
    if (payload.purpose !== 'recovery') return null;
    const scope = payload.scope === 'reset' ? 'reset' : payload.scope === 'challenge' ? 'challenge' : null;
    if (!scope || !payload.sub || !payload.recoveryId || !payload.jti) return null;
    return {
      userId: String(payload.sub),
      recoveryId: String(payload.recoveryId),
      jti: String(payload.jti),
      scope,
    };
  } catch {
    return null;
  }
}

export function signToken(user: AuthUser): string {
  return jwt.sign(
    { sub: user.id, name: user.name, email: user.email ?? null, role: user.role ?? 'INQUILINO' },
    secret,
    { expiresIn: '7d' },
  );
}

function readUser(header: string | undefined): AuthUser | null {
  if (!header || !header.startsWith('Bearer ')) return null;
  try {
    const payload = jwt.verify(header.slice(7), secret) as JwtPayload;
    // Los tokens de recuperación nunca sirven como sesión normal.
    if (payload.purpose === 'recovery' || payload.aud === recoveryAudience) return null;
    return {
      id: String(payload.sub),
      name: String(payload.name ?? ''),
      email: payload.email ? String(payload.email) : null,
      role: String(payload.role ?? 'INQUILINO'),
    };
  } catch {
    return null;
  }
}

export const requireAuth: RequestHandler = (req, res, next) => {
  const user = readUser(req.headers.authorization);
  if (!user) {
    res.status(401).json({ error: 'Necesitas iniciar sesión' });
    return;
  }
  (req as AuthedRequest).user = user;
  next();
};

/** Panel de control: gestor y administrador. */
export const requireGestor: RequestHandler = (req, res, next) => {
  requireAuth(req, res, () => {
    const role = (req as AuthedRequest).user?.role;
    if (role !== 'GESTOR' && role !== 'ADMIN') {
      res.status(403).json({ error: 'Acceso restringido al panel de control' });
      return;
    }
    next();
  });
};

/** Operaciones exclusivas de la cuenta administrador. */
export const requireAdmin: RequestHandler = (req, res, next) => {
  requireGestor(req, res, () => {
    if ((req as AuthedRequest).user?.role !== 'ADMIN') {
      res.status(403).json({ error: 'Operación disponible solo para la cuenta administrador' });
      return;
    }
    next();
  });
};

/** Permite leer datos públicos y añadir información propia si hay sesión. */
export const optionalAuth: RequestHandler = (req, _res, next) => {
  const user = readUser(req.headers.authorization);
  if (user) (req as AuthedRequest).user = user;
  next();
};

/** Token temporal del flujo de recuperación; no equivale a una sesión. */
export const requireRecoveryToken: RequestHandler = (req, res, next) => {
  const claims = readRecoveryToken(req.headers.authorization);
  if (!claims) {
    res.status(401).json({ error: 'Token de recuperación no válido o caducado' });
    return;
  }
  (req as AuthedRecoveryRequest).recovery = claims;
  next();
};

/** Exige además un alcance concreto: challenge o reset. */
export function requireRecoveryScope(scope: RecoveryScope): RequestHandler {
  return (req, res, next) => {
    requireRecoveryToken(req, res, () => {
      if ((req as AuthedRecoveryRequest).recovery?.scope !== scope) {
        res.status(403).json({ error: 'Este token no permite esa acción' });
        return;
      }
      next();
    });
  };
}
