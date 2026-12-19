import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAdmin, requireGestor, type AuthedRequest } from '../lib/auth';
import { wrap } from '../lib/http';
import { backupFileName, buildBackupZip, restoreBackupZip } from '../lib/backup';
import { approveRecovery } from '../lib/recovery';
import { seasonFor, seasonalPrice, seasonalThird } from '../lib/season';
import { adminDeletePolicy, parseAdminEditChanges, propertyStatusFromApplications } from '../lib/propertyPolicy';

const router = Router();

router.use(requireGestor);

const round = (value: number) => Math.round(value * 100) / 100;
const daysBetween = (from: Date, to = new Date()) =>
  Math.max(0, Math.floor((to.getTime() - from.getTime()) / 86_400_000));

const workOrderSchema = z.object({
  propertyId: z.string().optional().or(z.literal('')),
  title: z.string().trim().min(3, 'Escribe el título de la incidencia').max(120),
  description: z.string().trim().min(5, 'Describe la incidencia').max(2000),
  priority: z.enum(['BAJA', 'MEDIA', 'ALTA']).default('MEDIA'),
});

const workOrderStatusSchema = z.object({
  status: z.enum(['PENDIENTE', 'EN_CURSO', 'RESUELTO']),
});

const taskStatusSchema = z.object({
  status: z.enum(['PENDIENTE', 'COMPLETADA']),
});

const recoveryStatusSchema = z.object({
  status: z.enum(['PENDIENTE', 'REVISADA']),
});

const userEditSchema = z.object({
  name: z.string().trim().min(2, 'Escribe el nombre').max(80).optional(),
  email: z.union([z.string().trim().email('Correo inválido'), z.literal('')]).optional(),
  nick: z.union([z.string().trim().min(2).max(40), z.literal('')]).optional(),
  phone: z.string().trim().min(8, 'Teléfono inválido').max(30).optional(),
  identityCard: z.union([z.string().trim().regex(/^\d{11}$/, 'El carnet debe tener 11 números.'), z.literal('')]).optional(),
  role: z.enum(['ARRENDADOR', 'INQUILINO', 'GESTOR', 'ADMIN']).optional(),
  landlordType: z.enum(['DIVISA', 'MONEDA_NACIONAL', 'VACACIONAL']).nullable().optional(),
  why: z.string().trim().min(5, 'Escribe el motivo de la modificación').max(500),
});

const userDeleteSchema = z.object({
  password: z.string().min(1, 'Escribe tu contraseña para confirmar'),
  why: z.string().trim().min(5, 'Escribe el motivo de la eliminación').max(500),
});

const restoreSchema = z.object({
  zipBase64: z.string().min(100, 'Selecciona el archivo ZIP de la copia'),
});

const contractSchema = z.object({
  propertyId: z.string().min(1).optional(),
  partyType: z.enum(['INQUILINO', 'ARRENDADOR']).default('INQUILINO'),
  tenantId: z.string().min(1),
  template: z.string().default('Estándar cubano'),
  deposit: z.coerce.number().nonnegative().default(0),
  depositCurrency: z.enum(['CUP', 'USD', 'EUR']).default('CUP'),
  startDate: z.string().refine((value) => !Number.isNaN(new Date(value).getTime()), 'Fecha inválida'),
  endDate: z.string().refine((value) => !Number.isNaN(new Date(value).getTime()), 'Fecha inválida'),
});

router.get(
  '/overview',
  wrap(async (req, res) => {
    const actor = (req as AuthedRequest).user!;
    const now = new Date();
    const [users, properties, applications, invoices, contracts, workOrders, tasks, recoveryRequests, auditLogs] =
      await Promise.all([
        prisma.user.findMany({
          select: {
            id: true,
            name: true,
            email: true,
            nick: true,
            phone: true,
            identityCard: true,
            whatsappPhone: true,
            role: true,
            landlordType: true,
            whatsappAlerts: true,
            residentNational: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'asc' },
        }),
        prisma.property.findMany({
          orderBy: { createdAt: 'desc' },
          include: { _count: { select: { views: true } } },
        }),
        prisma.application.findMany({ orderBy: { createdAt: 'desc' } }),
        prisma.invoice.findMany({ orderBy: { createdAt: 'desc' } }),
        prisma.contract.findMany({ orderBy: { createdAt: 'desc' } }),
        prisma.workOrder.findMany({ orderBy: { createdAt: 'desc' } }),
        prisma.automationTask.findMany({ orderBy: { dueDate: 'asc' } }),
        prisma.recoveryRequest.findMany({ orderBy: { createdAt: 'desc' } }),
        prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 50 }),
      ]);

    const userMap = new Map(users.map((user) => [user.id, user]));
    const propertyMap = new Map(properties.map((property) => [property.id, property]));
    const invoiceByApplication = new Map(
      invoices.filter((invoice) => invoice.applicationId).map((invoice) => [invoice.applicationId!, invoice]),
    );

    const enrichedInvoices = invoices.map((invoice) => {
      const status =
        invoice.status === 'PENDIENTE' && new Date(invoice.dueDate) < now ? 'VENCIDO' : invoice.status;
      return {
        ...invoice,
        status,
        tenantName: userMap.get(invoice.tenantId)?.name || 'Inquilino',
        ownerName: userMap.get(invoice.ownerId)?.name || 'Arrendador',
        propertyTitle: propertyMap.get(invoice.propertyId)?.title || 'Propiedad',
      };
    });

    const profiles = users.map((user) => ({
      ...user,
      contactType:
        user.role === 'ARRENDADOR'
          ? 'Propietario'
          : user.role === 'GESTOR' || user.role === 'ADMIN'
            ? 'Administrador'
            : 'Huésped / Inquilino',
      whatsapp: user.whatsappPhone || user.phone || 'Sin teléfono',
      email: user.email || 'Sin correo',
    }));

    const pipeline = applications.map((application) => {
      const column =
        application.status === 'APPROVED'
          ? 'APROBADA'
          : application.status === 'REJECTED'
            ? 'RECHAZADA'
            : application.reservationConfirmed
              ? 'RESERVA'
              : 'PENDIENTE';
      const invoice = invoiceByApplication.get(application.id);
      return {
        ...application,
        column,
        tenantName: userMap.get(application.tenantId)?.name || 'Inquilino',
        tenantPhone: userMap.get(application.tenantId)?.phone || 'Sin teléfono',
        propertyTitle: propertyMap.get(application.propertyId)?.title || 'Propiedad',
        paid: invoice?.status === 'PAGADO',
        paidAmount: invoice?.amount ?? application.reservationAmount ?? 0,
        currency: propertyMap.get(application.propertyId)?.currency || application.reservationCurrency || 'CUP',
      };
    });

    const inventory = properties.map((property) => {
      const propertyApplications = applications.filter(
        (application) => application.propertyId === property.id,
      );
      const lifecycle = propertyStatusFromApplications(propertyApplications);
      const { _count, ...rest } = property;
      return {
        ...rest,
        status: property.hiddenAt
          ? 'Eliminada'
          : lifecycle === 'DISPONIBLE'
            ? property.available
              ? 'Disponible'
              : 'No disponible'
            : lifecycle === 'RESERVADA'
              ? 'Reservada'
              : lifecycle === 'OCUPADA'
                ? 'Ocupada'
                : 'Rechazada',
        hidden: Boolean(property.hiddenAt),
        views: _count.views,
        adminEditChanges: parseAdminEditChanges(property.adminEditChanges),
        adminPolicy: adminDeletePolicy({
          available: property.available,
          createdAt: property.createdAt,
          applications: propertyApplications,
          viewsCount: _count.views,
          hidden: Boolean(property.hiddenAt),
        }),
        ownerName: userMap.get(property.ownerId)?.name || 'Arrendador',
        requests: propertyApplications.length,
        vacancyDays: property.available ? daysBetween(property.createdAt, now) : 0,
      };
    });

    const reservations = applications
      .filter((application) => application.reservationConfirmed)
      .map((application) => {
        const property = propertyMap.get(application.propertyId);
        const seasonDate = application.reservedAt || application.createdAt;
        const season = seasonFor(seasonDate);
        return {
          id: application.id,
          propertyId: application.propertyId,
          propertyTitle: property?.title || 'Propiedad',
          tenantName: userMap.get(application.tenantId)?.name || 'Inquilino',
          ownerName: userMap.get(property?.ownerId || '')?.name || 'Arrendador',
          reservedAt: application.reservedAt || application.createdAt,
          status: application.status,
          basePrice: property?.price || 0,
          currency: property?.currency || application.reservationCurrency || 'CUP',
          season: season.name,
          seasonLabel: season.label,
          factor: season.factor,
          seasonalPrice: seasonalPrice(property?.price || 0, seasonDate),
          seasonalThird: seasonalThird(property?.price || 0, seasonDate),
          paidAmount: application.reservationAmount || 0,
          paid: invoiceByApplication.get(application.id)?.status === 'PAGADO',
        };
      });

    const enrichedContracts = contracts.map((contract) => ({
      ...contract,
      propertyTitle:
        contract.partyType === 'ARRENDADOR'
          ? 'Contrato de arrendador'
          : propertyMap.get(contract.propertyId || '')?.title || 'Propiedad',
      tenantName:
        contract.partyType === 'ARRENDADOR'
          ? userMap.get(contract.ownerId)?.name || 'Arrendador'
          : userMap.get(contract.tenantId)?.name || 'Inquilino',
      ownerName: userMap.get(contract.ownerId)?.name || 'Arrendador',
      renewalSoon: contract.renewalDate
        ? daysBetween(now, new Date(contract.renewalDate)) <= 30
        : false,
      endingSoon: daysBetween(now, new Date(contract.endDate)) <= 30,
    }));

    const enrichedWorkOrders = workOrders.map((order) => ({
      ...order,
      propertyTitle: propertyMap.get(order.propertyId || '')?.title || 'General',
    }));

    const enrichedTasks = tasks.map((task) => ({
      ...task,
      propertyTitle: propertyMap.get(task.propertyId || '')?.title || 'General',
      typeLabel: task.type === 'CLEANING' ? 'Limpieza entre huéspedes' : 'Mantenimiento preventivo',
      overdue: new Date(task.dueDate) < now && task.status !== 'COMPLETADA',
    }));

    const paidInvoices = enrichedInvoices.filter((invoice) => invoice.status === 'PAGADO');
    const totalIncome = paidInvoices.reduce((sum, invoice) => sum + invoice.amount, 0);
    const occupied = properties.filter((property) => !property.available).length;
    const availableProperties = properties.filter((property) => property.available);
    const vacancyDays = availableProperties.length
      ? availableProperties.reduce((sum, property) => sum + daysBetween(property.createdAt, now), 0) /
        availableProperties.length
      : 0;

    const commissionRate = 0.15;
    const liquidationMap = new Map<
      string,
      { ownerId: string; ownerName: string; income: number; commission: number; expenses: number; net: number }
    >();
    for (const invoice of paidInvoices) {
      const entry = liquidationMap.get(invoice.ownerId) || {
        ownerId: invoice.ownerId,
        ownerName: invoice.ownerName,
        income: 0,
        commission: 0,
        expenses: 0,
        net: 0,
      };
      entry.income += invoice.amount;
      entry.commission += invoice.amount * commissionRate;
      entry.net = entry.income - entry.commission - entry.expenses;
      liquidationMap.set(invoice.ownerId, entry);
    }
    const liquidations = Array.from(liquidationMap.values()).map((entry) => ({
      ...entry,
      income: round(entry.income),
      commission: round(entry.commission),
      net: round(entry.net),
    }));

    const metrics = {
      totalProperties: properties.length,
      occupancy: properties.length ? round((occupied / properties.length) * 100) : 0,
      averageIncome: properties.length ? round(totalIncome / properties.length) : 0,
      vacancyDays: round(vacancyDays),
      totalIncome: round(totalIncome),
      reservations: reservations.length,
      paidInvoices: paidInvoices.length,
      overdueInvoices: enrichedInvoices.filter((invoice) => invoice.status === 'VENCIDO').length,
      openWorkOrders: workOrders.filter((order) => order.status !== 'RESUELTO').length,
      pendingRecovery: recoveryRequests.filter(
        (request) => request.status === 'PENDIENTE' || (request.status === 'REVISADA' && !request.resetUsedAt),
      ).length,
      commissionRate,
    };

    res.json({
      profiles,
      pipeline,
      inventory,
      reservations,
      invoices: enrichedInvoices,
      contracts: enrichedContracts,
      workOrders: enrichedWorkOrders,
      tasks: enrichedTasks,
      recoveryRequests: actor.role === 'ADMIN' ? recoveryRequests : [],
      auditLogs: actor.role === 'ADMIN' ? auditLogs : [],
      liquidations,
      metrics,
    });
  }),
);

router.post(
  '/work-orders',
  wrap(async (req, res) => {
    const data = workOrderSchema.parse(req.body);
    const reporter = (req as AuthedRequest).user!;
    const order = await prisma.workOrder.create({
      data: {
        propertyId: data.propertyId || null,
        reporterId: reporter.id,
        reporterName: reporter.name || 'Administrador',
        title: data.title,
        description: data.description,
        priority: data.priority,
      },
    });
    res.status(201).json({ order });
  }),
);

router.patch(
  '/work-orders/:id',
  wrap(async (req, res) => {
    const { status } = workOrderStatusSchema.parse(req.body);
    const order = await prisma.workOrder.update({
      where: { id: req.params.id },
      data: { status, resolvedAt: status === 'RESUELTO' ? new Date() : null },
    });
    res.json({ order });
  }),
);

router.patch(
  '/tasks/:id',
  wrap(async (req, res) => {
    const { status } = taskStatusSchema.parse(req.body);
    const task = await prisma.automationTask.update({
      where: { id: req.params.id },
      data: { status },
    });
    res.json({ task });
  }),
);

router.patch(
  '/invoices/:id/paid',
  wrap(async (_req, res) => {
    const invoice = await prisma.invoice.update({
      where: { id: _req.params.id },
      data: { status: 'PAGADO', paidAt: new Date() },
    });
    res.json({ invoice });
  }),
);

/**
 * «Reabrir» en el panel ADMIN aprueba la recuperación: pasa a REVISADA, asegura
 * la combinación por WhatsApp, envía la contraseña Qva-... y avisa al usuario
 * en su perfil. PENDIENTE se conserva como reapertura de soporte.
 */
router.patch(
  '/recovery/:id',
  requireAdmin,
  wrap(async (req, res) => {
    const { status } = recoveryStatusSchema.parse(req.body);
    const actor = (req as AuthedRequest).user!;

    if (status === 'REVISADA') {
      const result = await approveRecovery(req.params.id, actor);
      const request = await prisma.recoveryRequest.findUnique({ where: { id: req.params.id } });
      res.json({ request, ...result });
      return;
    }

    const existing = await prisma.recoveryRequest.findUnique({ where: { id: req.params.id } });
    if (!existing) {
      res.status(404).json({ error: 'Solicitud de recuperación no encontrada' });
      return;
    }

    const request = await prisma.recoveryRequest.update({
      where: { id: existing.id },
      data: {
        status: 'PENDIENTE',
        challengeHash: null,
        challengeSentAt: null,
        challengeExpiry: null,
        attempts: 0,
        verifiedAt: null,
        resetJti: null,
        resetUsedAt: null,
      },
    });

    await prisma.auditLog.create({
      data: {
        actorId: actor.id!,
        actorName: actor.name || 'Administrador',
        action: 'REABRIR_RECUPERACION',
        targetId: existing.userId || existing.id,
        targetName: 'Solicitud de recuperación',
        reason: 'Reabierta por el administrador para nueva validación',
      },
    });

    res.json({ request });
  }),
);

router.post(
  '/contracts',
  wrap(async (req, res) => {
    const data = contractSchema.parse(req.body);
    const startDate = new Date(data.startDate);
    const endDate = new Date(data.endDate);
    const renewalDate = new Date(endDate);
    renewalDate.setDate(renewalDate.getDate() - 30);

    if (data.partyType === 'ARRENDADOR') {
      const landlord = await prisma.user.findUnique({
        where: { id: data.tenantId },
        select: { id: true, role: true },
      });
      if (!landlord || landlord.role !== 'ARRENDADOR') {
        res.status(404).json({ error: 'Arrendador no encontrado' });
        return;
      }

      const contract = await prisma.contract.create({
        data: {
          code: `AQV-${new Date().getFullYear()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
          propertyId: null,
          partyType: 'ARRENDADOR',
          tenantId: landlord.id,
          ownerId: landlord.id,
          template: 'Arrendador autorizado',
          monthlyRent: 0,
          currency: 'CUP',
          deposit: 0,
          depositCurrency: 'CUP',
          startDate,
          endDate,
          renewalDate,
        },
      });
      res.status(201).json({ contract });
      return;
    }

    if (!data.propertyId) {
      res.status(400).json({ error: 'Selecciona la propiedad del contrato.' });
      return;
    }

    const property = await prisma.property.findUnique({
      where: { id: data.propertyId },
      select: { price: true, currency: true, ownerId: true },
    });
    if (!property) {
      res.status(404).json({ error: 'Propiedad no encontrada' });
      return;
    }

    const contract = await prisma.contract.create({
      data: {
        code: `AQV-${new Date().getFullYear()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
        propertyId: data.propertyId,
        partyType: 'INQUILINO',
        tenantId: data.tenantId,
        ownerId: property.ownerId,
        template: data.template,
        monthlyRent: property.price,
        currency: property.currency,
        deposit: data.deposit,
        depositCurrency: data.depositCurrency,
        startDate,
        endDate,
        renewalDate,
      },
    });
    res.status(201).json({ contract });
  }),
);

/** Activa o desactiva un contrato (incluido el contrato de arrendador autorizado). */
router.patch(
  '/contracts/:id/status',
  wrap(async (req, res) => {
    const status = String(req.body?.status || '').toUpperCase();
    if (!['ACTIVO', 'FINALIZADO'].includes(status)) {
      res.status(400).json({ error: 'Estado de contrato inválido.' });
      return;
    }
    const contract = await prisma.contract.update({
      where: { id: req.params.id },
      data: { status },
    });
    res.json({ contract });
  }),
);

/** La cuenta administrador puede modificar perfiles y dejar constancia del motivo. */
router.patch(
  '/users/:id',
  requireAdmin,
  wrap(async (req, res) => {
    const data = userEditSchema.parse(req.body);
    const actor = (req as AuthedRequest).user!;
    const target = await prisma.user.findUnique({
      where: { id: req.params.id },
      select: { id: true, name: true },
    });
    if (!target) {
      res.status(404).json({ error: 'Usuario no encontrado' });
      return;
    }

    const patch: Record<string, unknown> = {};
    if (data.name !== undefined) patch.name = data.name;
    if (data.email !== undefined) patch.email = data.email || null;
    if (data.nick !== undefined) patch.nick = data.nick || null;
    if (data.phone !== undefined) {
      patch.phone = data.phone;
      patch.phoneNormalized = data.phone.replace(/\D/g, '');
    }
    if (data.identityCard !== undefined) patch.identityCard = data.identityCard || null;
    if (data.role !== undefined) patch.role = data.role;
    if (data.landlordType !== undefined) patch.landlordType = data.landlordType;

    try {
      const updated = await prisma.$transaction([
        prisma.user.update({ where: { id: target.id }, data: patch as never }),
        prisma.auditLog.create({
          data: {
            actorId: actor.id!,
            actorName: actor.name || 'Administrador',
            action: 'EDITAR_USUARIO',
            targetId: target.id,
            targetName: target.name,
            reason: data.why,
          },
        }),
      ]);
      res.json({ ok: true, id: updated[0].id });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') {
        res.status(409).json({ error: 'Ese correo, nick, teléfono o carnet ya está en uso' });
        return;
      }
      throw error;
    }
  }),
);

/** Borrado en dos pasos: requiere la contraseña del administrador y el motivo. */
router.delete(
  '/users/:id',
  requireAdmin,
  wrap(async (req, res) => {
    const data = userDeleteSchema.parse(req.body);
    const actor = (req as AuthedRequest).user!;
    if (req.params.id === actor.id) {
      res.status(400).json({ error: 'No puedes eliminar tu propia cuenta' });
      return;
    }

    const [target, current] = await Promise.all([
      prisma.user.findUnique({ where: { id: req.params.id }, select: { id: true, name: true } }),
      prisma.user.findUnique({ where: { id: actor.id }, select: { password: true } }),
    ]);
    if (!target) {
      res.status(404).json({ error: 'Usuario no encontrado' });
      return;
    }
    if (!current || !(await bcrypt.compare(data.password, current.password))) {
      res.status(401).json({ error: 'Contraseña incorrecta' });
      return;
    }

    await prisma.$transaction([
      prisma.auditLog.create({
        data: {
          actorId: actor.id!,
          actorName: actor.name || 'Administrador',
          action: 'ELIMINAR_USUARIO',
          targetId: target.id,
          targetName: target.name,
          reason: data.why,
        },
      }),
      prisma.user.delete({ where: { id: target.id } }),
    ]);
    res.json({ ok: true });
  }),
);

/** Descarga la copia completa con nombre backup_YYYY-MM-DD_HH-mm-ss.zip. */
router.get(
  '/backup',
  wrap(async (_req, res) => {
    const zip = await buildBackupZip();
    res.set('Content-Type', 'application/zip');
    res.set('Content-Disposition', `attachment; filename="${backupFileName()}"`);
    res.send(zip);
  }),
);

/** Restaura cuentas e informes desde una copia generada por este panel. Solo ADMIN. */
router.post(
  '/restore',
  requireAdmin,
  wrap(async (req, res) => {
    const { zipBase64 } = restoreSchema.parse(req.body);
    const result = await restoreBackupZip(Buffer.from(zipBase64, 'base64'));
    const actor = (req as AuthedRequest).user!;
    await prisma.auditLog.create({
      data: {
        actorId: actor.id!,
        actorName: actor.name || 'Administrador',
        action: 'RESTAURAR_SITIO',
        targetId: actor.id!,
        targetName: 'Copia de seguridad',
        reason: `Restauración de la copia generada el ${result.createdAt || 'fecha desconocida'}`,
      },
    });
    res.json({ ok: true, ...result });
  }),
);

export default router;
