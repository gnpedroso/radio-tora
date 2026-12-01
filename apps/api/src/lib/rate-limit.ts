import type { Context, MiddlewareHandler } from 'hono';
import { HttpError } from './errors';

/**
 * In-memory limiter (sliding window). Enough for a single instance, which is
 * our case. With several instances, switch to Redis.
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

  /** Records an attempt. Returns how many seconds to wait, or 0 if allowed. */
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
