import { Router } from 'express';
import { prisma } from '../lib/prisma';
import { wrap } from '../lib/http';

const router = Router();

/**
 * Estado público del contrato de arrendador autorizado.
 * La página principal lo usa para mostrar la imagen compartida y el modo
 * blanco y negro mientras el arrendador tenga el contrato activo y todavía no
 * tenga publicaciones visibles. Si el contrato se desactiva o la cuenta deja de
 * existir, la imagen desaparece.
 */
router.get(
  '/landlord-contract',
  wrap(async (_req, res) => {
    const contract = await prisma.contract.findFirst({
      where: {
        partyType: 'ARRENDADOR',
        status: 'ACTIVO',
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!contract) {
      res.json({ active: false, landlordName: null, landlordHasProperties: false, siteHasProperties: false });
      return;
    }

    const landlord = await prisma.user.findUnique({
      where: { id: contract.ownerId },
      select: { id: true, name: true, role: true, landlordType: true },
    });

    if (!landlord || landlord.role !== 'ARRENDADOR') {
      res.json({ active: false, landlordName: null, landlordHasProperties: false, siteHasProperties: false });
      return;
    }

    const [siteProperties, landlordProperties] = await Promise.all([
      prisma.property.count({ where: { available: true, hiddenAt: null } }),
      prisma.property.count({ where: { ownerId: landlord.id, available: true, hiddenAt: null } }),
    ]);

    res.json({
      active: true,
      landlordName: landlord.name,
      landlordType: landlord.landlordType || 'DIVISA',
      landlordHasProperties: landlordProperties > 0,
      siteHasProperties: siteProperties > 0,
      contractCode: contract.code,
    });
  }),
);

export default router;
