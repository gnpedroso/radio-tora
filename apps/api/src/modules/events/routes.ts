import { Hono } from 'hono';
import { zonedParts } from '../../lib/time';
import type { EventsRepository } from './repository';

/** GET /events: upcoming events (today onwards, Brasília time) for the website. */
export function eventsRoutes(repo: EventsRepository, timeZone: string) {
  return new Hono().get('/', (c) => {
    // Short cache: changes made in the backoffice show up within a minute.
    c.header('Cache-Control', 'public, max-age=60');
    return c.json({ events: repo.upcoming(zonedParts(timeZone).day) });
  });
}
