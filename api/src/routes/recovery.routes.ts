import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth, requireRecoveryScope, type AuthedRecoveryRequest, type AuthedRequest } from '../lib/auth';
import { wrap } from '../lib/http';
import {
  completeRecovery,
  deleteRecoveryProperty,
  listPendingApplications,
  recoveryStatusForUser,
  saveRecoveryPassword,
  startChallenge,
} from '../lib/recovery';

const router = Router();

const recoverySchema = z.object({
  identityCard: z
    .string()
    .trim()
    .regex(/^\d{11}$/, 'El carnet debe tener 11 números.'),
  email: z.string().trim().email('Correo inválido').optional().or(z.literal('')),
  phone: z.string().trim().max(30).optional().or(z.literal('')),
  message: z.string().trim().max(1000).optional().or(z.literal('')),
});

const last5Schema = z.object({
  last5: z.string().trim().regex(/^\d{5}$/, 'Escribe los últimos 5 números del carnet.'),
});

const confirmSchema = last5Schema.extend({
  codeTail: z
    .string()
    .trim()
    .length(6, 'Escribe los 6 últimos caracteres del código de contrato.')
    .regex(/^[A-Za-z0-9]{6}$/, 'Escribe los 6 últimos caracteres del código de contrato.'),
});

const savePasswordSchema = confirmSchema.extend({
  password: z.string().min(8, 'La contraseña debe tener al menos 8 caracteres'),
});

/** Solicitudes de recuperación: llegan al panel del administrador. */
router.post(
  '/request',
  wrap(async (req, res) => {
    const data = recoverySchema.parse(req.body);
    const user = await prisma.user.findUnique({
      where: { identityCard: data.identityCard },
      select: { id: true },
    });

    const request = await prisma.recoveryRequest.create({
      data: {
        identityCard: data.identityCard,
        email: data.email || null,
        phone: data.phone || null,
        message: data.message || null,
        userId: user?.id || null,
      },
    });

    res.status(201).json({
      ok: true,
      requestId: request.id,
      message: 'Solicitud recibida. El administrador revisará tu carnet.',
    });
  }),
);

/** Envía por CallMeBot la combinación carnet + contrato y devuelve un token limitado. */
router.post(
  '/challenge',
  wrap(async (req, res) => {
    const { last5 } = last5Schema.parse(req.body);
    const result = await startChallenge(last5);
    res.json({ ok: true, ...result });
  }),
);

/** Valida la combinación recibida y entrega el token para crear contraseña nueva. */
router.post(
  '/confirm',
  wrap(async (req, res) => {
    const { last5, codeTail } = confirmSchema.parse(req.body);
    const result = await completeRecovery(last5, codeTail);
    res.json({
      ok: true,
      message: 'Cuenta restablecida. Crea una nueva contraseña.',
      ...result,
    });
  }),
);

/** Solo solicitudes pendientes de aprobación, visibles con el token de recuperación. */
router.get(
  '/pending-applications',
  requireRecoveryScope('challenge'),
  wrap(async (req, res) => {
    const recovery = (req as AuthedRecoveryRequest).recovery!;
    res.json({ items: await listPendingApplications(recovery) });
  }),
);

/** Borrado de publicaciones permitido durante la recuperación, tras recibir el código. */
router.delete(
  '/properties/:id',
  requireRecoveryScope('challenge'),
  wrap(async (req, res) => {
    const recovery = (req as AuthedRecoveryRequest).recovery!;
    await deleteRecoveryProperty(recovery, req.params.id);
    res.json({ ok: true });
  }),
);

/** Estado de recuperación de la sesión actual: alimenta el aviso de la cabecera. */
router.get(
  '/me',
  requireAuth,
  wrap(async (req, res) => {
    const user = (req as AuthedRequest).user!;
    res.json({ recovery: await recoveryStatusForUser(user.id!) });
  }),
);

/** Guarda la contraseña definitiva desde el aviso del perfil, con la combinación. */
router.post(
  '/save-password',
  requireAuth,
  wrap(async (req, res) => {
    const { last5, codeTail, password } = savePasswordSchema.parse(req.body);
    const user = (req as AuthedRequest).user!;
    await saveRecoveryPassword(user.id!, last5, codeTail, password);
    res.json({ ok: true, message: 'Contraseña guardada. Tu cuenta ya está desbloqueada.' });
  }),
);

export default router;
