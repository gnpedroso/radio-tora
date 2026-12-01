import type { z } from 'zod';
import { config } from '../lib/config';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Chamada à API com tempo limite e validação da resposta.
 * Se a API devolver algo fora do contrato, tratamos como erro (nunca confiamos às cegas).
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
      credentials: 'omit',
      headers: { accept: 'application/json', ...init.headers },
    });
  } catch {
    throw new ApiError(0, 'Sem conexão com a rádio. Tenta de novo já já.');
  }
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const msg =
      body && typeof body === 'object' && 'error' in body && typeof body.error === 'string'
        ? body.error
        : 'Algo deu errado. Tenta de novo.';
    throw new ApiError(res.status, msg);
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new ApiError(500, 'Resposta inesperada da rádio.');
  return parsed.data;
}
