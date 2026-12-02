import { Hono } from 'hono';
import type { TeamRepository } from './repository';

export function teamRoutes(repo: TeamRepository) {
  return new Hono().get('/', (c) => {
    // Short cache: team changes show up within a minute.
    c.header('Cache-Control', 'public, max-age=60');
    return c.json({ members: repo.all() });
  });
}
