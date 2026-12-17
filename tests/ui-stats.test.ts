import { afterEach, describe, expect, it } from 'vitest';
import { DAY_MS, defaultState, type AppState, type Attempt } from '../src/core';
import { makeApp, type Harness } from './ui-helpers';

let h: Harness | null = null;
afterEach(() => { h?.destroy(); h = null; });

const NOW = new Date(2026, 5, 15, 12, 0, 0).getTime();
const att = (daysAgo: number, ok: boolean, extra: Partial<Attempt> = {}): Attempt => ({ at: NOW - daysAgo * DAY_MS, module: 'alpha', topicKey: 'regex', ok, source: 'practice', ...extra });

function seeded(): AppState {
  const s = defaultState();
  s.attempts = [att(40, false), att(3, true), att(3, false), att(1, true), att(0, true, { module: 'beta', topicKey: 'sorting' })];
  s.cards = {
    'alpha:regex': { key: 'alpha:regex', ease: 2.5, interval: 30, reps: 5, lapses: 0, due: NOW + 30 * DAY_MS, last: NOW },
    'beta:sorting': { key: 'beta:sorting', ease: 2.5, interval: 1, reps: 1, lapses: 0, due: NOW - 1, last: NOW - DAY_MS },
  };
  s.sessions = [{ id: 'f1', at: NOW - DAY_MS, planned: 25, seconds: 1500, answered: 4, right: 3, completed: true }];
  return s;
}

describe('statistics page', () => {
  it('shows an illustrated empty state without data', () => {
    h = makeApp({ now: NOW });
    h.app.start();
    h.app.navigate('#/stats');
    expect(h.app.page.querySelector('.empty .illo')).toBeTruthy();
    expect(h.app.page.textContent).toContain('No statistics yet');
  });

  it('renders KPIs, the accuracy trend, maturity, the hour heatmap and the module table', () => {
    h = makeApp({ now: NOW, state: seeded() });
    h.app.start();
    h.app.navigate('#/stats');
    const p = h.app.page;
    expect(p.querySelector('[data-kpi=answered]')?.textContent).toBe('4'); // the 40-day-old one is out of the 30-day range
    expect(p.querySelector('[data-kpi=accuracy]')?.textContent).toBe('75%');
    expect(p.querySelector('[data-kpi=focus]')?.textContent).toContain('25');
    expect(p.querySelector('.linechart')).toBeTruthy();
    expect(p.querySelectorAll('.hourgrid rect.hm-cell').length).toBe(7 * 24);
    // maturity: alpha:regex mature, beta:sorting learning, alpha:gcd new
    const key = (k: string) => p.querySelector(`.stack-key[data-key=${k}] b`)?.textContent;
    expect([key('new'), key('learning'), key('young'), key('mature')]).toEqual(['1', '1', '0', '1']);
    const rows = p.querySelectorAll('.stats-table tbody tr');
    expect(rows.length).toBe(2);
    expect(rows[0].getAttribute('style')).toContain('--mod');
    expect(rows[1].textContent).toContain('1 due');
    // range switch → 90 days includes the old attempt
    (p.querySelector('[data-action=range][data-days="90"]') as HTMLElement).click();
    expect(p.querySelector('[data-kpi=answered]')?.textContent).toBe('5');
    expect(location.hash).toBe('#/stats?days=90');
  });

  it('g a opens statistics; the rail highlights it', () => {
    h = makeApp({ now: NOW, state: seeded() });
    h.app.start();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'g', bubbles: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    expect(location.hash).toBe('#/stats');
    expect(h.root.querySelector('.rail [data-route=stats]')?.classList.contains('active')).toBe(true);
  });
});
