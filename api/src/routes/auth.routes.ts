import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import {
  requireAuth,
  requireRecoveryScope,
  signToken,
  type AuthedRecoveryRequest,
  type AuthedRequest,
} from '../lib/auth';
import { wrap } from '../lib/http';
import { resetPassword } from '../lib/recovery';

const router = Router();

const optionalText = (schema: z.ZodString) =>
  schema.optional().or(z.literal('')).transform((value) => value || undefined);

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Escribe tu nombre').max(60),
  email: optionalText(z.string().trim().email('Correo inválido')),
  nick: optionalText(z.string().trim().min(2, 'El nick es muy corto').max(30)),
  password: z.string().min(8, 'La contraseña debe tener al menos 8 caracteres'),
  phone: z.string().trim().min(8, 'El teléfono es obligatorio').max(30),
  identityCard: z
    .string()
    .trim()
    .regex(/^\d{11}$/, 'El carnet de identidad debe tener 11 números'),
  identityDocumentUrl: optionalText(
    z.string().url('La foto del carnet debe ser una URL válida'),
  ),
  role: z.enum(['ARRENDADOR', 'INQUILINO']).default('INQUILINO'),
  landlordType: z.enum(['DIVISA', 'MONEDA_NACIONAL', 'VACACIONAL']).optional(),
  whatsappPhone: optionalText(z.string().trim().max(30)),
  whatsappAlerts: z.coerce.boolean().optional(),
  residentNational: z.coerce.boolean().optional(),
});

const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'Indica tu correo, teléfono, nick o carnet'),
  email: z.string().trim().optional(),
  password: z.string().min(1, 'Escribe tu contraseña'),
});

const resetPasswordSchema = z.object({
  password: z.string().min(8, 'La contraseña debe tener al menos 8 caracteres'),
});

const identitySchema = z.object({
  phone: z.string().trim().min(8).max(30).optional(),
  identityCard: z
    .string()
    .trim()
    .regex(/^\d{11}$/, 'El carnet de identidad debe tener 11 números'),
  identityDocumentUrl: optionalText(
    z.string().url('La foto del carnet debe ser una URL válida'),
  ),
});

const preferencesSchema = z.object({
  name: z.string().trim().min(2, 'Escribe tu nombre').max(60).optional(),
  nick: optionalText(z.string().trim().min(2, 'El nick es muy corto').max(30)),
  avatarUrl: optionalText(z.string().url('La foto de perfil debe ser una URL válida')),
  phone: z.string().trim().min(8).max(30).optional(),
  whatsappPhone: optionalText(z.string().trim().max(30)),
  whatsappAlerts: z.boolean().optional(),
  residentNational: z.boolean().optional(),
  landlordType: z.enum(['DIVISA', 'MONEDA_NACIONAL', 'VACACIONAL']).optional(),
});

const digits = (value: string) => value.replace(/\D/g, '');
const handle = (value: string) => value.trim().toLowerCase().replace(/^@/, '');

export function publicUser(user: {
  id: string;
  name: string;
  email?: string | null;
  nick?: string | null;
  role?: string | null;
  landlordType?: string | null;
  phone?: string | null;
  identityCard?: string | null;
  identityDocumentUrl?: string | null;
  avatarUrl?: string | null;
  oauthProvider?: string | null;
  location?: string | null;
  whatsappPhone?: string | null;
  whatsappAlerts?: boolean | null;
  residentNational?: boolean | null;
  createdAt?: Date;
}) {
  return {
    id: user.id,
    name: user.name,
    email: user.email ?? null,
    nick: user.nick ?? null,
    role: user.role || 'INQUILINO',
    landlordType: user.landlordType ?? null,
    phone: user.phone ?? null,
    identityCard: user.identityCard ?? null,
    identityDocumentUrl: user.identityDocumentUrl ?? null,
    avatarUrl: user.avatarUrl ?? null,
    oauthProvider: user.oauthProvider ?? null,
    location: user.location ?? null,
    whatsappPhone: user.whatsappPhone ?? null,
    whatsappAlerts: Boolean(user.whatsappAlerts),
    residentNational: Boolean(user.residentNational),
    ...(user.createdAt ? { createdAt: user.createdAt } : {}),
  };
}

router.post(
  '/register',
  wrap(async (req, res) => {
    const data = registerSchema.parse(req.body);
    const email = data.email ? data.email.toLowerCase() : null;
    const nick = data.nick ? handle(data.nick) : null;
    const phone = data.phone;
    const phoneNormalized = digits(phone);
    const role = data.role;
    const landlordType = role === 'ARRENDADOR' ? data.landlordType ?? 'DIVISA' : null;

    if (email && (await prisma.user.findUnique({ where: { email } }))) {
      res.status(409).json({ error: 'Ya existe una cuenta con ese correo' });
      return;
    }
    if (nick && (await prisma.user.findUnique({ where: { nick } }))) {
      res.status(409).json({ error: 'Ese nick ya está en uso' });
      return;
    }
    if (phoneNormalized && (await prisma.user.findUnique({ where: { phoneNormalized } }))) {
      res.status(409).json({ error: 'Ya existe una cuenta con ese teléfono' });
      return;
    }
    if (await prisma.user.findUnique({ where: { identityCard: data.identityCard } })) {
      res.status(409).json({ error: 'Ya existe una cuenta con ese carnet de identidad' });
      return;
    }

    const user = await prisma.user.create({
      data: {
        name: data.name,
        email,
        nick,
        role,
        landlordType,
        password: await bcrypt.hash(data.password, 10),
        phone,
        phoneNormalized,
        identityCard: data.identityCard,
        identityDocumentUrl: data.identityDocumentUrl,
        whatsappPhone: data.whatsappPhone,
        whatsappAlerts: data.whatsappAlerts ?? false,
        residentNational: data.residentNational ?? false,
      },
    });

    const safe = publicUser(user);
    res.status(201).json({ token: signToken(safe), user: safe });
  }),
);

router.post(
  '/login',
  wrap(async (req, res) => {
    const data = loginSchema.parse(req.body);
    const identifier = data.identifier || data.email || '';
    const emailOrNick = handle(identifier);
    const phoneDigits = digits(identifier);

    let user = null;
    if (phoneDigits.length === 11) {
      user = await prisma.user.findUnique({ where: { identityCard: phoneDigits } });
    }
    if (!user && phoneDigits.length >= 8) {
      user = await prisma.user.findFirst({
        where: { OR: [{ phoneNormalized: phoneDigits }, { phone: identifier }] },
      });
    }
    if (!user) {
      user = await prisma.user.findFirst({
        where: { OR: [{ email: emailOrNick }, { nick: emailOrNick }] },
      });
    }

    if (!user || !(await bcrypt.compare(data.password, user.password))) {
      res.status(401).json({ error: 'Usuario o contraseña incorrectos' });
      return;
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const safe = publicUser(user);
    res.json({ token: signToken(safe), user: safe });
  }),
);

/** Crea la contraseña definitiva con el token temporal entregado tras validar la combinación. */
router.post(
  '/reset-password',
  requireRecoveryScope('reset'),
  wrap(async (req, res) => {
    const { password } = resetPasswordSchema.parse(req.body);
    const recovery = (req as AuthedRecoveryRequest).recovery!;
    const user = await resetPassword(recovery, password);
    const safe = publicUser(user);
    res.json({ token: signToken(safe), user: safe, message: 'Contraseña actualizada.' });
  }),
);

router.get(
  '/me',
  requireAuth,
  wrap(async (req, res) => {
    const user = await prisma.user.findUnique({
      where: { id: (req as AuthedRequest).user!.id },
      select: {
        id: true,
        name: true,
        email: true,
        nick: true,
        role: true,
        landlordType: true,
        phone: true,
        identityCard: true,
        identityDocumentUrl: true,
        avatarUrl: true,
        oauthProvider: true,
        location: true,
        whatsappPhone: true,
        whatsappAlerts: true,
        residentNational: true,
        createdAt: true,
      },
    });

    if (!user) {
      res.status(404).json({ error: 'Usuario no encontrado' });
      return;
    }

    res.json({ user: publicUser(user) });
  }),
);

router.patch(
  '/me',
  requireAuth,
  wrap(async (req, res) => {
    const id = (req as AuthedRequest).user!.id;
    const data = preferencesSchema.parse(req.body);
    const nick = data.nick ? handle(data.nick) : null;

    if (nick) {
      const duplicateNick = await prisma.user.findFirst({
        where: { nick, NOT: { id } },
        select: { id: true },
      });
      if (duplicateNick) {
        res.status(409).json({ error: 'Ese nick ya está en uso' });
        return;
      }
    }

    const updated = await prisma.user.update({
      where: { id },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.nick !== undefined ? { nick } : {}),
        ...(data.avatarUrl !== undefined ? { avatarUrl: data.avatarUrl || null } : {}),
        ...(data.phone !== undefined
          ? { phone: data.phone, phoneNormalized: digits(data.phone) }
          : {}),
        ...(data.whatsappPhone !== undefined ? { whatsappPhone: data.whatsappPhone || null } : {}),
        ...(data.whatsappAlerts !== undefined ? { whatsappAlerts: data.whatsappAlerts } : {}),
        ...(data.residentNational !== undefined ? { residentNational: data.residentNational } : {}),
        ...(data.landlordType !== undefined ? { landlordType: data.landlordType } : {}),
      },
    });

    res.json({ user: publicUser(updated) });
  }),
);

router.patch(
  '/me/identity',
  requireAuth,
  wrap(async (req, res) => {
    const id = (req as AuthedRequest).user!.id;
    const data = identitySchema.parse(req.body);

    const duplicateCard = await prisma.user.findFirst({
      where: { identityCard: data.identityCard, NOT: { id } },
      select: { id: true },
    });
    if (duplicateCard) {
      res.status(409).json({ error: 'Ya existe una cuenta con ese carnet de identidad' });
      return;
    }

    const phoneUpdate = data.phone
      ? { phone: data.phone, phoneNormalized: digits(data.phone) }
      : {};
    if (data.phone) {
      const duplicatePhone = await prisma.user.findFirst({
        where: { phoneNormalized: digits(data.phone), NOT: { id } },
        select: { id: true },
      });
      if (duplicatePhone) {
        res.status(409).json({ error: 'Ya existe una cuenta con ese teléfono' });
        return;
      }
    }

    const updated = await prisma.user.update({
      where: { id },
      data: {
        ...phoneUpdate,
        identityCard: data.identityCard,
        identityDocumentUrl: data.identityDocumentUrl,
      },
    });

    res.json({ user: publicUser(updated) });
  }),
);

export default router;
