import type { z } from 'zod';

/**
 * GET em uma rota PÚBLICA do AzuraCast. A URL base vem só da configuração
 * (nunca de input do usuário): sem SSRF. Sem redirecionamentos, com tempo
 * limite e tamanho máximo de resposta; o JSON é validado pelo schema.
 */
export async function fetchAzuraJson<S extends z.ZodType>(
  baseUrl: string,
  path: string,
  schema: S,
  timeoutMs = 5000,
): Promise<z.infer<S>> {
  const res = await fetch(`${baseUrl}${path}`, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { accept: 'application/json', 'user-agent': 'radio-tora-api' },
    redirect: 'error',
  });
  if (!res.ok) throw new Error(`azuracast_http_${res.status}`);
  const text = await res.text();
  if (text.length > 512 * 1024) throw new Error('azuracast_response_too_large');
  return schema.parse(JSON.parse(text));
}

/** Aceita só URLs http(s). Qualquer outra coisa (javascript:, data:...) vira null. */
export function safeHttpUrl(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const u = new URL(value);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}
