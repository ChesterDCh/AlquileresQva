import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth, type AuthedRequest } from '../lib/auth';
import { wrap } from '../lib/http';

const router = Router();

const createSchema = z.object({
  propertyId: z.string().optional().or(z.literal('')),
  title: z.string().trim().min(3, 'Escribe el título de la incidencia').max(120),
  description: z.string().trim().min(5, 'Describe la incidencia').max(2000),
  priority: z.enum(['BAJA', 'MEDIA', 'ALTA']).default('MEDIA'),
});

/** Incidencias reportadas por inquilinos y arrendadores. */
router.post(
  '/',
  requireAuth,
  wrap(async (req, res) => {
    const data = createSchema.parse(req.body);
    const reporter = (req as AuthedRequest).user!;

    const order = await prisma.workOrder.create({
      data: {
        propertyId: data.propertyId || null,
        reporterId: reporter.id,
        reporterName: reporter.name || 'Usuario',
        title: data.title,
        description: data.description,
        priority: data.priority,
      },
    });

    res.status(201).json({
      order,
      message: 'Incidencia enviada. El administrador la verá en el panel de control.',
    });
  }),
);

router.get(
  '/mine',
  requireAuth,
  wrap(async (req, res) => {
    const reporter = (req as AuthedRequest).user!;
    const orders = await prisma.workOrder.findMany({
      where: { reporterId: reporter.id },
      orderBy: { createdAt: 'desc' },
    });

    const propertyIds = orders.map((order) => order.propertyId).filter(Boolean) as string[];
    const properties = propertyIds.length
      ? await prisma.property.findMany({
          where: { id: { in: propertyIds } },
          select: { id: true, title: true },
        })
      : [];
    const names = new Map(properties.map((property) => [property.id, property.title]));

    res.json({
      items: orders.map((order) => ({
        ...order,
        propertyTitle: order.propertyId ? names.get(order.propertyId) || 'Propiedad' : 'General',
      })),
    });
  }),
);

export default router;
