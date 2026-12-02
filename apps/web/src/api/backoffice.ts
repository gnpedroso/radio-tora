import {
  type LetterStatus,
  letterListSchema,
  meSchema,
  type StaffUpdate,
  staffListSchema,
  staffMemberSchema,
} from '@radio-tora/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { config } from '../lib/config';
import { ApiError, api } from './client';

/**
 * Backoffice data hooks (loaded only with the /backoffice screen).
 * These calls send the session cookie; public hooks (api/hooks.ts) never do.
 */
const staffApi = <S extends z.ZodType>(path: string, schema: S, init: RequestInit = {}) =>
  api(path, schema, { ...init, credentials: 'include' });

const jsonInit = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

const ok = z.object({ ok: z.literal(true) });

export const boKeys = {
  me: ['bo', 'me'] as const,
  letters: (status: LetterStatus) => ['bo', 'letters', status] as const,
  staff: ['bo', 'staff'] as const,
};

export const loginUrl = `${config.apiUrl}/auth/discord/login`;
export const devLoginUrl = (as: 'admin' | 'locutor' | 'pending') =>
  `${config.apiUrl}/auth/dev/login?as=${as}`;

/** Logged-in team member, or null when there is no valid session. */
export function useMe() {
  return useQuery({
    queryKey: boKeys.me,
    queryFn: async () => {
      try {
        return (await staffApi('/auth/me', meSchema)).user;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return null;
        throw err;
      }
    },
    staleTime: 60_000,
  });
}

/** Any 401 means the session ended: go back to the login screen. */
function useOn401() {
  const qc = useQueryClient();
  return (err: unknown) => {
    if (err instanceof ApiError && err.status === 401) qc.setQueryData(boKeys.me, null);
  };
}

export function useLogout(everywhere = false) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      staffApi(everywhere ? '/auth/logout-all' : '/auth/logout', ok, { method: 'POST' }),
    onSettled: () => {
      qc.removeQueries({ queryKey: ['bo'] });
      qc.setQueryData(boKeys.me, null);
    },
  });
}

export function useLetters(status: LetterStatus) {
  const on401 = useOn401();
  return useQuery({
    queryKey: boKeys.letters(status),
    queryFn: async () => {
      try {
        return await staffApi(`/backoffice/letters?status=${status}&limit=100`, letterListSchema);
      } catch (err) {
        on401(err);
        throw err;
      }
    },
    refetchInterval: 15_000,
  });
}

export function useSetLetterStatus() {
  const qc = useQueryClient();
  const on401 = useOn401();
  return useMutation({
    mutationFn: ({ id, status }: { id: number; status: LetterStatus }) =>
      staffApi(`/backoffice/letters/${id}`, ok, jsonInit('PATCH', { status })),
    onError: on401,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['bo', 'letters'] }),
  });
}

export function useStaff() {
  const on401 = useOn401();
  return useQuery({
    queryKey: boKeys.staff,
    queryFn: async () => {
      try {
        return (await staffApi('/backoffice/staff', staffListSchema)).staff;
      } catch (err) {
        on401(err);
        throw err;
      }
    },
    refetchInterval: 30_000,
  });
}

export function useUpdateStaff() {
  const qc = useQueryClient();
  const on401 = useOn401();
  return useMutation({
    mutationFn: ({ id, change }: { id: number; change: StaffUpdate }) =>
      staffApi(
        `/backoffice/staff/${id}`,
        z.object({ member: staffMemberSchema }),
        jsonInit('PATCH', change),
      ),
    onError: on401,
    onSuccess: () => qc.invalidateQueries({ queryKey: boKeys.staff }),
  });
}
