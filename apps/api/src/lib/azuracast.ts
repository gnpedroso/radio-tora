import type { z } from 'zod';

/**
 * GET on a PUBLIC AzuraCast route. The base URL comes only from configuration
 * (never from user input): no SSRF. No redirects, with a timeout and a maximum
 * response size; the JSON is validated against the schema.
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

/** Accepts only http(s) URLs. Anything else (javascript:, data:...) becomes null. */
export function safeHttpUrl(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const u = new URL(value);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}
