import {
  type LetterInput,
  type NowPlaying,
  nowPlayingSchema,
  rankingEntrySchema,
  scheduleTodaySchema,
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
  ranking: ['ranking'] as const,
};

/**
 * "Tocando agora": tempo real via SSE. Se o SSE cair, a consulta normal
 * (a cada 15s) segura as pontas até ele voltar.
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
        /* ignora mensagem malformada */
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

export const useRanking = () =>
  useQuery({
    queryKey: keys.ranking,
    queryFn: () =>
      api('/ranking', z.object({ period: z.string(), entries: z.array(rankingEntrySchema) })),
    refetchInterval: 60_000,
  });

export function useSendLetter() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: LetterInput) =>
      api('/letters', z.object({ ok: z.literal(true), id: z.number() }), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.ranking }),
  });
}
