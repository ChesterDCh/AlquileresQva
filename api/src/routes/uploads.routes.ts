import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthedRequest } from '../lib/auth';
import { requireNoPendingRecovery } from '../lib/recovery';
import { wrap } from '../lib/http';

const router = Router();

export const uploadDir = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });

const mimeExtensions: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const uploadSchema = z.object({
  dataUrl: z.string().min(100, 'Selecciona una foto válida'),
  fileName: z.string().trim().max(120).optional(),
});

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

/** Guarda una imagen enviada como data URL y devuelve su URL pública. */
function imageUploadHandler(prefix: string) {
  return wrap(async (req, res) => {
    const { dataUrl } = uploadSchema.parse(req.body);
    const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl);

    if (!match) {
      res.status(400).json({ error: 'La foto debe ser una imagen JPG, PNG o WebP' });
      return;
    }

    const mime = match[1].replace('image/jpg', 'image/jpeg');
    const extension = mimeExtensions[mime];
    const buffer = Buffer.from(match[2].replace(/\s/g, ''), 'base64');

    if (!extension || buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
      res.status(400).json({ error: 'La imagen debe pesar menos de 8 MB' });
      return;
    }

    const name = `${prefix}-${randomUUID()}.${extension}`;
    fs.writeFileSync(path.join(uploadDir, name), buffer);

    const publicBase = (
      process.env.PUBLIC_API_URL || `${req.protocol}://${req.get('host')}`
    ).replace(/\/$/, '');
    res.status(201).json({ url: `${publicBase}/uploads/${name}` });
  });
}

// Foto del carnet/pasaporte y foto de perfil del usuario.
router.post('/identity', imageUploadHandler('identity'));
router.post('/avatar', imageUploadHandler('avatar'));

const propertyImageSchema = z.object({
  images: z.array(z.string().min(100)).min(1).max(5, 'Máximo 5 imágenes'),
});

/** Sube hasta 5 fotos de una propiedad y devuelve sus URLs públicas. */
router.post(
  '/property',
  requireAuth,
  requireNoPendingRecovery,
  wrap(async (req, res) => {
    const user = (req as AuthedRequest).user!;
    if (user.role !== 'ARRENDADOR') {
      res.status(403).json({ error: 'Solo un arrendador puede subir imágenes de propiedades' });
      return;
    }

    const { images } = propertyImageSchema.parse(req.body);
    const publicBase = (
      process.env.PUBLIC_API_URL || `${req.protocol}://${req.get('host')}`
    ).replace(/\/$/, '');
    const urls: string[] = [];
    const maxBytes = 5 * 1024 * 1024;

    for (const dataUrl of images) {
      const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl);
      if (!match) {
        res.status(400).json({ error: 'Las imágenes deben ser JPG, PNG o WebP' });
        return;
      }

      const mime = match[1].replace('image/jpg', 'image/jpeg');
      const extension = mimeExtensions[mime];
      const buffer = Buffer.from(match[2].replace(/\s/g, ''), 'base64');

      if (!extension || buffer.length === 0 || buffer.length > maxBytes) {
        res.status(400).json({ error: 'Cada imagen debe pesar menos de 5 MB' });
        return;
      }

      const name = `property-${randomUUID()}.${extension}`;
      fs.writeFileSync(path.join(uploadDir, name), buffer);
      urls.push(`${publicBase}/uploads/${name}`);
    }

    res.status(201).json({ urls });
  }),
);

export default router;
