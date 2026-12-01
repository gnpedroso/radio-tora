import type { ScheduleToday } from '@radio-tora/shared';
import { Hono } from 'hono';
import type { ScheduleService } from './service';

export function scheduleRoutes(service: ScheduleService, timeZone: string) {
  return new Hono().get('/today', async (c) => {
    await service.refresh();
    c.header('Cache-Control', 'public, max-age=60');
    const body: ScheduleToday = { timeZone, slots: service.today() };
    return c.json(body);
  });
}
