import { Prisma } from '@prisma/client';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { optionalAuth, requireAuth, type AuthedRequest } from '../lib/auth';
import { requireNoPendingRecovery, recoveryStatusForUser } from '../lib/recovery';
import {
  adminDeletePolicy,
  getEditPolicy,
  parseAdminEditChanges,
  propertyStatusFromApplications,
  type EditableApplication,
} from '../lib/propertyPolicy';
import { wrap } from '../lib/http';
import { notifyOwner } from '../lib/notifier';

const router = Router();

const listQuery = z.object({
  q: z.string().trim().optional(),
  city: z.string().trim().optional(),
  type: z.enum(['APARTMENT', 'HOUSE']).optional(),
  rentalType: z.enum(['HOURLY', 'DAILY', 'MONTHS', 'INDEFINITE']).optional(),
  landlordType: z.enum(['DIVISA', 'MONEDA_NACIONAL', 'VACACIONAL']).optional(),
  minPrice: z.coerce.number().nonnegative().optional(),
  maxPrice: z.coerce.number().positive().optional(),
  bedrooms: z.coerce.number().int().nonnegative().optional(),
  sort: z.enum(['newest', 'price_asc', 'price_desc']).default('newest'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(24).default(12),
});

const propertyInput = z.object({
  title: z.string().trim().min(4, 'El título es muy corto').max(120),
  description: z.string().trim().min(10, 'Describe un poco más la propiedad').max(4000),
  type: z.enum(['APARTMENT', 'HOUSE']),
  rentalType: z.enum(['HOURLY', 'DAILY', 'MONTHS', 'INDEFINITE']).optional(),
  landlordType: z.enum(['DIVISA', 'MONEDA_NACIONAL', 'VACACIONAL']).optional(),
  currency: z.enum(['CUP', 'USD', 'EUR']).optional(),
  price: z.coerce.number().positive('El precio debe ser mayor a 0'),
  city: z.string().trim().min(2).max(80),
  address: z.string().trim().min(4).max(160),
  bedrooms: z.coerce.number().int().min(0).max(20),
  bathrooms: z.coerce.number().int().min(0).max(20).optional(),
  area: z.coerce.number().int().positive().max(100000).optional(),
  imageUrl: z.union([z.string().url('La imagen debe ser una URL válida'), z.literal('')]).optional(),
  imageUrls: z.array(z.string().url()).max(5, 'Máximo 5 imágenes').optional(),
  available: z.coerce.boolean().optional(),
});

const ownerSelect = { id: true, name: true } as const;

function parseImageUrls(value: string | null): string[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string').slice(0, 5)
      : [];
  } catch {
    return [];
  }
}

function serializeImageUrls(urls?: string[]): string | null {
  return urls?.length ? JSON.stringify(urls.slice(0, 5)) : null;
}

function withImages<T extends { imageUrls: string | null }>(property: T) {
  return { ...property, imageUrls: parseImageUrls(property.imageUrls) };
}

const RECENT_VIEW_MS = 24 * 60 * 60 * 1000;

type ViewStatus = 'NO_VISTO' | 'VISTO_RECIENTEMENTE' | 'VISTO';

function viewStatusFor(value?: string | null): ViewStatus {
  if (!value) return 'NO_VISTO';
  const elapsed = Date.now() - new Date(value).getTime();
  if (elapsed <= RECENT_VIEW_MS) return 'VISTO_RECIENTEMENTE';
  return 'VISTO';
}

function hasPropertyImage(property: { imageUrl: string | null; imageUrls: string[] }): boolean {
  return Boolean(property.imageUrls.length || property.imageUrl);
}

function listingBucket(property: {
  landlordType: string | null;
  currency: string | null;
}): number {
  if (property.landlordType !== 'MONEDA_NACIONAL') return 3;
  if (property.currency === 'CUP') return 0;
  if (property.currency === 'USD') return 1;
  return 2;
}

function withModeration<T extends {
  hiddenAt: Date | null;
  hiddenReason: string | null;
  hiddenByName: string | null;
  adminEditAt: Date | null;
  adminEditReason: string | null;
  adminEditChanges: string | null;
  adminEditByName: string | null;
}>(property: T) {
  return {
    ...property,
    hidden: Boolean(property.hiddenAt),
    adminEditChanges: parseAdminEditChanges(property.adminEditChanges),
  };
}

const adminChangeLabels: Record<string, string> = {
  title: 'Título',
  description: 'Descripción',
  type: 'Tipo',
  rentalType: 'Modalidad',
  landlordType: 'Tipo de arrendador',
  currency: 'Moneda',
  price: 'Precio',
  city: 'Provincia',
  address: 'Dirección',
  bedrooms: 'Habitaciones',
  bathrooms: 'Baños',
  area: 'Área',
  available: 'Disponibilidad',
};

function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Sí' : 'No';
  return String(value);
}

function describeAdminChanges(
  property: Record<string, unknown>,
  data: Record<string, unknown>,
  imageUrls: string[] | undefined,
): string[] {
  const changes: string[] = [];
  for (const [key, label] of Object.entries(adminChangeLabels)) {
    if (!Object.prototype.hasOwnProperty.call(data, key) || data[key] === undefined) continue;
    const before = property[key];
    const after = data[key];
    if (displayValue(before) !== displayValue(after)) {
      changes.push(`${label}: «${displayValue(before)}» → «${displayValue(after)}»`);
    }
  }
  if (
    imageUrls !== undefined &&
    JSON.stringify(imageUrls) !== JSON.stringify(parseImageUrls(property.imageUrls as string | null))
  ) {
    changes.push('Fotos: actualizadas');
  }
  return changes;
}

const adminEditSchema = propertyInput.partial().extend({
  reason: z.string().trim().min(3, 'Escribe el motivo de la edición').max(500),
});

router.get(
  '/',
  optionalAuth,
  wrap(async (req, res) => {
    const query = listQuery.parse(req.query);
    // Las publicaciones ocultas por el administrador solo aparecen en «Mis propiedades».
    const where: Prisma.PropertyWhereInput = { available: true, hiddenAt: null };

    if (query.q) {
      where.OR = [
        { title: { contains: query.q } },
        { city: { contains: query.q } },
        { address: { contains: query.q } },
      ];
    }
    if (query.city) where.city = { contains: query.city };
    if (query.type) where.type = query.type;
    if (query.rentalType) where.rentalType = query.rentalType;
    if (query.landlordType) where.landlordType = query.landlordType;
    if (query.bedrooms !== undefined) where.bedrooms = { gte: query.bedrooms };

    if (query.minPrice !== undefined || query.maxPrice !== undefined) {
      const price: Prisma.FloatFilter = {};
      if (query.minPrice !== undefined) price.gte = query.minPrice;
      if (query.maxPrice !== undefined) price.lte = query.maxPrice;
      where.price = price;
    }

    const user = (req as AuthedRequest).user;
    const isTenant = user?.role === 'INQUILINO';

    const properties = await prisma.property.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        owner: { select: ownerSelect },
        applications: { select: { status: true, reservationConfirmed: true, updatedAt: true } },
        _count: { select: { applications: true, views: true } },
      },
    });

    const favoriteIds = new Set<string>();
    const viewedAtById = new Map<string, string>();

    if (user) {
      const favorites = await prisma.favorite.findMany({
        where: { userId: user.id },
        select: { propertyId: true },
      });
      favorites.forEach((favorite) => favoriteIds.add(favorite.propertyId));
    }

    if (isTenant) {
      const views = await prisma.propertyView.findMany({
        where: { userId: user!.id },
        select: { propertyId: true, viewedAt: true },
      });
      views.forEach((view) => viewedAtById.set(view.propertyId, view.viewedAt.toISOString()));
    }

    const items = properties
      .map(({ _count, applications, ...property }) => {
        const viewedAt = viewedAtById.get(property.id) || null;
        return {
          ...withImages(property),
          favorite: favoriteIds.has(property.id),
          viewedAt,
          viewStatus: isTenant ? viewStatusFor(viewedAt) : undefined,
          applicationsCount: _count.applications,
          adminPolicy:
            user?.role === 'ADMIN'
              ? adminDeletePolicy({
                  available: property.available,
                  createdAt: property.createdAt,
                  applications,
                  viewsCount: _count.views,
                  hidden: Boolean(property.hiddenAt),
                })
              : undefined,
        };
      })
      .sort((a, b) => {
        const bucketOrder = listingBucket(a) - listingBucket(b);
        if (bucketOrder !== 0) return bucketOrder;

        const imageOrder = Number(hasPropertyImage(b)) - Number(hasPropertyImage(a));
        if (imageOrder !== 0) return imageOrder;

        if (isTenant) {
          const favoriteOrder = Number(b.favorite) - Number(a.favorite);
          if (favoriteOrder !== 0) return favoriteOrder;
        }

        if (query.sort === 'price_asc') return a.price - b.price;
        if (query.sort === 'price_desc') return b.price - a.price;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });

    const start = (query.page - 1) * query.limit;
    const total = items.length;

    res.json({
      items: items.slice(start, start + query.limit),
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    });
  }),
);

router.get(
  '/mine',
  requireAuth,
  wrap(async (req, res) => {
    const properties = await prisma.property.findMany({
      where: { ownerId: (req as AuthedRequest).user!.id },
      orderBy: { createdAt: 'desc' },
      include: {
        _count: { select: { applications: true, favorites: true } },
        applications: {
          select: { status: true, reservationConfirmed: true, updatedAt: true },
        },
      },
    });

    const availableCount = properties.filter((property) => property.available).length;
    const items = properties.map(({ _count, applications, ...property }) => ({
      ...withImages(property),
      ...withModeration(property),
      ...getEditPolicy(property, applications, availableCount),
      applicationsCount: _count.applications,
      favoritesCount: _count.favorites,
    }));

    res.json({ items, recovery: await recoveryStatusForUser((req as AuthedRequest).user!.id) });
  }),
);

router.get(
  '/favorites',
  requireAuth,
  wrap(async (req, res) => {
    const user = (req as AuthedRequest).user!;
    const favorites = await prisma.favorite.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      include: { property: { include: { owner: { select: ownerSelect } } } },
    });

    const viewedAtById = new Map<string, string>();
    if (user.role === 'INQUILINO') {
      const views = await prisma.propertyView.findMany({
        where: { userId: user.id },
        select: { propertyId: true, viewedAt: true },
      });
      views.forEach((view) => viewedAtById.set(view.propertyId, view.viewedAt.toISOString()));
    }

    const items = favorites
      .map((favorite) => {
        const viewedAt = viewedAtById.get(favorite.propertyId) || null;
        return {
          ...withImages(favorite.property),
          favorite: true,
          viewedAt,
          viewStatus: user.role === 'INQUILINO' ? viewStatusFor(viewedAt) : undefined,
        };
      })
      .sort((a, b) => {
        const bucketOrder = listingBucket(a) - listingBucket(b);
        if (bucketOrder !== 0) return bucketOrder;

        const imageOrder = Number(hasPropertyImage(b)) - Number(hasPropertyImage(a));
        if (imageOrder !== 0) return imageOrder;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });

    res.json({ items });
  }),
);

/**
 * Avisos de publicaciones nuevas. La web los consulta periódicamente para
 * mostrar un aviso emergente y notificar a los usuarios de la APK.
 */
router.get(
  '/news',
  wrap(async (_req, res) => {
    const properties = await prisma.property.findMany({
      where: { available: true, hiddenAt: null },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: {
        id: true,
        title: true,
        city: true,
        price: true,
        currency: true,
        landlordType: true,
        createdAt: true,
      },
    });

    res.json({
      items: properties.map((property) => ({
        id: `propiedad-${property.id}-${property.createdAt.getTime()}`,
        title: 'Nueva propiedad publicada',
        summary: `${property.title} · ${property.city} · ${property.price.toLocaleString('es-MX')} ${
          property.currency || 'CUP'
        }`,
        createdAt: property.createdAt.toISOString(),
        kind: 'PROPIEDAD',
        propertyId: property.id,
      })),
      serverTime: new Date().toISOString(),
    });
  }),
);

router.post(
  '/',
  requireAuth,
  requireNoPendingRecovery,
  wrap(async (req, res) => {
    const data = propertyInput.parse(req.body);
    const user = (req as AuthedRequest).user!;
    if (user.role !== 'ARRENDADOR') {
      res.status(403).json({ error: 'Solo un arrendador puede publicar propiedades' });
      return;
    }
    const owner = await prisma.user.findUnique({
      where: { id: user.id },
      select: { landlordType: true },
    });
    const property = await prisma.property.create({
      data: {
        title: data.title,
        description: data.description,
        type: data.type,
        rentalType: data.rentalType ?? 'MONTHS',
        landlordType: data.landlordType ?? owner?.landlordType ?? 'DIVISA',
        currency: data.currency ?? 'CUP',
        price: data.price,
        city: data.city,
        address: data.address,
        bedrooms: data.bedrooms,
        bathrooms: data.bathrooms ?? null,
        area: data.area ?? null,
        imageUrl: data.imageUrls?.[0] || data.imageUrl || null,
        imageUrls: serializeImageUrls(data.imageUrls),
        available: data.available ?? true,
        ownerId: user.id,
      },
    });

    res.status(201).json({ property: withImages(property) });
  }),
);

router.post(
  '/:id/favorites',
  requireAuth,
  wrap(async (req, res) => {
    const { id } = req.params;
    const userId = (req as AuthedRequest).user!.id;

    const property = await prisma.property.findUnique({ where: { id }, select: { id: true } });
    if (!property) {
      res.status(404).json({ error: 'Propiedad no encontrada' });
      return;
    }

    const existing = await prisma.favorite.findUnique({
      where: { userId_propertyId: { userId, propertyId: id } },
    });

    if (existing) {
      await prisma.favorite.delete({ where: { id: existing.id } });
      res.json({ favorite: false });
      return;
    }

    await prisma.favorite.create({ data: { userId, propertyId: id } });
    res.json({ favorite: true });
  }),
);

router.post(
  '/:id/view',
  requireAuth,
  wrap(async (req, res) => {
    const user = (req as AuthedRequest).user!;
    if (user.role !== 'INQUILINO') {
      res.status(403).json({ error: 'Solo un inquilino puede marcar propiedades como vistas' });
      return;
    }

    const property = await prisma.property.findUnique({
      where: { id: req.params.id },
      select: { id: true, ownerId: true },
    });
    if (!property) {
      res.status(404).json({ error: 'Propiedad no encontrada' });
      return;
    }
    if (property.ownerId === user.id) {
      res.json({ viewedAt: null });
      return;
    }

    const view = await prisma.propertyView.upsert({
      where: { userId_propertyId: { userId: user.id, propertyId: property.id } },
      update: { viewedAt: new Date() },
      create: { userId: user.id, propertyId: property.id },
    });

    res.json({ viewedAt: view.viewedAt.toISOString() });
  }),
);

router.get(
  '/:id',
  optionalAuth,
  wrap(async (req, res) => {
    const property = await prisma.property.findUnique({
      where: { id: req.params.id },
      include: {
        owner: { select: { id: true, name: true, phone: true } },
        applications: { select: { status: true, reservationConfirmed: true, updatedAt: true } },
        _count: { select: { applications: true, views: true } },
      },
    });

    if (!property) {
      res.status(404).json({ error: 'Propiedad no encontrada' });
      return;
    }

    let favorite = false;
    let applied = false;
    const user = (req as AuthedRequest).user;
    const isStaff = user?.role === 'ADMIN' || user?.role === 'GESTOR';

    // Una publicación eliminada por el administrador solo la ve su arrendador.
    if (property.hiddenAt && property.ownerId !== user?.id && !isStaff) {
      res.status(404).json({ error: 'Propiedad no encontrada' });
      return;
    }

    if (user) {
      favorite = Boolean(
        await prisma.favorite.findUnique({
          where: { userId_propertyId: { userId: user.id, propertyId: property.id } },
        }),
      );
      applied = Boolean(
        await prisma.application.findUnique({
          where: { propertyId_tenantId: { propertyId: property.id, tenantId: user.id } },
        }),
      );
    }

    const { _count, applications, ...rest } = property;
    res.json({
      ...withImages(rest),
      ...withModeration(rest),
      favorite,
      applied,
      applicationsCount: _count.applications,
      adminPolicy:
        user?.role === 'ADMIN'
          ? adminDeletePolicy({
              available: property.available,
              createdAt: property.createdAt,
              applications,
              viewsCount: _count.views,
              hidden: Boolean(property.hiddenAt),
            })
          : undefined,
    });
  }),
);

router.patch(
  '/:id',
  requireAuth,
  requireNoPendingRecovery,
  wrap(async (req, res) => {
    const user = (req as AuthedRequest).user!;
    const isAdmin = user.role === 'ADMIN';

    const property = await prisma.property.findUnique({
      where: { id: req.params.id },
      include: {
        applications: {
          select: { status: true, reservationConfirmed: true, updatedAt: true },
        },
        owner: { select: { whatsappAlerts: true, whatsappPhone: true, phone: true } },
      },
    });
    if (!property) {
      res.status(404).json({ error: 'Propiedad no encontrada' });
      return;
    }

    if (isAdmin) {
      const { reason, ...data } = adminEditSchema.parse(req.body);
      const { imageUrls, ...patchData } = data;
      const changes = describeAdminChanges(
        property as unknown as Record<string, unknown>,
        patchData as Record<string, unknown>,
        imageUrls,
      );
      if (changes.length === 0) {
        res.status(400).json({ error: 'No hay cambios para guardar en la publicación.' });
        return;
      }

      const updated = await prisma.property.update({
        where: { id: property.id },
        data: {
          ...patchData,
          ...(patchData.imageUrl !== undefined ? { imageUrl: patchData.imageUrl || null } : {}),
          ...(imageUrls !== undefined
            ? {
                imageUrls: serializeImageUrls(imageUrls),
                imageUrl: imageUrls[0] || patchData.imageUrl || null,
              }
            : {}),
          adminEditAt: new Date(),
          adminEditReason: reason,
          adminEditChanges: JSON.stringify(changes),
          adminEditByName: user.name,
        },
      });

      await prisma.auditLog.create({
        data: {
          actorId: user.id,
          actorName: user.name,
          action: 'EDITAR_PROPIEDAD',
          targetId: property.id,
          targetName: property.title,
          reason,
        },
      });

      notifyOwner(
        property.owner,
        `AlquileresQva: el administrador editó tu publicación «${property.title}».\nMotivo: ${reason}\nCambios:\n${changes
          .map((change) => `• ${change}`)
          .join('\n')}`,
      );

      res.json({
        property: {
          ...withImages(updated),
          ...withModeration(updated),
          adminPolicy: adminDeletePolicy({
            available: updated.available,
            createdAt: updated.createdAt,
            applications: property.applications,
            viewsCount: await prisma.propertyView.count({ where: { propertyId: updated.id } }),
            hidden: Boolean(updated.hiddenAt),
          }),
        },
        changes,
      });
      return;
    }

    const data = propertyInput.partial().parse(req.body);
    if (property.ownerId !== user.id) {
      res.status(403).json({ error: 'Solo el arrendador puede editar esta propiedad' });
      return;
    }

    const availableCount = await prisma.property.count({
      where: { ownerId: user.id, available: true },
    });
    const policy = getEditPolicy(property, property.applications, availableCount);
    if (!policy.canEdit) {
      res.status(423).json({ error: policy.editBlockReason || 'Esta propiedad no se puede editar todavía' });
      return;
    }

    const { imageUrls, ...patchData } = data;
    const updated = await prisma.property.update({
      where: { id: property.id },
      data: {
        ...patchData,
        ...(patchData.imageUrl !== undefined ? { imageUrl: patchData.imageUrl || null } : {}),
        ...(imageUrls !== undefined
          ? {
              imageUrls: serializeImageUrls(imageUrls),
              imageUrl: imageUrls[0] || patchData.imageUrl || null,
            }
          : {}),
      },
    });

    res.json({ property: { ...withImages(updated), ...withModeration(updated), ...policy } });
  }),
);

const deletePropertySchema = z.object({
  password: z.string().min(1, 'Escribe tu contraseña para confirmar la eliminación'),
});

const adminDeleteSchema = z.object({
  reason: z.string().trim().min(3, 'Escribe el motivo de la eliminación').max(500),
});

router.delete(
  '/:id',
  requireAuth,
  requireNoPendingRecovery,
  wrap(async (req, res) => {
    const user = (req as AuthedRequest).user!;

    if (user.role === 'ADMIN') {
      const { reason } = adminDeleteSchema.parse(req.body);
      const property = await prisma.property.findUnique({
        where: { id: req.params.id },
        include: {
          applications: { select: { status: true, reservationConfirmed: true, updatedAt: true } },
          owner: { select: { whatsappAlerts: true, whatsappPhone: true, phone: true } },
          _count: { select: { views: true } },
        },
      });
      if (!property) {
        res.status(404).json({ error: 'Propiedad no encontrada' });
        return;
      }

      const policy = adminDeletePolicy({
        available: property.available,
        createdAt: property.createdAt,
        applications: property.applications,
        viewsCount: property._count.views,
        hidden: Boolean(property.hiddenAt),
      });
      if (!policy.canDelete) {
        res.status(423).json({ error: policy.reason || 'Esta publicación no se puede eliminar.' });
        return;
      }

      const updated = await prisma.property.update({
        where: { id: property.id },
        data: {
          hiddenAt: new Date(),
          hiddenReason: reason,
          hiddenByName: user.name,
          available: false,
        },
      });

      await prisma.auditLog.create({
        data: {
          actorId: user.id,
          actorName: user.name,
          action: 'ELIMINAR_PUBLICACION',
          targetId: property.id,
          targetName: property.title,
          reason,
        },
      });

      notifyOwner(
        property.owner,
        `AlquileresQva: el administrador eliminó tu publicación «${property.title}» de la página principal.\nMotivo: ${reason}\nSolo tú la verás en «Mis Propiedades».`,
      );

      res.json({
        ok: true,
        hidden: true,
        message: 'Publicación eliminada de la página principal.',
        property: { ...withImages(updated), ...withModeration(updated) },
      });
      return;
    }

    const { password } = deletePropertySchema.parse(req.body);
    const userId = user.id;
    const [property, owner] = await Promise.all([
      prisma.property.findUnique({ where: { id: req.params.id } }),
      prisma.user.findUnique({ where: { id: userId }, select: { password: true } }),
    ]);

    if (!property) {
      res.status(404).json({ error: 'Propiedad no encontrada' });
      return;
    }
    if (property.ownerId !== userId) {
      res.status(403).json({ error: 'Solo el arrendador puede eliminar esta propiedad' });
      return;
    }
    if (!owner || !(await bcrypt.compare(password, owner.password))) {
      res.status(401).json({ error: 'Contraseña incorrecta' });
      return;
    }

    await prisma.property.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
  }),
);

export default router;
