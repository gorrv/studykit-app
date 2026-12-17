import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultState, exportState } from '../src/core';
import { importInto, readFileText } from '../src/ui/views/settings';
import { makeApp, until, type Harness, last } from './ui-helpers';

let h: Harness | null = null;
afterEach(() => { h?.destroy(); h = null; vi.restoreAllMocks(); });

function seeded() {
  const s = defaultState();
  s.attempts = [{ at: 1000, module: 'alpha', topicKey: 'regex', ok: true, source: 'practice' }];
  s.notes = { 'alpha:topic1': '# hi' };
  s.pins = ['alpha:topic1'];
  s.settings = { ...s.settings, theme: 'light', dailyGoal: 7, examMinutes: 45, onboarded: true, focusMinutes: 50, breakMinutes: 10 };
  s.cards = { 'alpha:regex': { key: 'alpha:regex', ease: 2.6, interval: 1, reps: 1, lapses: 0, due: 5, last: 1 } };
  s.exams = [{ id: 'e1', at: 10, minutes: 30, modules: ['alpha'], total: 2, right: 1, byTopic: { 'alpha:regex': { right: 1, total: 2 } } }];
  return s;
}

describe('settings', () => {
  it('export → import roundtrip restores the same state', async () => {
    const original = seeded();
    h = makeApp({ state: original });
    h.app.start();
    h.app.navigate('#/settings');
    // capture the exported blob
    let blob: Blob | null = null;
    (URL as any).createObjectURL = vi.fn((b: Blob) => { blob = b; return 'blob:x'; });
    (URL as any).revokeObjectURL = vi.fn();
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    (h.app.page.querySelector('[data-action=export]') as HTMLElement).click();
    expect(clickSpy).toHaveBeenCalled();
    const json = await readFileText(blob!);
    expect(JSON.parse(json)).toEqual(JSON.parse(exportState(original)));
    // wipe, then import via the file input
    h.app.commit(defaultState());
    expect(h.app.state.attempts.length).toBe(0);
    const input = h.app.page.querySelector<HTMLInputElement>('[data-role=import]')!;
    const file = new File([json], 'state.json', { type: 'application/json' });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await until(() => document.querySelector('[data-modal] [data-ok]'), 1000, 'confirm');
    (document.querySelector('[data-modal] [data-ok]') as HTMLElement).click();
    await until(() => h!.app.state.attempts.length === 1, 1000, 'imported');
    expect(h.app.state).toEqual(original);
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    await until(() => h!.saved.length > 0, 1000, 'saved');
    expect(last(h.saved)).toEqual(original);
  });

  it('a bad import shows an error toast and keeps the state', () => {
    h = makeApp({ state: seeded() });
    h.app.start();
    expect(importInto(h.app, '{not json')).toBe(false);
    expect(importInto(h.app, '[1,2]')).toBe(false);
    expect(h.root.querySelectorAll('.toast-error').length).toBe(2);
    expect(h.app.state.attempts.length).toBe(1);
  });

  it('theme, daily goal and exam minutes are saved; theme is posted to module frames', async () => {
    h = makeApp();
    h.app.start();
    h.app.navigate('#/m/alpha');
    h.app.navigate('#/settings');
    await until(() => h!.app.frames.frames.every((f) => f.ready), 1000, 'frames ready');
    (h.app.page.querySelector('[data-action=theme][data-theme=light]') as HTMLElement).click();
    expect(h.app.state.settings.theme).toBe('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    await until(() => h!.posted.some((p) => p.msg.type === 'theme' && p.msg.theme === 'light'), 1000, 'theme posted');
    const goal = h.app.page.querySelector<HTMLInputElement>('[data-role=dailyGoal]')!;
    goal.value = '12'; goal.dispatchEvent(new Event('change', { bubbles: true }));
    const mins = h.app.page.querySelector<HTMLInputElement>('[data-role=examMinutes]')!;
    mins.value = '0'; mins.dispatchEvent(new Event('change', { bubbles: true }));
    expect(h.app.state.settings.examMinutes).toBe(30);
    mins.value = '50'; mins.dispatchEvent(new Event('change', { bubbles: true }));
    expect(h.app.state.settings).toMatchObject({ dailyGoal: 12, examMinutes: 50 });
  });

  it('reset asks for confirmation and clears everything but the theme', async () => {
    h = makeApp({ state: seeded() });
    h.app.start();
    h.app.navigate('#/settings');
    (h.app.page.querySelector('[data-action=reset]') as HTMLElement).click();
    await until(() => document.querySelector('[data-modal] [data-ok]'), 1000, 'confirm');
    (document.querySelector('[data-modal] [data-ok]') as HTMLElement).click();
    await until(() => h!.app.state.attempts.length === 0, 1000, 'reset');
    expect(h.app.state.notes).toEqual({});
    expect(h.app.state.settings.theme).toBe('light');
  });
});
