import { describe, expect, test } from 'bun:test';
import { liveSchedule, type ScheduleSlot } from '@radio-tora/shared';

const slot = (id: string, live: boolean, isNow: boolean, presenter = 'AutoDJ'): ScheduleSlot => ({
  id,
  start: '18:00',
  end: '20:00',
  show: live ? 'Programa do DJ' : 'Tora Non-Stop',
  presenter,
  live,
  isNow,
});
const autodj = { live: false, presenter: { nick: 'AutoDJ', show: 'Tora Non-Stop' } };
const liveAs = (nick: string) => ({ live: true, presenter: { nick, show: 'Ao vivo' } });

describe('live schedule (Programação de hoje)', () => {
  test('nobody live: the AutoDJ slot is on air', () => {
    const r = liveSchedule([slot('a', false, true), slot('b', true, false, 'JoeG')], autodj);
    expect(r.slots.map((s) => s.state)).toEqual(['on-air', 'normal']);
    expect(r.unscheduledLive).toBeNull();
  });

  test('DJ slot time has come but the DJ is not live yet: waiting', () => {
    const r = liveSchedule([slot('b', true, true, 'JoeG')], autodj);
    expect(r.slots[0]?.state).toBe('waiting');
  });

  test('DJ goes live in their slot: on air', () => {
    const r = liveSchedule(
      [slot('a', false, false), slot('b', true, true, 'JoeG')],
      liveAs('joeg'),
    );
    expect(r.slots.map((s) => s.state)).toEqual(['normal', 'on-air']);
    expect(r.slots[1]?.presenter).toBe('JoeG');
    expect(r.unscheduledLive).toBeNull();
  });

  test('someone covers another DJ slot: the slot shows who is really live', () => {
    const r = liveSchedule([slot('b', true, true, 'JoeG')], liveAs('sunnykanoi'));
    expect(r.slots[0]?.state).toBe('on-air');
    expect(r.slots[0]?.presenter).toBe('sunnykanoi');
  });

  test('live outside any DJ slot: highlighted on top, AutoDJ slot not on air', () => {
    const r = liveSchedule([slot('a', false, true)], liveAs('Apogeu99'));
    expect(r.slots[0]?.state).toBe('normal');
    expect(r.unscheduledLive).toEqual({ nick: 'Apogeu99', show: 'Ao vivo' });
  });

  test('works before now-playing has loaded', () => {
    const r = liveSchedule([slot('a', false, true)], undefined);
    expect(r.slots[0]?.state).toBe('on-air');
  });
});
