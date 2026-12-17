import { afterEach, describe, expect, it } from 'vitest';
import { defaultState, MINUTE_MS, type Attempt } from '../src/core';
import { makeApp, type Harness } from './ui-helpers';

let h: Harness | null = null;
afterEach(() => { h?.destroy(); h = null; });

const key = (k: string, o: KeyboardEventInit = {}) => document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o }));
const att = (at: number, ok: boolean): Attempt => ({ at, module: 'alpha', topicKey: 'regex', ok, source: 'practice' });

describe('focus sessions', () => {
  it('g f opens the page; start shows the dial and the rail pill', () => {
    h = makeApp();
    h.app.start();
    key('g'); key('f');
    expect(location.hash).toBe('#/focus');
    expect(h.app.page.querySelector('.focus-setup')).toBeTruthy();
    const pill = h.root.querySelector<HTMLElement>('.focus-pill')!;
    expect(pill.hidden).toBe(true);
    (h.app.page.querySelector('[data-action=start]') as HTMLElement).click();
    expect(h.app.focusTimer.active).toBe(true);
    expect(h.app.page.querySelector('[data-role=clock]')?.textContent).toBe('25:00');
    expect(pill.hidden).toBe(false);
    expect(pill.textContent).toContain('25:00');
    h.clock.t += 61_000;
    h.app.focusTimer.tick();
    expect(h.app.page.querySelector('[data-role=clock]')?.textContent).toBe('23:59');
    expect(pill.textContent).toContain('23:59');
    // Space pauses, the pill dims
    key(' ');
    expect(h.app.focusTimer.snapshot()!.running).toBe(false);
    expect(pill.classList.contains('paused')).toBe(true);
    h.clock.t += 10 * MINUTE_MS;
    h.app.focusTimer.tick();
    expect(h.app.page.querySelector('[data-role=clock]')?.textContent).toBe('23:59');
    key(' ');
    expect(h.app.focusTimer.snapshot()!.running).toBe(true);
  });

  it('a finished block records a session with the answers given during it, and shows the summary', () => {
    const s = defaultState();
    s.settings.focusMinutes = 15; s.settings.breakMinutes = 3;
    h = makeApp({ state: s });
    h.app.start();
    h.app.navigate('#/focus');
    expect(h.app.page.querySelector('.focus-presets .chip-btn.on')?.textContent).toContain('15/3');
    h.app.focusTimer.start();
    const t0 = h.clock.t;
    h.app.commit((st) => ({ ...st, attempts: [att(t0 - 5000, true), att(t0 + 1000, true), att(t0 + 2000, false), att(t0 + 3000, true)] }));
    h.clock.t = t0 + 5000;
    h.app.focusTimer.tick();
    expect(h.app.page.querySelector('[data-role=live]')?.textContent).toContain('3 questions answered');
    h.clock.t = t0 + 15 * MINUTE_MS + 500;
    h.app.focusTimer.tick();
    expect(h.app.state.sessions.length).toBe(1);
    expect(h.app.state.sessions[0]).toMatchObject({ planned: 15, seconds: 900, answered: 3, right: 2, completed: true, at: t0 });
    expect(h.app.focusTimer.snapshot()!.phase).toBe('break');
    expect(h.app.page.querySelector('.focus-summary')?.textContent).toContain('15 focused minutes');
    expect(h.app.page.querySelector('.focus-card')?.getAttribute('data-phase')).toBe('break');
    expect(h.root.querySelector('.toast')?.textContent).toContain('break');
    // break ends → waits paused for the next block
    h.clock.t += 3 * MINUTE_MS;
    h.app.focusTimer.tick();
    expect(h.app.focusTimer.snapshot()).toMatchObject({ phase: 'focus', running: false });
    expect(h.app.page.textContent).toContain('Start next block');
    // stop: nothing more recorded (the new block never ran)
    (h.app.page.querySelector('[data-action=stop]') as HTMLElement).click();
    expect(h.app.focusTimer.active).toBe(false);
    expect(h.app.state.sessions.length).toBe(1);
    expect(h.app.page.querySelector('.focus-history li')).toBeTruthy();
  });

  it('stopping early records the block only after a minute; the timer survives navigation', () => {
    h = makeApp();
    h.app.start();
    h.app.focusTimer.start();
    h.clock.t += 30_000;
    h.app.focusTimer.stop();
    expect(h.app.state.sessions.length).toBe(0);
    h.app.focusTimer.start();
    h.app.navigate('#/notes');
    h.clock.t += 5 * MINUTE_MS;
    h.app.focusTimer.tick();
    expect(h.root.querySelector('.focus-pill')?.textContent).toContain('20:00');
    h.app.navigate('#/focus');
    expect(h.app.page.querySelector('[data-role=clock]')?.textContent).toBe('20:00');
    (h.app.page.querySelector('[data-action=stop]') as HTMLElement).click();
    expect(h.app.state.sessions).toHaveLength(1);
    expect(h.app.state.sessions[0]).toMatchObject({ seconds: 300, completed: false });
    expect(h.app.page.querySelector('.focus-summary')?.textContent).toContain('ended early');
  });

  it('presets change the focus and break lengths', () => {
    h = makeApp();
    h.app.start();
    h.app.navigate('#/focus');
    (h.app.page.querySelector('[data-action=preset][data-focus="50"]') as HTMLElement).click();
    expect(h.app.state.settings).toMatchObject({ focusMinutes: 50, breakMinutes: 10 });
    expect(h.app.page.querySelector('.chip-btn.on')?.textContent).toContain('50/10');
  });
});
