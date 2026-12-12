import type { RequestHandler } from 'express';

type Handler = (req: Parameters<RequestHandler>[0], res: Parameters<RequestHandler>[1]) => unknown | Promise<unknown>;

/** Envuelve handlers async y reenvía los errores al middleware de error de Express. */
export const wrap =
  (handler: Handler): RequestHandler =>
  (req, res, next) => {
    Promise.resolve(handler(req, res)).catch(next);
  };
