import { afterEach, describe, expect, it } from 'vitest';
import { DAY_MS, defaultState, type AppState, type Attempt } from '../src/core';
import { makeApp, type Harness } from './ui-helpers';

let h: Harness | null = null;
afterEach(() => { h?.destroy(); h = null; });

const NOW = new Date(2026, 5, 15, 12, 0, 0).getTime();
const at = (daysAgo: number, mins = 0) => NOW - daysAgo * DAY_MS - mins * 60_000;
const att = (a: Partial<Attempt>): Attempt => ({ at: NOW, module: 'alpha', topicKey: 'regex', ok: true, source: 'practice', ...a });

function seeded(): AppState {
  const s = defaultState();
  s.settings.dailyGoal = 5;
  s.attempts = [
    att({ at: at(2), ok: true }),
    att({ at: at(1), ok: false, topicKey: 'gcd', prompt: '<p>gcd(4,6)?</p>', given: '3', answer: '2', explain: 'Euclid' }),
    att({ at: at(1, 5), ok: false, topicKey: 'gcd' }),
    att({ at: at(0, 30), ok: false, topicKey: 'gcd', given: '5' }),
    att({ at: at(0, 20), ok: true, module: 'beta', topicKey: 'sorting' }),
    att({ at: at(0, 10), ok: true }),
  ];
  s.cards = {
    'alpha:regex': { key: 'alpha:regex', ease: 2.5, interval: 1, reps: 1, lapses: 0, due: NOW - 1000, last: at(1) },
    'beta:sorting': { key: 'beta:sorting', ease: 2.5, interval: 6, reps: 2, lapses: 0, due: NOW + 5 * DAY_MS, last: at(0) },
    'gone:x': { key: 'gone:x', ease: 2.5, interval: 1, reps: 1, lapses: 0, due: NOW - 1000, last: null },
  };
  s.visits = { 'alpha:topic1': at(0, 40), 'alpha:topic2': at(0, 5), 'beta:start': at(3) };
  return s;
}

describe('home dashboard', () => {
  it('reflects the seeded state', () => {
    h = makeApp({ state: seeded(), now: NOW });
    h.app.start();
    const r = h.root;
    const stat = (k: string) => r.querySelector(`[data-stat=${k}]`)?.textContent?.trim();
    expect(stat('streak')).toBe('3');
    expect(stat('today')).toContain('3/5');
    expect(stat('due')).toBe('1'); // the card of a removed module does not count
    expect(stat('answers')).toContain('6 answers');
    expect(r.querySelector('.continue')?.getAttribute('href')).toBe('#/m/alpha/topic2');
    expect(r.querySelector('.continue')?.textContent).toContain('Number theory');
    const weak = r.querySelector('.weak-list')!;
    expect(weak.textContent).toContain('GCD');
    expect(weak.querySelector('a')?.getAttribute('href')).toBe('#/review?topic=alpha%3Agcd');
    expect(r.querySelectorAll('.mistake').length).toBe(3);
    expect(r.querySelector('.mistake')?.textContent).toContain('GCD');
    expect(r.querySelectorAll('.module-card').length).toBe(2);
    expect(r.querySelector('.module-card')?.textContent).toContain('2/4');
    const cells = Array.from(r.querySelectorAll<SVGRectElement>('rect.hm-cell'));
    expect(cells.length).toBeGreaterThanOrEqual(78);
    expect(cells.length).toBeLessThanOrEqual(84);
    const last = cells[cells.length - 1];
    expect(last.getAttribute('data-count')).toBe('3');
    expect(cells.reduce((a, c) => a + Number(c.getAttribute('data-count')), 0)).toBe(6);
    expect(r.querySelector('.welcome')).toBeNull();
  });

  it('shows the welcome card on a fresh state and live-updates on new attempts', () => {
    h = makeApp({ now: NOW });
    h.app.start();
    expect(h.root.querySelector('.welcome')).toBeTruthy();
    expect(h.root.querySelector('[data-stat=streak]')?.textContent).toBe('0');
    h.app.commit((s) => ({ ...s, attempts: [att({})] }));
    expect(h.root.querySelector('[data-stat=streak]')?.textContent).toBe('1');
    expect(h.root.querySelector('.welcome')).toBeNull();
  });

  it('the search button opens the palette', () => {
    h = makeApp({ now: NOW });
    h.app.start();
    (h.root.querySelector('[data-open-palette]') as HTMLElement).click();
    expect(h.app.palette.isOpen).toBe(true);
    h.app.palette.close();
  });
});
