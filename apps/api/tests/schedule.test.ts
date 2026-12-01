import { describe, expect, test } from 'bun:test';
import type { AzuraScheduleItem } from '../src/modules/schedule/azuracast-schedule';
import { ScheduleService } from '../src/modules/schedule/service';
import { setup } from './helpers';

const TZ = 'America/Sao_Paulo';
// 1º de dezembro de 2026, 15:00 em Brasília (= 18:00 UTC)
const NOW = new Date('2026-12-01T18:00:00Z');
const at = (iso: string) => Math.floor(new Date(iso).getTime() / 1000);

const items: AzuraScheduleItem[] = [
  {
    id: 1,
    type: 'playlist',
    name: 'Bom Dia Lenhador',
    start_timestamp: at('2026-12-01T13:00:00Z'),
    end_timestamp: at('2026-12-01T15:00:00Z'),
  },
  {
    id: 2,
    type: 'streamer',
    name: 'Ana',
    title: 'Serra Natalina',
    start_timestamp: at('2026-12-01T17:00:00Z'),
    end_timestamp: at('2026-12-01T19:00:00Z'),
  },
  {
    id: 3,
    type: 'playlist',
    name: 'Amanhã',
    start_timestamp: at('2026-12-02T13:00:00Z'),
    end_timestamp: at('2026-12-02T15:00:00Z'),
  },
  // começou ontem e ainda está no ar? (não; termina antes de agora)
  {
    id: 4,
    type: 'playlist',
    name: 'Ontem',
    start_timestamp: at('2026-11-30T13:00:00Z'),
    end_timestamp: at('2026-11-30T15:00:00Z'),
  },
];

const service = (fetcher = async () => items) =>
  new ScheduleService(
    {
      azuracastUrl: 'https://radio.exemplo.com',
      station: 'radio_tora',
      timeZone: TZ,
      autoDjName: 'AutoDJ',
    },
    fetcher,
  );

describe('programação do AzuraCast', () => {
  test('mostra só os itens de hoje, no horário de Brasília', async () => {
    const s = service();
    await s.refresh();
    const today = s.today(NOW);
    expect(today.map((t) => t.show)).toEqual(['Bom Dia Lenhador', 'Serra Natalina']);
    expect(today[0]).toMatchObject({
      start: '10:00',
      end: '12:00',
      presenter: 'AutoDJ',
      live: false,
    });
    expect(today[1]).toMatchObject({
      start: '14:00',
      end: '16:00',
      presenter: 'Ana',
      live: true,
      isNow: true,
    });
  });

  test('identifica o programa no ar', async () => {
    const s = service();
    await s.refresh();
    expect(s.current(NOW)?.show).toBe('Serra Natalina');
  });

  test('usa cache: não chama o AzuraCast a cada visita', async () => {
    let calls = 0;
    const s = service(async () => {
      calls++;
      return items;
    });
    await Promise.all([s.refresh(), s.refresh(), s.refresh()]);
    await s.refresh();
    expect(calls).toBe(1);
  });

  test('se o AzuraCast cair, mantém a última agenda', async () => {
    let fail = false;
    const s = service(async () => {
      if (fail) throw new Error('down');
      return items;
    });
    await s.refresh();
    fail = true;
    await s.refresh(true);
    expect(s.today(NOW)).toHaveLength(2);
  });

  test('rota /schedule/today responde mesmo sem AzuraCast', async () => {
    const ctx = setup();
    const res = await ctx.app.request('/schedule/today');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ timeZone: TZ, slots: [] });
    ctx.shutdown();
  });
});
