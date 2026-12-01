import { Hono } from 'hono';
import type { LettersRepository } from '../letters/repository';

const DAY = 24 * 60 * 60 * 1000;

export function rankingRoutes(letters: LettersRepository) {
  return new Hono().get('/', (c) => {
    c.header('Cache-Control', 'public, max-age=60');
    return c.json({ period: '30d', entries: letters.ranking(30 * DAY, 10) });
  });
}
