import type { Context, MiddlewareHandler } from 'hono';
import { HttpError } from './errors';

/**
 * Limitador em memória (janela deslizante). Suficiente para uma instância só,
 * que é o nosso caso. Se um dia houver várias instâncias, trocar por Redis.
 */
export class RateLimiter {
  private hits = new Map<string, number[]>();
  private timer: ReturnType<typeof setInterval>;

  constructor(
    private readonly windowMs: number,
    private readonly max: number,
  ) {
    this.timer = setInterval(() => this.sweep(), Math.max(windowMs, 30_000));
    this.timer.unref?.();
  }

  /** Registra uma tentativa. Devolve quantos segundos esperar, ou 0 se liberado. */
  hit(key: string, now = Date.now()): number {
    const since = now - this.windowMs;
    const list = (this.hits.get(key) ?? []).filter((t) => t > since);
    if (list.length >= this.max) {
      this.hits.set(key, list);
      const oldest = list[0] ?? now;
      return Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000));
    }
    list.push(now);
    this.hits.set(key, list);
    return 0;
  }

  private sweep(now = Date.now()) {
    const since = now - this.windowMs;
    for (const [key, list] of this.hits) {
      const fresh = list.filter((t) => t > since);
      if (fresh.length) this.hits.set(key, fresh);
      else this.hits.delete(key);
    }
  }

  stop() {
    clearInterval(this.timer);
  }
}

export function rateLimit(
  limiter: RateLimiter,
  keyOf: (c: Context) => string,
  message = 'Calma, lenhador! Muitas tentativas. Tente de novo daqui a pouco.',
): MiddlewareHandler {
  return async (c, next) => {
    const wait = limiter.hit(keyOf(c));
    if (wait > 0) {
      c.header('Retry-After', String(wait));
      throw new HttpError(429, message);
    }
    await next();
  };
}
