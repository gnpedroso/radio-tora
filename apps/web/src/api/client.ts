import type { z } from 'zod';
import { config } from '../lib/config';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** Seconds to wait before retrying, when the API says so (429). */
    readonly retryAfter?: number,
  ) {
    super(message);
  }
}

/**
 * API call with a timeout and response validation.
 * Anything outside the contract is treated as an error (never trusted blindly).
 */
export async function api<S extends z.ZodType>(
  path: string,
  schema: S,
  init: RequestInit = {},
): Promise<z.infer<S>> {
  let res: Response;
  try {
    res = await fetch(`${config.apiUrl}${path}`, {
      ...init,
      signal: init.signal ?? AbortSignal.timeout(10_000),
      // Public calls never send cookies; only backoffice calls opt in (see api/backoffice.ts).
      credentials: init.credentials ?? 'omit',
      headers: { accept: 'application/json', ...init.headers },
    });
  } catch {
    throw new ApiError(0, 'A serra travou: sem conexão com a rádio. Tenta de novo já já.');
  }
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const msg =
      body && typeof body === 'object' && 'error' in body && typeof body.error === 'string'
        ? body.error
        : 'Algo deu errado. Tenta de novo.';
    // Read from the JSON body: a cross-origin page cannot read Retry-After without CORS exposure.
    const retry =
      body &&
      typeof body === 'object' &&
      'retryAfter' in body &&
      typeof body.retryAfter === 'number'
        ? body.retryAfter
        : undefined;
    throw new ApiError(res.status, msg, retry && retry > 0 ? retry : undefined);
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new ApiError(500, 'A serra travou: a rádio respondeu algo estranho.');
  return parsed.data;
}
