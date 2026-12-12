import 'dotenv/config';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'node:path';
import { ZodError } from 'zod';
import authRoutes from './routes/auth.routes';
import oauthRoutes from './routes/oauth.routes';
import propertyRoutes from './routes/properties.routes';
import applicationRoutes from './routes/applications.routes';
import uploadRoutes, { uploadDir } from './routes/uploads.routes';
import feedRoutes from './routes/feeds.routes';
import supportRoutes from './routes/support.routes';
import recoveryRoutes from './routes/recovery.routes';
import adminRoutes from './routes/admin.routes';
import workOrderRoutes from './routes/workOrders.routes';
import siteRoutes from './routes/site.routes';
import cameraRoutes from './routes/camera.routes';
import { RecoveryError } from './lib/recovery';

export const app = express();

app.set('trust proxy', 1);

const allowedOrigins = (process.env.ALLOWED_ORIGIN || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
app.use(
  cors({
    origin: allowedOrigins.length ? allowedOrigins : true,
    credentials: false,
  }),
);
app.use(express.json({ limit: '45mb' }));
app.use(express.urlencoded({ extended: true }));
app.use('/api', (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
app.use('/uploads', express.static(uploadDir));
app.use(
  '/revolico',
  express.static(path.resolve(process.cwd(), '..', 'web', 'public', 'revolico')),
);

app.get(['/health', '/api/health'], (_req, res) => {
  res.json({ ok: true, service: 'rentafacil-api', time: new Date().toISOString() });
});

app.use('/api/auth', authRoutes);
app.use('/api/auth/oauth', oauthRoutes);
app.use('/api/uploads', uploadRoutes);
app.use('/api/feeds', feedRoutes);
app.use('/api/properties', propertyRoutes);
app.use('/api/applications', applicationRoutes);
app.use('/api/support', supportRoutes);
app.use('/api/recovery', recoveryRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/work-orders', workOrderRoutes);
app.use('/api/site', siteRoutes);
app.use('/api/camera', cameraRoutes);

// La APK y la web local se sirven desde la misma API (un solo puerto).
const webDist = path.resolve(process.cwd(), '..', 'web', 'dist');
app.get(['/AlquileresQva', '/AlquileresQva/'], (_req, res) => {
  res.redirect('/');
});
app.use(express.static(webDist));
app.get('*', (req, res, next) => {
  if (
    req.path.startsWith('/api') ||
    req.path.startsWith('/uploads') ||
    req.path.startsWith('/revolico')
  ) {
    next();
    return;
  }
  res.sendFile(path.join(webDist, 'index.html'), (error) => {
    if (error) next();
  });
});

app.use((_req, res) => {
  res.status(404).json({ error: 'Ruta no encontrada' });
});

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof ZodError) {
    res.status(400).json({
      error: 'Revisa los datos enviados',
      details: err.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      })),
    });
    return;
  }

  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({ error: 'JSON inválido' });
    return;
  }

  if (err instanceof RecoveryError) {
    res.status(err.status).json({ error: err.message });
    return;
  }

  console.error('[API ERROR]', err);
  res.status(500).json({ error: 'Error interno del servidor' });
});
