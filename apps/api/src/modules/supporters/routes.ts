import { Hono } from 'hono';
import type { SupportersService } from './service';

/** GET /supporters: top supporters for the website (position and nick only). */
export function supportersRoutes(service: SupportersService) {
  return new Hono().get('/', (c) => {
    c.header('Cache-Control', 'public, max-age=60');
    return c.json({ supporters: service.ranking() });
  });
}
