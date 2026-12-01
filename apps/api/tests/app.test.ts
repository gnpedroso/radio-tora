import { afterEach, describe, expect, test } from 'bun:test';
import { loadEnv } from '../src/env';
import { NowPlayingService } from '../src/modules/now-playing/service';
import { setup } from './helpers';

let ctx: ReturnType<typeof setup>;
afterEach(() => ctx?.shutdown());

describe('segurança HTTP', () => {
  test('envia cabeçalhos de segurança', async () => {
    ctx = setup();
    const res = await ctx.app.request('/health');
    expect(res.status).toBe(200);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('strict-transport-security')).toContain('max-age=');
    expect(res.headers.get('content-security-policy')).toContain("default-src 'none'");
  });

  test('CORS só libera origens da lista', async () => {
    ctx = setup();
    const ok = await ctx.app.request('/team', { headers: { origin: 'https://radiotora.com.br' } });
    expect(ok.headers.get('access-control-allow-origin')).toBe('https://radiotora.com.br');
    const bad = await ctx.app.request('/team', { headers: { origin: 'https://malicioso.com' } });
    expect(bad.headers.get('access-control-allow-origin')).toBeNull();
  });

  test('rota desconhecida devolve 404 em JSON', async () => {
    ctx = setup();
    const res = await ctx.app.request('/../../etc/passwd');
    expect(res.status).toBe(404);
  });
});

describe('configuração', () => {
  const base = { ADMIN_TOKEN: 'a'.repeat(64), IP_HASH_SECRET: 'b'.repeat(64) };

  test('recusa segredos fracos ou de exemplo', () => {
    expect(() => loadEnv({ ...base, ADMIN_TOKEN: 'curto' })).toThrow();
    expect(() => loadEnv({ ...base, ADMIN_TOKEN: `troque-por-${'x'.repeat(40)}` })).toThrow();
  });

  test('em produção exige https e CORS sem curinga', () => {
    expect(() => loadEnv({ ...base, NODE_ENV: 'production', CORS_ORIGINS: '*' })).toThrow();
    expect(() =>
      loadEnv({
        ...base,
        NODE_ENV: 'production',
        CORS_ORIGINS: 'https://a.com',
        AZURACAST_URL: 'http://x.com',
      }),
    ).toThrow();
    expect(
      loadEnv({ ...base, NODE_ENV: 'production', CORS_ORIGINS: 'https://radiotora.com.br' })
        .NODE_ENV,
    ).toBe('production');
    // chamada interna ao container do AzuraCast pode ser http; endereço externo não
    const prod = { ...base, NODE_ENV: 'production', CORS_ORIGINS: 'https://radiotora.com.br' };
    expect(loadEnv({ ...prod, AZURACAST_URL: 'http://azuracast' }).AZURACAST_URL).toBe(
      'http://azuracast',
    );
    expect(() => loadEnv({ ...prod, AZURACAST_URL: 'http://radio.exemplo.com' })).toThrow();
  });
});

describe('now playing', () => {
  const cfg = {
    azuracastUrl: 'https://radio.exemplo.com',
    station: 'radio_tora',
    intervalMs: 10_000,
    autoDjName: 'AutoDJ',
    autoDjShow: 'Tora Non-Stop',
  };

  test('mapeia a resposta do AzuraCast (ao vivo)', async () => {
    const schedule = { current: () => null };
    const svc = new NowPlayingService(cfg, schedule, async () => ({
      is_online: true,
      station: { listen_url: 'https://radio.exemplo.com/listen/radio_tora/radio.mp3' },
      listeners: { current: 12 },
      live: { is_live: true, streamer_name: 'Ana' },
      now_playing: { elapsed: 10, duration: 200, song: { text: 'Mariah Carey - All I Want' } },
    }));
    await svc.refresh();
    expect(svc.current.live).toBe(true);
    expect(svc.current.presenter.nick).toBe('Ana');
    expect(svc.current.song).toEqual({ title: 'All I Want', artist: 'Mariah Carey', art: null });
    expect(svc.current.listeners).toBe(12);
  });

  test('ignora URLs perigosas vindas da API', async () => {
    const schedule = { current: () => null };
    const svc = new NowPlayingService(cfg, schedule, async () => ({
      station: { listen_url: 'javascript:alert(1)' },
      now_playing: { song: { title: 'x', art: 'javascript:alert(1)' } },
    }));
    await svc.refresh();
    expect(svc.current.streamUrl).toBeNull();
    expect(svc.current.song.art).toBeNull();
  });

  test('mostra offline após falhas seguidas e avisa os inscritos', async () => {
    const schedule = { current: () => null };
    let fail = false;
    const svc = new NowPlayingService(cfg, schedule, async () => {
      if (fail) throw new Error('down');
      return { is_online: true, now_playing: { song: { title: 'Música' } } };
    });
    await svc.refresh();
    expect(svc.current.online).toBe(true);
    const seen: boolean[] = [];
    svc.subscribe((np) => seen.push(np.online));
    fail = true;
    await svc.refresh();
    await svc.refresh();
    expect(svc.current.online).toBe(true); // tolera falhas passageiras
    await svc.refresh();
    expect(svc.current.online).toBe(false);
    expect(seen).toContain(false);
  });
});
