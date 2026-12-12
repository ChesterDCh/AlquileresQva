import { Router } from 'express';
import { z } from 'zod';
import { wrap } from '../lib/http';
import { notify } from '../lib/notifier';

const router = Router();

const reportSchema = z.object({
  name: z.string().trim().min(2, 'Escribe tu nombre').max(80),
  contact: z.string().trim().min(5, 'Deja un teléfono o correo para responderte').max(120),
  type: z.enum(['FALLO', 'VIOLACION', 'OTRO']),
  description: z.string().trim().min(15, 'Describe el reporte con al menos 15 caracteres').max(2000),
});

const typeLabels: Record<z.infer<typeof reportSchema>['type'], string> = {
  FALLO: 'Informar un fallo',
  VIOLACION: 'Violación de derechos',
  OTRO: 'Otro',
};

/** Reportes de la página de soporte. Llegan siempre al WhatsApp del administrador. */
router.post(
  '/report',
  wrap(async (req, res) => {
    const data = reportSchema.parse(req.body);

    notify(
      `🛠️ *Soporte técnico · ${typeLabels[data.type]}*\n` +
        `Nombre: ${data.name}\n` +
        `Contacto: ${data.contact}\n` +
        `Tipo: ${typeLabels[data.type]}\n\n` +
        `Descripción:\n${data.description}\n\n` +
        `Recibido: ${new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date())}`,
    );

    res.json({ ok: true, message: 'Reporte enviado. Gracias por avisarnos.' });
  }),
);

export default router;
