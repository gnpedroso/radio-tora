import { describe, expect, test } from 'bun:test';
import { HABBO_FIGURE_REGEX, habboFigureUrl } from '@radio-tora/shared';

describe('Habbo outfit (AutoDJ avatar)', () => {
  test('accepts a real figure string and encodes it in the URL', () => {
    const fig =
      'hr-3247-1401.hd-3093-1.ch-3059-1429.lg-270-109.sh-3252-1325-1408.ha-3150-1429-1320.ea-1401-1410.fa-1205-1330';
    expect(HABBO_FIGURE_REGEX.test(fig)).toBe(true);
    const url = new URL(habboFigureUrl(fig, { size: 'm' }));
    expect(url.hostname).toBe('www.habbo.com.br');
    expect(url.searchParams.get('figure')).toBe(fig);
  });

  test('rejects anything that is not an outfit recipe', () => {
    for (const bad of ['', 'hr-1&user=x', 'javascript:alert(1)', 'hr-1..hd-2', 'HR-1']) {
      expect(HABBO_FIGURE_REGEX.test(bad)).toBe(false);
    }
  });
});
