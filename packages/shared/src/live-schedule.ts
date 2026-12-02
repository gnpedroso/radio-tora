import type { NowPlaying, ScheduleSlot } from './schemas';

/**
 * Today's schedule as the website shows it, following who is actually on air right now.
 * The schedule comes from AzuraCast (times); "live" comes from now-playing (real time, SSE).
 *
 * - on-air:  this slot is what listeners hear now.
 * - waiting: a DJ slot whose time has come, but the DJ has not gone live yet.
 * - normal:  any other slot.
 */
export type SlotState = 'on-air' | 'waiting' | 'normal';
export type LiveSlot = ScheduleSlot & { state: SlotState };

export type LiveSchedule = {
  slots: LiveSlot[];
  /** Someone is live outside their slot (or covering another): show them on top. */
  unscheduledLive: { nick: string; show: string } | null;
};

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function liveSchedule(
  slots: ScheduleSlot[],
  nowPlaying: Pick<NowPlaying, 'live' | 'presenter'> | undefined,
): LiveSchedule {
  const live = !!nowPlaying?.live;
  const djNow = slots.find((s) => s.isNow && s.live);

  if (live && nowPlaying) {
    const nick = nowPlaying.presenter.nick;
    // The DJ slot running now is on air; if someone else is covering it, show who is live.
    if (djNow) {
      return {
        slots: slots.map((s) =>
          s === djNow
            ? { ...s, presenter: same(s.presenter, nick) ? s.presenter : nick, state: 'on-air' }
            : { ...s, state: 'normal' },
        ),
        unscheduledLive: null,
      };
    }
    // Live outside any DJ slot: the AutoDJ slot is not what plays now.
    return {
      slots: slots.map((s) => ({ ...s, state: 'normal' })),
      unscheduledLive: { nick, show: nowPlaying.presenter.show },
    };
  }

  // Nobody live: the AutoDJ plays. A DJ slot whose time has come is "waiting".
  return {
    slots: slots.map((s) => ({
      ...s,
      state: !s.isNow ? 'normal' : s.live ? 'waiting' : 'on-air',
    })),
    unscheduledLive: null,
  };
}
