import {
  type ApplicationInput,
  type LetterInput,
  type NowPlaying,
  nowPlayingSchema,
  radioEventListSchema,
  scheduleTodaySchema,
  supporterRankListSchema,
  teamMemberSchema,
} from '@radio-tora/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { z } from 'zod';
import { config } from '../lib/config';
import { api } from './client';

export const keys = {
  nowPlaying: ['now-playing'] as const,
  scheduleToday: ['schedule', 'today'] as const,
  team: ['team'] as const,
  events: ['events'] as const,
  supporters: ['supporters'] as const,
};

/**
 * Now playing: real time over SSE. If SSE drops, regular polling
 * (every 15 s) covers until it comes back.
 */
export function useNowPlaying() {
  const qc = useQueryClient();
  const [streaming, setStreaming] = useState(false);

  useEffect(() => {
    if (typeof EventSource === 'undefined') return;
    const es = new EventSource(`${config.apiUrl}/now-playing/stream`);
    es.addEventListener('now-playing', (ev) => {
      try {
        const parsed = nowPlayingSchema.safeParse(JSON.parse((ev as MessageEvent<string>).data));
        if (parsed.success) qc.setQueryData(keys.nowPlaying, parsed.data);
      } catch {
        /* ignore malformed message */
      }
    });
    es.onopen = () => setStreaming(true);
    es.onerror = () => setStreaming(false);
    return () => es.close();
  }, [qc]);

  return useQuery<NowPlaying>({
    queryKey: keys.nowPlaying,
    queryFn: () => api('/now-playing', nowPlayingSchema),
    refetchInterval: streaming ? false : 15_000,
    staleTime: 5_000,
  });
}

/**
 * Current now-playing for components other than the one that opened the SSE stream
 * (App's Shell calls useNowPlaying once). Reads the shared cache: no second connection.
 */
export const useNowPlayingSnapshot = () =>
  useQuery<NowPlaying>({
    queryKey: keys.nowPlaying,
    queryFn: () => api('/now-playing', nowPlayingSchema),
    enabled: false,
  });

export const useScheduleToday = () =>
  useQuery({
    queryKey: keys.scheduleToday,
    queryFn: () => api('/schedule/today', scheduleTodaySchema),
    refetchInterval: 60_000,
  });

export const useTeam = () =>
  useQuery({
    queryKey: keys.team,
    queryFn: () => api('/team', z.object({ members: z.array(teamMemberSchema) })),
    staleTime: 5 * 60_000,
  });

/** Upcoming events (managed in the backoffice). */
export const useEvents = () =>
  useQuery({
    queryKey: keys.events,
    queryFn: async () => (await api('/events', radioEventListSchema)).events,
    staleTime: 5 * 60_000,
  });

export function useSendLetter() {
  return useMutation({
    mutationFn: (input: LetterInput) =>
      api('/letters', z.object({ ok: z.literal(true), id: z.number() }), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      }),
  });
}

/** Top supporters: position and nick only. */
export const useSupporters = () =>
  useQuery({
    queryKey: keys.supporters,
    queryFn: async () => (await api('/supporters', supporterRankListSchema)).supporters,
    staleTime: 5 * 60_000,
  });

/** "Venha trabalhar conosco" form. */
export function useApply() {
  return useMutation({
    mutationFn: (input: ApplicationInput) =>
      api('/applications', z.object({ ok: z.literal(true) }), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      }),
  });
}
