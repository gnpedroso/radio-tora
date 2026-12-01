import { type Context, Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import { HttpError } from '../../lib/errors';
import type { NowPlayingService } from './service';

const MAX_STREAMS_TOTAL = 500;
// Generoso de propósito: no Brasil muitas casas dividem o mesmo IP (CGNAT).
// Quem passar do limite cai na consulta a cada 15s, sem perder nada.
const MAX_STREAMS_PER_IP = 20;
const HEARTBEAT_MS = 25_000;
const MAX_STREAM_LIFETIME_MS = 30 * 60_000; // o navegador reconecta sozinho

export function nowPlayingRoutes(service: NowPlayingService, ipOf: (c: Context) => string) {
  const perIp = new Map<string, number>();

  return new Hono()
    .get('/', (c) => {
      c.header('Cache-Control', 'public, max-age=5');
      return c.json(service.current);
    })
    .get('/stream', (c) => {
      const ip = ipOf(c);
      const open = perIp.get(ip) ?? 0;
      if (service.subscriberCount >= MAX_STREAMS_TOTAL || open >= MAX_STREAMS_PER_IP) {
        throw new HttpError(429, 'Conexões demais. Atualize a página daqui a pouco.');
      }
      perIp.set(ip, open + 1);
      c.header('Cache-Control', 'no-cache, no-transform');
      c.header('X-Accel-Buffering', 'no');

      return streamSSE(c, async (stream) => {
        let id = 0;
        const send = (data: unknown) =>
          stream.writeSSE({ event: 'now-playing', data: JSON.stringify(data), id: String(++id) });

        const unsubscribe = service.subscribe((np) => {
          void send(np);
        });
        let released = false;
        const release = () => {
          if (released) return;
          released = true;
          unsubscribe();
          const n = (perIp.get(ip) ?? 1) - 1;
          if (n <= 0) perIp.delete(ip);
          else perIp.set(ip, n);
        };
        stream.onAbort(release);

        try {
          await send(service.current);
          const started = Date.now();
          while (!stream.aborted && Date.now() - started < MAX_STREAM_LIFETIME_MS) {
            await stream.sleep(HEARTBEAT_MS);
            await stream.writeSSE({ event: 'ping', data: '' });
          }
        } finally {
          release();
        }
      });
    });
}
