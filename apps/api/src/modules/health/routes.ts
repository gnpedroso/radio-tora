import { Hono } from 'hono';
import type { DB } from '../../db/client';
import type { NowPlayingService } from '../now-playing/service';

export function healthRoutes(db: DB, nowPlaying: NowPlayingService) {
  return new Hono().get('/', (c) => {
    let dbOk = true;
    try {
      db.query('SELECT 1').get();
    } catch {
      dbOk = false;
    }
    c.header('Cache-Control', 'no-store');
    return c.json({ ok: dbOk, db: dbOk, radioOnline: nowPlaying.current.online }, dbOk ? 200 : 503);
  });
}
