import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth, type AuthedRequest } from '../lib/auth';
import { findActiveRecoveryForUser, requireNoPendingRecovery } from '../lib/recovery';
import { wrap } from '../lib/http';
import { formatMoney, notify, notifyOwner } from '../lib/notifier';

const router = Router();

const createSchema = z.object({
  message: z.string().trim().min(10, 'Escribe un mensaje un poco más largo').max(2000),
  moveInDate: z
    .string()
    .refine((value) => !Number.isNaN(new Date(value).getTime()), 'Fecha inválida')
    .optional(),
});

const statusSchema = z.object({
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED']),
});

const reserveSchema = z.object({
  propertyId: z.string().min(1, 'Indica la propiedad a reservar'),
  password: z.string().min(1, 'Escribe tu contraseña'),
});

/** Confirma la reserva con la contraseña de la cuenta y la deja visible al arrendador. */
router.post(
  '/reserve',
  requireAuth,
  requireNoPendingRecovery,
  wrap(async (req, res) => {
    const data = reserveSchema.parse(req.body);
    const tenantId = (req as AuthedRequest).user!.id;

    const account = await prisma.user.findUnique({
      where: { id: tenantId },
      select: { password: true },
    });
    if (!account || !(await bcrypt.compare(data.password, account.password))) {
      res.status(401).json({ error: 'Contraseña incorrecta' });
      return;
    }

    const property = await prisma.property.findUnique({
      where: { id: data.propertyId },
      select: { ownerId: true, available: true, title: true, price: true, currency: true },
    });
    if (!property) {
      res.status(404).json({ error: 'Propiedad no encontrada' });
      return;
    }
    if (!property.available) {
      res.status(400).json({ error: 'Esta propiedad ya no está disponible' });
      return;
    }
    if (property.ownerId === tenantId) {
      res.status(400).json({ error: 'No puedes reservar tu propia propiedad' });
      return;
    }

    const amount = Math.round((property.price / 3) * 100) / 100;
    const existing = await prisma.application.findUnique({
      where: { propertyId_tenantId: { propertyId: data.propertyId, tenantId } },
    });
    if (existing?.status === 'APPROVED') {
      res.status(409).json({ error: 'Ya tienes una solicitud aprobada para esta propiedad' });
      return;
    }

    const reservedAt = new Date();
    const reservation = {
      status: 'PENDING',
      reservationConfirmed: true,
      reservedAt,
      reservationAmount: amount,
      reservationCurrency: property.currency,
    };

    const application = existing
      ? await prisma.application.update({ where: { id: existing.id }, data: reservation })
      : await prisma.application.create({
          data: {
            propertyId: data.propertyId,
            tenantId,
            message: 'Reserva de alojamiento confirmada por el inquilino.',
            ...reservation,
          },
        });

    const existingInvoice = await prisma.invoice.findFirst({
      where: { applicationId: application.id },
      select: { id: true },
    });
    if (!existingInvoice) {
      await prisma.invoice.create({
        data: {
          applicationId: application.id,
          propertyId: application.propertyId,
          tenantId,
          ownerId: property.ownerId,
          concept: 'Tercera parte del alquiler',
          amount,
          currency: property.currency,
          status: 'PAGADO',
          dueDate: reservedAt,
          paidAt: reservedAt,
        },
      });
    }

    const existingContract = await prisma.contract.findFirst({
      where: { propertyId: application.propertyId, tenantId },
      select: { id: true },
    });
    if (!existingContract) {
      const endDate = new Date(reservedAt);
      endDate.setFullYear(endDate.getFullYear() + 1);
      const renewalDate = new Date(endDate);
      renewalDate.setDate(renewalDate.getDate() - 30);

      const contract = await prisma.contract.create({
        data: {
          code: `AQV-${reservedAt.getFullYear()}-${application.id.slice(-6).toUpperCase()}`,
          propertyId: application.propertyId,
          tenantId,
          ownerId: property.ownerId,
          template: 'Estándar cubano',
          monthlyRent: property.price,
          currency: property.currency,
          deposit: property.price,
          depositCurrency: property.currency,
          startDate: reservedAt,
          endDate,
          renewalDate,
        },
      });

      const cleaningDate = new Date(reservedAt);
      cleaningDate.setDate(cleaningDate.getDate() + 1);
      const maintenanceDate = new Date(reservedAt);
      maintenanceDate.setDate(maintenanceDate.getDate() + 90);

      await Promise.all([
        prisma.automationTask.create({
          data: {
            propertyId: application.propertyId,
            contractId: contract.id,
            type: 'CLEANING',
            title: 'Limpieza entre huéspedes',
            dueDate: cleaningDate,
          },
        }),
        prisma.automationTask.create({
          data: {
            propertyId: application.propertyId,
            contractId: contract.id,
            type: 'MAINTENANCE',
            title: 'Mantenimiento preventivo',
            dueDate: maintenanceDate,
          },
        }),
      ]);
    }

    res.status(existing ? 200 : 201).json({
      application,
      message: 'Reserva confirmada. El arrendador verá la notificación y el monto pagado.',
    });
  }),
);

router.post(
  '/property/:propertyId',
  requireAuth,
  requireNoPendingRecovery,
  wrap(async (req, res) => {
    const data = createSchema.parse(req.body);
    const tenantId = (req as AuthedRequest).user!.id;
    const propertyId = req.params.propertyId;

    const property = await prisma.property.findUnique({
      where: { id: propertyId },
      select: {
        ownerId: true,
        available: true,
        title: true,
        price: true,
        currency: true,
        city: true,
        address: true,
        type: true,
      },
    });

    if (!property) {
      res.status(404).json({ error: 'Propiedad no encontrada' });
      return;
    }
    if (!property.available) {
      res.status(400).json({ error: 'Esta propiedad ya no está disponible' });
      return;
    }
    if (property.ownerId === tenantId) {
      res.status(400).json({ error: 'No puedes solicitar tu propia propiedad' });
      return;
    }

    const existing = await prisma.application.findUnique({
      where: { propertyId_tenantId: { propertyId, tenantId } },
    });
    if (existing) {
      res.status(409).json({ error: 'Ya enviaste una solicitud para esta propiedad' });
      return;
    }

    const application = await prisma.application.create({
      data: {
        propertyId,
        tenantId,
        message: data.message,
        moveInDate: data.moveInDate ? new Date(data.moveInDate) : null,
      },
    });

    const [tenant, owner] = await Promise.all([
      prisma.user.findUnique({
        where: { id: tenantId },
        select: { name: true, email: true, phone: true },
      }),
      prisma.user.findUnique({
        where: { id: property.ownerId },
        select: {
          name: true,
          email: true,
          phone: true,
          whatsappPhone: true,
          whatsappAlerts: true,
        },
      }),
    ]);

    notify(
      `📨 *El arrendador recibió una solicitud nueva pendiente*\n` +
      `Arrendador: ${owner?.name || 'Usuario'} (${owner?.email || owner?.phone || 'sin correo'})\n` +
      `Teléfono arrendador: ${owner?.phone || 'No indicado'}\n\n` +
      `Propiedad: ${property.title}\n` +
      `Provincia: ${property.city}, ${property.address}\n` +
      `Precio de alquiler: ${formatMoney(property.price, property.currency)}\n` +
      `Inquilino: ${tenant?.name || 'Usuario'} (${tenant?.email || tenant?.phone || 'sin correo'})\n` +
      `Teléfono: ${tenant?.phone || 'No indicado'}\n` +
      `Estado: PENDIENTE\n\n` +
      `Mensaje: ${application.message}`,
    );

    notifyOwner(
      owner,
      `📩 *Tienes una nueva solicitud pendiente en AlquileresQva*\n` +
      `Propiedad: ${property.title}\n` +
      `Precio de alquiler: ${formatMoney(property.price, property.currency)}\n` +
      `Inquilino: ${tenant?.name || 'Usuario'} (${tenant?.email || tenant?.phone || 'sin correo'})\n` +
      `Teléfono: ${tenant?.phone || 'No indicado'}\n\n` +
      `Mensaje: ${application.message}\n\n` +
      `Estado: PENDIENTE · Revisa tu panel para responder.`,
    );

    res.status(201).json({ application, message: `Solicitud enviada para ${property.title}` });
  }),
);

router.get(
  '/mine',
  requireAuth,
  wrap(async (req, res) => {
    const applications = await prisma.application.findMany({
      where: { tenantId: (req as AuthedRequest).user!.id },
      orderBy: { createdAt: 'desc' },
      include: {
        property: {
          select: {
            id: true,
            title: true,
            price: true,
            currency: true,
            city: true,
            address: true,
            imageUrl: true,
            type: true,
          },
        },
      },
    });
    res.json({ items: applications });
  }),
);

router.get(
  '/received',
  requireAuth,
  wrap(async (req, res) => {
    const userId = (req as AuthedRequest).user!.id;
    const activeRecovery = await findActiveRecoveryForUser(userId);
    const applications = await prisma.application.findMany({
      where: {
        property: { ownerId: userId },
        ...(activeRecovery ? { status: 'PENDING' } : {}),
      },
      orderBy: { createdAt: 'desc' },
      include: {
        tenant: { select: { id: true, name: true, email: true, phone: true } },
        property: {
          select: { id: true, title: true, price: true, currency: true, city: true, imageUrl: true },
        },
      },
    });
    res.json({ items: applications });
  }),
);

router.patch(
  '/:id/status',
  requireAuth,
  requireNoPendingRecovery,
  wrap(async (req, res) => {
    const { status } = statusSchema.parse(req.body);
    const userId = (req as AuthedRequest).user!.id;

    const application = await prisma.application.findUnique({
      where: { id: req.params.id },
      include: {
        property: {
          select: {
            ownerId: true,
            title: true,
            price: true,
            currency: true,
            city: true,
            address: true,
            type: true,
          },
        },
        tenant: { select: { name: true, email: true, phone: true, whatsappPhone: true } },
      },
    });

    if (!application) {
      res.status(404).json({ error: 'Solicitud no encontrada' });
      return;
    }
    if (application.property.ownerId !== userId) {
      res.status(403).json({ error: 'Solo el arrendador puede responder esta solicitud' });
      return;
    }

    const updated = await prisma.application.update({
      where: { id: req.params.id },
      data: { status },
    });

    const otherApproved = await prisma.application.count({
      where: {
        propertyId: application.propertyId,
        id: { not: application.id },
        status: 'APPROVED',
      },
    });
    const propertyAvailable = status !== 'APPROVED' && otherApproved === 0;
    await prisma.property.update({
      where: { id: application.propertyId },
      data: { available: propertyAvailable },
    });

    if (status === 'APPROVED') {
      const [owner, remaining] = await Promise.all([
        prisma.user.findUnique({
          where: { id: userId },
          select: { name: true, phone: true },
        }),
        prisma.property.findMany({
          where: {
            ownerId: userId,
            available: true,
            id: { not: application.propertyId },
          },
          orderBy: { createdAt: 'desc' },
          take: 20,
          select: { title: true, price: true, currency: true, city: true, address: true },
        }),
      ]);

      // --- LÓGICA DE COMISIONES DEL 10% ---
      // 1. Admin (arrendador) recibe el 10% del precio de la propiedad
      const commissionAmount = Math.round((application.property.price * 0.1) * 100) / 100;
      await prisma.invoice.create({
        data: {
          applicationId: application.id,
          propertyId: application.propertyId,
          ownerId: application.property.ownerId,
          tenantId: application.tenantId,
          concept: 'Comisión por reserva confirmada',
          amount: commissionAmount,
          currency: application.property.currency,
          status: 'PENDIENTE',
          dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 días
        },
      });

      // 2. Si el arrendador tiene un gestor asociado (rol GESTOR con contrato), el gestor recibe 10% de la comisión del admin
      const gestor = await prisma.user.findFirst({
        where: { role: 'GESTOR', NOT: { id: userId } }, // gestor distinto al arrendador
        select: { id: true, name: true, email: true },
      });

      if (gestor && commissionAmount > 0) {
        const gestorCommission = Math.round((commissionAmount * 0.1) * 100) / 100; // 10% de la comisión del admin
        await prisma.invoice.create({
          data: {
            applicationId: application.id,
            propertyId: application.propertyId,
            ownerId: gestor.id,
            tenantId: application.tenantId,
            concept: 'Comisión gestor por reserva del arrendador',
            amount: gestorCommission,
            currency: application.property.currency,
            status: 'PENDIENTE',
            dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          },
        });
      }
      // ---------------------------------------

      const lines = [
        '✅ *Solicitud aprobada · disponibilidad actualizada*',
        `Arrendador: ${owner?.name || 'Usuario'}`,
        `Contacto: ${owner?.phone ? `#${owner.phone}` : 'No indicado'}`,
        '',
        `Propiedad aprobada: ${application.property.title}`,
        'Estado: APROBADA',
        `Disponibilidad: ${propertyAvailable ? 'Disponible' : 'No disponible'}`,
        `Inquilino: ${application.tenant.name} (${application.tenant.phone || 'sin teléfono'})`,
        '',
        '📋 *Queda disponible de este arrendador:*',
      ];

      if (remaining.length === 0) {
        lines.push('No quedan propiedades disponibles.');
      } else {
        remaining.forEach((item, index) => {
          const location = [item.city, item.address].filter(Boolean).join(', ');
          lines.push(
            `${index + 1}. ${item.title} — ${formatMoney(item.price, item.currency)}` +
              (location ? ` · ${location}` : ''),
          );
        });
      }

      notify(lines.join('\n'));
    }

    if (status === 'REJECTED') {
      // El reporte va al WhatsApp del administrador, con los teléfonos de ambas partes.
      const owner = await prisma.user.findUnique({
        where: { id: userId },
        select: { name: true, phone: true, whatsappPhone: true },
      });
      notify(
        `🏠 *Ocupado · solicitud rechazada*\n` +
          `Arrendador: ${owner?.name || 'Usuario'}\n` +
          `Teléfono arrendador: ${owner?.whatsappPhone || owner?.phone || 'No indicado'}\n` +
          `Inquilino: ${application.tenant.name}\n` +
          `Teléfono inquilino: ${application.tenant.whatsappPhone || application.tenant.phone || 'No indicado'}\n` +
          `Propiedad: ${application.property.title}\n` +
          `Estado: Ocupado`,
      );
    }

    res.json({ application: updated });
  }),
);

export default router;
