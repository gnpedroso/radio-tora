import type { StaffRole } from '@radio-tora/shared';
import type { Context, MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';
import { HttpError } from '../../lib/errors';
import type { StaffRecord } from './repository';
import type { AuthService } from './service';

export type StaffEnv = { Variables: { staff: StaffRecord } };

/** Cookie names. `__Host-` / `__Secure-` prefixes need HTTPS, so they are used in production. */
export function cookieNames(secure: boolean) {
  return {
    session: secure ? '__Host-rt_session' : 'rt_session',
    oauth: secure ? '__Secure-rt_oauth' : 'rt_oauth',
  };
}

/**
 * CSRF protection for cookie-authenticated routes: any request that changes something must come
 * from one of our own origins (the session cookie is also SameSite=Strict).
 */
export function requireOwnOrigin(allowed: string[]): MiddlewareHandler {
  return async (c, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) {
      const origin = c.req.header('origin');
      if (!origin || !allowed.includes(origin)) throw new HttpError(403, 'Origem não permitida');
    }
    await next();
  };
}

/** Requires a logged-in, active staff member (optionally with one of the given roles). */
export function requireStaff(
  auth: AuthService,
  sessionCookie: string,
  roles?: StaffRole[],
): MiddlewareHandler<StaffEnv> {
  return async (c, next) => {
    const staff = auth.staffForToken(getCookie(c, sessionCookie));
    if (!staff) throw new HttpError(401, 'Faça login para continuar.');
    if (roles && (!staff.role || !roles.includes(staff.role))) {
      throw new HttpError(403, 'Seu acesso não permite isso.');
    }
    c.set('staff', staff);
    await next();
  };
}

/** Backoffice responses are personal: never cached. */
export const noStore: MiddlewareHandler = async (c: Context, next) => {
  await next();
  c.header('Cache-Control', 'no-store');
};
