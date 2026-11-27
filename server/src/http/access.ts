import { createHash, timingSafeEqual } from 'node:crypto';
import type { Request, RequestHandler } from 'express';
import { AppError } from './errors';

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const LOOPBACK_ADDRESSES = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

export function isLoopbackRequest(req: Request): boolean {
  return LOOPBACK_HOSTS.has(req.hostname) && LOOPBACK_ADDRESSES.has(req.socket.remoteAddress ?? '');
}

export function productAdminAccess(token: string | undefined, allowLocalAdmin: boolean) {
  const digest = (value: string) => createHash('sha256').update(value).digest();
  const expected = token ? digest(`Bearer ${token}`) : null;

  function status(req: Request) {
    if (expected) {
      const supplied = req.get('Authorization');
      return { canManage: Boolean(supplied && timingSafeEqual(expected, digest(supplied))), requiresToken: true };
    }
    const origin = req.get('Origin');
    const sameOrigin = !origin || origin === `${req.protocol}://${req.get('Host')}`;
    return { canManage: allowLocalAdmin && isLoopbackRequest(req) && sameOrigin, requiresToken: false };
  }

  const requireWrite: RequestHandler = (req, _res, next) => {
    const { canManage, requiresToken } = status(req);
    if (canManage) {
      next();
    } else {
      next(new AppError(
        requiresToken ? 401 : 403,
        'PRODUCT_ADMIN_REQUIRED',
        requiresToken ? 'Code d’accès administrateur requis.' : 'La gestion des produits est désactivée sur cette adresse.',
      ));
    }
  };

  return { status, requireWrite };
}
