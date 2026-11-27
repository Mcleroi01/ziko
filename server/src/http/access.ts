import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { Request, RequestHandler, Response } from 'express';
import { AppError } from './errors';

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const LOOPBACK_ADDRESSES = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

export const SESSION_COOKIE = 'boutique_admin';
const SESSION_DURATION_MS = 8 * 60 * 60 * 1000;

export function isLoopbackRequest(req: Request): boolean {
  return LOOPBACK_HOSTS.has(req.hostname) && LOOPBACK_ADDRESSES.has(req.socket.remoteAddress ?? '');
}

function sameOrigin(req: Request): boolean {
  const origin = req.get('Origin');
  return !origin || origin === `${req.protocol}://${req.get('Host')}`;
}

function readCookie(req: Request, name: string): string | undefined {
  for (const part of (req.get('Cookie') ?? '').split(';')) {
    const [key, ...value] = part.trim().split('=');
    if (key === name) return decodeURIComponent(value.join('='));
  }
  return undefined;
}

function safeEqual(a: string, b: string): boolean {
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(a), digest(b));
}

/**
 * Accès à la gestion du catalogue.
 *
 * - Avec ADMIN_TOKEN (en ligne) : il faut se connecter sur /connexion. Le serveur vérifie le
 *   code puis pose un cookie de session signé (HttpOnly, SameSite=Strict, 8 h). Le code lui-même
 *   n'est jamais stocké dans le navigateur. L'en-tête `Authorization: Bearer <code>` reste
 *   accepté pour les scripts et les tests.
 * - Sans ADMIN_TOKEN : gestion possible uniquement depuis le PC qui héberge l'API (développement).
 */
export function productAdminAccess(token: string | undefined, allowLocalAdmin: boolean) {
  const requiresToken = Boolean(token);

  const sign = (expiresAt: number) =>
    createHmac('sha256', token ?? '').update(`admin:${expiresAt}`).digest('base64url');

  function hasValidSession(req: Request): boolean {
    if (!token) return false;
    const [expiry, signature] = (readCookie(req, SESSION_COOKIE) ?? '').split('.');
    const expiresAt = Number(expiry);
    if (!signature || !Number.isFinite(expiresAt) || expiresAt < Date.now()) return false;
    return safeEqual(signature, sign(expiresAt));
  }

  function status(req: Request) {
    if (token) {
      const supplied = req.get('Authorization');
      const bearer = Boolean(supplied && safeEqual(supplied, `Bearer ${token}`));
      // Le cookie est envoyé automatiquement par le navigateur : on exige la même origine
      // (en plus de SameSite=Strict) pour qu'un autre site ne puisse pas agir à notre place.
      const session = hasValidSession(req) && sameOrigin(req);
      return { canManage: bearer || session, requiresToken };
    }
    return { canManage: allowLocalAdmin && isLoopbackRequest(req) && sameOrigin(req), requiresToken };
  }

  function checkCode(candidate: string): boolean {
    return Boolean(token && candidate && safeEqual(candidate, token));
  }

  function startSession(req: Request, res: Response): void {
    const expiresAt = Date.now() + SESSION_DURATION_MS;
    res.cookie(SESSION_COOKIE, `${expiresAt}.${sign(expiresAt)}`, {
      httpOnly: true,
      sameSite: 'strict',
      // Derrière le proxy HTTPS de Render, la connexion arrive en HTTP : on lit l'en-tête du proxy.
      secure: req.secure || req.get('X-Forwarded-Proto') === 'https',
      maxAge: SESSION_DURATION_MS,
      path: '/',
    });
  }

  function endSession(res: Response): void {
    res.clearCookie(SESSION_COOKIE, { path: '/' });
  }

  const requireWrite: RequestHandler = (req, _res, next) => {
    if (status(req).canManage) {
      next();
    } else {
      next(new AppError(
        requiresToken ? 401 : 403,
        'PRODUCT_ADMIN_REQUIRED',
        requiresToken ? 'Connexion administrateur requise.' : 'La gestion des produits est désactivée sur cette adresse.',
      ));
    }
  };

  return { status, requiresToken, checkCode, startSession, endSession, requireWrite };
}
