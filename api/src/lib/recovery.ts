import { createHmac, randomBytes } from 'node:crypto';
import type { RequestHandler } from 'express';
import { Prisma, type Application, type Contract, type RecoveryRequest, type User } from '@prisma/client';
import bcrypt from 'bcryptjs';
import {
  signRecoveryToken,
  type AuthUser,
  type AuthedRecoveryRequest,
  type AuthedRequest,
  type RecoveryClaims,
} from './auth';
import { prisma } from './prisma';
import { sendRecoveryPasswordEmail, emailConfigured } from './mail';
import { notify, sendRecoveryChallenge } from './notifier';

const delayMinutes = positiveInt(process.env.RECOVERY_DELAY_MINUTES, 30);
const challengeMinutes = positiveInt(process.env.RECOVERY_CHALLENGE_MINUTES, 15);
const maxAttempts = positiveInt(process.env.RECOVERY_MAX_ATTEMPTS, 5);
const hmacSecret = process.env.JWT_SECRET || 'dev-secret-change-me';

function positiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

export class RecoveryError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export function lastFive(identityCard: string): string {
  return identityCard.slice(-5);
}

export function lastSix(code: string): string {
  return code.slice(-6).toUpperCase();
}

function challengeHash(recoveryId: string, codeTail: string): string {
  return createHmac('sha256', hmacSecret)
    .update(`${recoveryId}:${codeTail.toUpperCase()}`)
    .digest('hex');
}

export async function findRecoveryByLast5(last5: string): Promise<RecoveryRequest> {
  const request = await prisma.recoveryRequest.findFirst({
    where: { identityCard: { endsWith: last5 } },
    orderBy: { createdAt: 'desc' },
  });
  if (!request) {
    throw new RecoveryError(404, 'No encontramos una solicitud con esos últimos 5 números del carnet.');
  }
  return request;
}

async function findUserForRecovery(request: RecoveryRequest): Promise<User> {
  const user = await prisma.user.findUnique({ where: { identityCard: request.identityCard } });
  if (!user) {
    throw new RecoveryError(404, 'No existe una cuenta con ese carnet de identidad.');
  }
  return user;
}

async function findPendingApplication(userId: string): Promise<Application> {
  const application = await prisma.application.findFirst({
    where: { status: 'PENDING', property: { ownerId: userId } },
    orderBy: { createdAt: 'desc' },
  });
  if (!application) {
    throw new RecoveryError(
      409,
      'La cuenta debe tener al menos una solicitud de propiedad pendiente de aprobación.',
    );
  }
  return application;
}

async function selectContract(
  userId: string,
  identityCard: string,
  application: Application | null,
): Promise<Contract> {
  const linked = application
    ? await prisma.contract.findFirst({
        where: { ownerId: userId, propertyId: application.propertyId },
        orderBy: { createdAt: 'desc' },
      })
    : null;
  const contract =
    linked ||
    (await prisma.contract.findFirst({
      where: { ownerId: userId },
      orderBy: { createdAt: 'desc' },
    }));

  if (!contract) {
    notify(
      `⚠️ *Recuperación sin contrato* — carnet ${identityCard}. La solicitud sigue PENDIENTE y el usuario no puede continuar hasta que se asocie un contrato.`,
    );
    throw new RecoveryError(
      409,
      'No hay un contrato de alquiler asociado a una solicitud pendiente. Avisamos al administrador; la solicitud sigue pendiente.',
    );
  }
  return contract;
}

function assertThirtyMinutes(request: RecoveryRequest): void {
  const readyAt = request.createdAt.getTime() + delayMinutes * 60_000;
  if (Date.now() < readyAt) {
    throw new RecoveryError(
      425,
      `La combinación estará disponible ${delayMinutes} minutos después de la solicitud.`,
    );
  }
}

function assertPending(request: RecoveryRequest): void {
  if (request.status !== 'PENDIENTE') {
    throw new RecoveryError(409, 'Esta solicitud ya fue revisada o no está pendiente.');
  }
}

async function assertChallengeReady(request: RecoveryRequest): Promise<void> {
  if (!request.challengeSentAt || !request.challengeExpiry || !request.challengeHash) {
    throw new RecoveryError(409, 'Primero solicita la combinación por WhatsApp.');
  }
  if (request.challengeExpiry.getTime() < Date.now()) {
    throw new RecoveryError(401, 'La combinación caducó. Solicítala de nuevo.');
  }
}

async function assertChallengeActive(request: RecoveryRequest): Promise<void> {
  assertPending(request);
  await assertChallengeReady(request);
}

function assertNotCompleted(request: RecoveryRequest): void {
  if (request.resetUsedAt || !['PENDIENTE', 'REVISADA'].includes(request.status)) {
    throw new RecoveryError(409, 'Esta recuperación ya fue completada o no está disponible.');
  }
}

interface IssuedChallenge {
  token: string;
  expiresAt: string;
  adminSent: boolean;
  contractCode: string;
}

/** Envía la combinación y guarda su huella. La usan /recuperar y la aprobación del admin. */
async function issueChallenge(request: RecoveryRequest): Promise<IssuedChallenge> {
  assertThirtyMinutes(request);

  const user = await findUserForRecovery(request);
  const application = await findPendingApplication(user.id);
  const contract = await selectContract(user.id, request.identityCard, application);
  const tail = lastSix(contract.code);
  const carnetTail = lastFive(request.identityCard);
  const expiresAt = new Date(Date.now() + challengeMinutes * 60_000);

  const text =
    `🔐 *Recuperación de cuenta AlquileresQva*\n` +
    `Cuenta: ${user.name}\n` +
    `Últimos 5 números del carnet: *${carnetTail}*\n` +
    `Código de contrato (últimos 6 caracteres): *${tail}*\n\n` +
    `Introduce esta combinación en «Recuperar cuenta» o en el aviso de tu perfil antes de ${expiresAt.toLocaleString('es-CU')}.\n` +
    `Mientras tanto, solo podrás ver solicitudes pendientes y eliminar tus publicaciones.`;

  const delivery = await sendRecoveryChallenge(text, request.phone || user.whatsappPhone || user.phone);
  if (!delivery.userSent) {
    throw new RecoveryError(502, 'No se pudo enviar la combinación al WhatsApp del usuario.');
  }

  const { token } = signRecoveryToken({
    userId: user.id,
    recoveryId: request.id,
    scope: 'challenge',
  });

  await prisma.recoveryRequest.update({
    where: { id: request.id },
    data: {
      userId: user.id,
      contractId: contract.id,
      challengeHash: challengeHash(request.id, tail),
      challengeSentAt: new Date(),
      challengeExpiry: expiresAt,
      attempts: 0,
    },
  });

  return {
    token,
    expiresAt: expiresAt.toISOString(),
    adminSent: delivery.adminSent,
    contractCode: contract.code,
  };
}

export interface StartChallengeResult {
  token: string;
  expiresAt: string;
  message: string;
  adminSent: boolean;
}

/** Paso 2: valida las condiciones, envía la combinación y entrega un token limitado. */
export async function startChallenge(last5: string): Promise<StartChallengeResult> {
  const request = await findRecoveryByLast5(last5);
  assertPending(request);
  if (lastFive(request.identityCard) !== last5) {
    throw new RecoveryError(404, 'Los últimos 5 números no corresponden a la solicitud.');
  }
  const issued = await issueChallenge(request);
  return {
    token: issued.token,
    expiresAt: issued.expiresAt,
    message: 'Combinación enviada por WhatsApp al usuario y al administrador.',
    adminSent: issued.adminSent,
  };
}

export interface PendingApplicationView {
  id: string;
  status: string;
  createdAt: string;
  property: { id: string; title: string; price: number; currency: string; city: string };
  tenant: { id: string; name: string; phone: string | null };
}

/** Lista reducida visible solo durante la recuperación con token challenge. */
export async function listPendingApplications(
  recovery: RecoveryClaims,
): Promise<PendingApplicationView[]> {
  const request = await prisma.recoveryRequest.findUnique({ where: { id: recovery.recoveryId } });
  if (!request || request.userId !== recovery.userId) {
    throw new RecoveryError(401, 'Token de recuperación no válido.');
  }
  assertNotCompleted(request);
  await assertChallengeReady(request);

  const applications = await prisma.application.findMany({
    where: { status: 'PENDING', property: { ownerId: recovery.userId } },
    orderBy: { createdAt: 'desc' },
    include: {
      property: { select: { id: true, title: true, price: true, currency: true, city: true } },
      tenant: { select: { id: true, name: true, phone: true } },
    },
  });

  return applications.map((application) => ({
    id: application.id,
    status: application.status,
    createdAt: application.createdAt.toISOString(),
    property: application.property,
    tenant: {
      id: application.tenant.id,
      name: application.tenant.name,
      phone: application.tenant.phone,
    },
  }));
}

/** Borrado permitido durante la recuperación, solo después de recibir el código. */
export async function deleteRecoveryProperty(recovery: RecoveryClaims, propertyId: string): Promise<void> {
  const request = await prisma.recoveryRequest.findUnique({ where: { id: recovery.recoveryId } });
  if (!request || request.userId !== recovery.userId) {
    throw new RecoveryError(401, 'Token de recuperación no válido.');
  }
  assertNotCompleted(request);
  await assertChallengeReady(request);

  const property = await prisma.property.findUnique({ where: { id: propertyId }, select: { ownerId: true } });
  if (!property) throw new RecoveryError(404, 'Propiedad no encontrada.');
  if (property.ownerId !== recovery.userId) {
    throw new RecoveryError(403, 'Solo puedes eliminar tus propias publicaciones.');
  }
  await prisma.property.delete({ where: { id: propertyId } });
}

export interface CompleteRecoveryResult {
  resetToken: string;
  emailSentTo: string | null;
}

/** Paso 3: valida la combinación, restablece la cuenta y entrega token de nueva contraseña. */
export async function completeRecovery(last5: string, codeTailInput: string): Promise<CompleteRecoveryResult> {
  const request = await findRecoveryByLast5(last5);
  await assertChallengeActive(request);
  if (request.attempts >= maxAttempts) {
    throw new RecoveryError(423, 'Demasiados intentos incorrectos. Solicita una combinación nueva.');
  }
  if (lastFive(request.identityCard) !== last5) {
    throw new RecoveryError(401, 'Combinación incorrecta.');
  }

  const user = await findUserForRecovery(request);
  const contract = request.contractId
    ? await prisma.contract.findUnique({ where: { id: request.contractId } })
    : null;
  if (!contract) {
    throw new RecoveryError(409, 'No se encontró el contrato asociado a la recuperación.');
  }

  const codeTail = codeTailInput.trim().toUpperCase();
  const expectedTail = lastSix(contract.code);
  const expectedHash = challengeHash(request.id, expectedTail);
  const providedHash = challengeHash(request.id, codeTail);

  if (codeTail !== expectedTail || providedHash !== expectedHash) {
    const attempts = request.attempts + 1;
    await prisma.recoveryRequest.update({ where: { id: request.id }, data: { attempts } });
    if (attempts >= maxAttempts) {
      throw new RecoveryError(423, 'Demasiados intentos incorrectos. Solicita una combinación nueva.');
    }
    throw new RecoveryError(401, 'Combinación incorrecta.');
  }

  const generatedPassword = `Qva-${randomBytes(9).toString('base64url')}`;
  const hashedPassword = await bcrypt.hash(generatedPassword, 10);
  const { token: resetToken, jti } = signRecoveryToken({
    userId: user.id,
    recoveryId: request.id,
    scope: 'reset',
  });

  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { password: hashedPassword } }),
    prisma.recoveryRequest.update({
      where: { id: request.id },
      data: { status: 'REVISADA', verifiedAt: new Date(), resetJti: jti, resetUsedAt: null },
    }),
  ]);

  const email = user.email || request.email || null;
  let emailSentTo: string | null = null;
  if (email && emailConfigured()) {
    try {
      await sendRecoveryPasswordEmail({ to: email, userName: user.name, password: generatedPassword });
      emailSentTo = email;
    } catch (error) {
      await prisma.$transaction([
        prisma.user.update({ where: { id: user.id }, data: { password: user.password } }),
        prisma.recoveryRequest.update({
          where: { id: request.id },
          data: { status: 'PENDIENTE', verifiedAt: null, resetJti: null, resetUsedAt: null },
        }),
      ]);
      throw new RecoveryError(502, `No se pudo enviar el correo: ${(error as Error).message}`);
    }
  }

  await prisma.auditLog.create({
    data: {
      actorId: user.id,
      actorName: user.name,
      action: 'RECUPERAR_CUENTA',
      targetId: user.id,
      targetName: user.name,
      reason: `Combinación validada por carnet y contrato ${contract.code}`,
    },
  });

  return { resetToken, emailSentTo };
}

export interface ApproveRecoveryResult {
  resetToken: string;
  emailSentTo: string | null;
  challengeSent: boolean;
  message: string;
}

/**
 * Aprobación desde el panel ADMIN: marca REVISADA, asegura que exista la
 * combinación por WhatsApp, genera la contraseña Qva-... y abre el aviso al usuario.
 * La cuenta sigue bloqueada hasta que guarde su contraseña definitiva.
 */
export async function approveRecovery(
  recoveryId: string,
  actor: AuthUser,
): Promise<ApproveRecoveryResult> {
  const request = await prisma.recoveryRequest.findUnique({ where: { id: recoveryId } });
  if (!request) throw new RecoveryError(404, 'Solicitud de recuperación no encontrada.');
  assertNotCompleted(request);

  const expiresAt = request.challengeExpiry?.getTime() || 0;
  let challengeSent = Boolean(request.challengeSentAt && request.challengeHash && expiresAt >= Date.now());
  if (!challengeSent) {
    await issueChallenge(request);
    challengeSent = true;
  }

  const user = await findUserForRecovery(request);
  const contract = request.contractId
    ? await prisma.contract.findUnique({ where: { id: request.contractId } })
    : await selectContract(user.id, request.identityCard, null);
  if (!contract) {
    throw new RecoveryError(409, 'No se encontró el contrato asociado a la recuperación.');
  }

  const generatedPassword = `Qva-${randomBytes(9).toString('base64url')}`;
  const { token: resetToken, jti } = signRecoveryToken({
    userId: user.id,
    recoveryId: request.id,
    scope: 'reset',
  });

  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: { password: await bcrypt.hash(generatedPassword, 10) },
    }),
    prisma.recoveryRequest.update({
      where: { id: request.id },
      data: {
        status: 'REVISADA',
        userId: user.id,
        contractId: contract.id,
        verifiedAt: new Date(),
        resetJti: jti,
        resetUsedAt: null,
      },
    }),
  ]);

  const email = user.email || request.email || null;
  let emailSentTo: string | null = null;
  if (email && emailConfigured()) {
    try {
      await sendRecoveryPasswordEmail({ to: email, userName: user.name, password: generatedPassword });
      emailSentTo = email;
    } catch (error) {
      await prisma.$transaction([
        prisma.user.update({ where: { id: user.id }, data: { password: user.password } }),
        prisma.recoveryRequest.update({
          where: { id: request.id },
          data: { status: 'PENDIENTE', verifiedAt: null, resetJti: null, resetUsedAt: null },
        }),
      ]);
      throw new RecoveryError(502, `No se pudo enviar el correo: ${(error as Error).message}`);
    }
  }

  await prisma.auditLog.create({
    data: {
      actorId: actor.id || user.id,
      actorName: actor.name || 'Administrador',
      action: 'APROBAR_RECUPERACION',
      targetId: user.id,
      targetName: user.name,
      reason: `Revisada desde el panel. Contraseña temporal enviada a ${email || 'sin correo'}`,
    },
  });

  return {
    resetToken,
    emailSentTo,
    challengeSent,
    message: 'Solicitud marcada como revisada. El usuario ya puede crear una nueva contraseña.',
  };
}

/** Guarda la contraseña desde el aviso del perfil, validando la combinación del WhatsApp. */
export async function saveRecoveryPassword(
  userId: string,
  last5: string,
  codeTailInput: string,
  newPassword: string,
): Promise<User> {
  const request = await prisma.recoveryRequest.findFirst({
    where: { userId, status: 'REVISADA', resetUsedAt: null },
    orderBy: { createdAt: 'desc' },
  });
  if (!request) {
    throw new RecoveryError(409, 'No tienes una recuperación aprobada pendiente de contraseña.');
  }
  await assertChallengeReady(request);
  if (request.attempts >= maxAttempts) {
    throw new RecoveryError(423, 'Demasiados intentos incorrectos. Solicita una combinación nueva.');
  }
  if (lastFive(request.identityCard) !== last5) {
    throw new RecoveryError(401, 'Combinación incorrecta.');
  }

  const contract = request.contractId
    ? await prisma.contract.findUnique({ where: { id: request.contractId } })
    : null;
  if (!contract) {
    throw new RecoveryError(409, 'No se encontró el contrato asociado a la recuperación.');
  }

  const codeTail = codeTailInput.trim().toUpperCase();
  if (codeTail !== lastSix(contract.code) || challengeHash(request.id, codeTail) !== request.challengeHash) {
    const attempts = request.attempts + 1;
    await prisma.recoveryRequest.update({ where: { id: request.id }, data: { attempts } });
    if (attempts >= maxAttempts) {
      throw new RecoveryError(423, 'Demasiados intentos incorrectos. Solicita una combinación nueva.');
    }
    throw new RecoveryError(401, 'Combinación incorrecta.');
  }

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new RecoveryError(404, 'Usuario no encontrado.');

  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: { password: await bcrypt.hash(newPassword, 10) },
    }),
    prisma.recoveryRequest.update({ where: { id: request.id }, data: { resetUsedAt: new Date() } }),
  ]);

  await prisma.auditLog.create({
    data: {
      actorId: user.id,
      actorName: user.name,
      action: 'RESET_PASSWORD',
      targetId: user.id,
      targetName: user.name,
      reason: 'Contraseña creada desde el aviso del perfil',
    },
  });

  return user;
}

/** Segundo consumo del token: guarda la contraseña nueva elegida por el usuario. */
export async function resetPassword(
  recovery: RecoveryClaims,
  newPassword: string,
): Promise<User> {
  const request = await prisma.recoveryRequest.findUnique({ where: { id: recovery.recoveryId } });
  if (!request || request.status !== 'REVISADA' || request.resetJti !== recovery.jti || request.resetUsedAt) {
    throw new RecoveryError(401, 'El enlace para crear la contraseña no es válido o ya se usó.');
  }
  const user = await prisma.user.findUnique({ where: { id: recovery.userId } });
  if (!user) throw new RecoveryError(404, 'Usuario no encontrado.');

  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { password: await bcrypt.hash(newPassword, 10) } }),
    prisma.recoveryRequest.update({ where: { id: request.id }, data: { resetUsedAt: new Date() } }),
  ]);

  await prisma.auditLog.create({
    data: {
      actorId: user.id,
      actorName: user.name,
      action: 'RESET_PASSWORD',
      targetId: user.id,
      targetName: user.name,
      reason: 'Contraseña creada desde el enlace de recuperación',
    },
  });

  return user;
}

export async function findActiveRecoveryForUser(userId: string): Promise<RecoveryRequest | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { identityCard: true },
  });
  const conditions: Prisma.RecoveryRequestWhereInput[] = [{ userId }];
  if (user?.identityCard) conditions.push({ identityCard: user.identityCard });

  return prisma.recoveryRequest.findFirst({
    where: {
      status: { in: ['PENDIENTE', 'REVISADA'] },
      resetUsedAt: null,
      OR: conditions,
    },
    orderBy: { createdAt: 'desc' },
  });
}

export interface RecoveryStatus {
  status: string;
  pending: boolean;
  reviewed: boolean;
  challengeSentAt: string | null;
  expiresAt: string | null;
  canDelete: boolean;
  canSetPassword: boolean;
  notification: string | null;
  verifiedAt: string | null;
}

export async function recoveryStatusForUser(userId: string): Promise<RecoveryStatus | null> {
  const request = await findActiveRecoveryForUser(userId);
  if (!request) return null;
  const reviewed = request.status === 'REVISADA';
  const activeChallenge = Boolean(
    request.challengeSentAt &&
      request.challengeHash &&
      request.challengeExpiry &&
      request.challengeExpiry.getTime() >= Date.now(),
  );
  return {
    status: request.status,
    pending: request.status === 'PENDIENTE',
    reviewed,
    challengeSentAt: request.challengeSentAt?.toISOString() || null,
    expiresAt: request.challengeExpiry?.toISOString() || null,
    canDelete: Boolean(request.challengeSentAt),
    canSetPassword: reviewed && activeChallenge,
    notification: reviewed ? 'ya puedes crear una nueva contraseña' : null,
    verifiedAt: request.verifiedAt?.toISOString() || null,
  };
}

/** Bloquea publicar y reservar mientras la recuperación no se complete con la contraseña. */
export const requireNoPendingRecovery: RequestHandler = async (req, res, next) => {
  const user = (req as AuthedRequest).user;
  if (!user) {
    next();
    return;
  }
  try {
    const active = await findActiveRecoveryForUser(user.id);
    if (active) {
      res.status(423).json({
        error: 'Tu cuenta está en recuperación. No puedes publicar ni reservar hasta que guardes tu nueva contraseña.',
      });
      return;
    }
    next();
  } catch (error) {
    next(error);
  }
};
