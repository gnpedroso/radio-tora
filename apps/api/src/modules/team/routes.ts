import { Hono } from 'hono';
import type { TeamRepository } from './repository';

export function teamRoutes(repo: TeamRepository) {
  return new Hono().get('/', (c) => {
    c.header('Cache-Control', 'public, max-age=300');
    return c.json({ members: repo.all() });
  });
}
