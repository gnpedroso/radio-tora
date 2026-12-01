import { z } from 'zod';
import { fetchAzuraJson } from '../../lib/azuracast';

/**
 * AzuraCast's public schedule: GET /api/station/{station}/schedule.
 * Each item is a scheduled playlist (AutoDJ) or a DJ slot (streamer).
 */
export const azuraScheduleItemSchema = z.object({
  id: z.union([z.number(), z.string()]),
  type: z.string().optional(),
  name: z.string().optional(),
  title: z.string().optional(),
  description: z.string().optional(),
  start_timestamp: z.number(),
  end_timestamp: z.number(),
  is_now: z.boolean().optional(),
});
export type AzuraScheduleItem = z.infer<typeof azuraScheduleItemSchema>;

const responseSchema = z.array(azuraScheduleItemSchema).max(500);

export function fetchAzuraSchedule(baseUrl: string, station: string): Promise<AzuraScheduleItem[]> {
  return fetchAzuraJson(
    baseUrl,
    `/api/station/${encodeURIComponent(station)}/schedule`,
    responseSchema,
  );
}
