// Palette actions, celebrations, review combos, module identity and empty-state illustrations.
import { afterEach, describe, expect, it } from 'vitest';
import { DAY_MS, defaultState, type Attempt } from '../src/core';
import { matchesWords } from '../src/ui/palette';
import { hashString, moduleLook, MODULE_PALETTE } from '../src/ui/modules';
import { makeApp, sendFromFrame, until, type Harness } from './ui-helpers';

let h: Harness | null = null;
afterEach(() => { h?.app.palette.close(); h?.destroy(); h = null; });

describe('command palette actions', () => {
  it('matchesWords does word-prefix matching on every query word', () => {
    expect(matchesWords('sta rev', 'Start review')).toBe(true);
    expect(matchesWords('review', 'Start review')).toBe(true);
    expect(matchesWords('tart', 'Start review')).toBe(false);
    expect(matchesWords('pomo', 'Start focus session pomodoro timer')).toBe(true);
  });

  it('shows actions with shortcut hints and runs them', () => {
    h = makeApp();
    h.app.start();
    h.app.palette.open('');
    const ids = h.app.palette.items.map((i) => i.id);
    expect(ids).toEqual(expect.arrayContaining(['a-review', 'a-focus', 'c-exam', 'a-theme', 'a-tour', 'a-keys', 'c-stats']));
    expect(document.querySelector('.palette-item .pi-hint kbd')).toBeTruthy();
    h.app.palette.close();

    h.app.palette.open('toggle theme');
    expect(h.app.palette.items[0].id).toBe('a-theme');
    h.app.palette.activate(0);
    expect(h.app.state.settings.theme).toBe('light');

    h.app.palette.open('pomodoro');
    const focus = h.app.palette.items.findIndex((i) => i.id === 'a-focus');
    h.app.palette.activate(focus);
    expect(location.hash).toBe('#/focus');
    expect(h.app.focusTimer.active).toBe(true);
    h.app.palette.open('focus');
    expect(h.app.palette.items.some((i) => i.id === 'a-focus-stop')).toBe(true);
    expect(h.app.palette.items.find((i) => i.id === 'a-focus')?.title).toContain('Pause');
    h.app.palette.close();
  });

  it('"open <module>" and "review <module>" commands', () => {
    h = makeApp();
    h.app.start();
    h.app.palette.open('review beta');
    const i = h.app.palette.items.findIndex((x) => x.id === 'mr-beta');
    expect(i).toBeGreaterThanOrEqual(0);
    expect(h.app.palette.items[i].module).toBe('beta');
    h.app.palette.activate(i);
    expect(location.hash).toBe('#/review?module=beta');
    h.app.palette.open('open alpha');
    const j = h.app.palette.items.findIndex((x) => x.id === 'm-alpha');
    expect(h.app.palette.items[j].title).toBe('Open Alpha Module');
    expect(document.querySelector('.palette-item.has-mod')?.getAttribute('style')).toContain('--mod');
  });
});

describe('celebrations', () => {
  const NOW = new Date(2026, 5, 15, 12).getTime();
  const att = (at: number): Attempt => ({ at, module: 'alpha', topicKey: 'regex', ok: true, source: 'practice' });

  it('toasts when the daily goal is reached by a practice answer', async () => {
    const s = defaultState();
    s.settings.dailyGoal = 2;
    s.settings.onboarded = true;
    s.attempts = [att(NOW - 60_000)];
    h = makeApp({ state: s, now: NOW });
    h.app.start();
    const seen: unknown[] = [];
    h.app.bus.on('celebrate', (c) => seen.push(c));
    h.app.navigate('#/m/alpha/start');
    await until(() => h!.app.frames.find('alpha', 'library'), 2000, 'frame');
    const rec = h.app.frames.find('alpha', 'library')!;
    sendFromFrame(rec, { type: 'quiz', topicKey: 'regex', label: 'Regex', ok: true, prompt: 'p', given: 'g', answer: 'a', explain: 'e' });
    expect(seen).toEqual([{ kind: 'goal', goal: 2 }]);
    expect(h.root.querySelector('.toast-celebrate')?.textContent).toContain('Daily goal reached');
  });

  it('streak milestones celebrate; imported old attempts do not', () => {
    const s = defaultState();
    s.attempts = [att(NOW - 2 * DAY_MS), att(NOW - DAY_MS)];
    h = makeApp({ state: s, now: NOW });
    h.app.start();
    const seen: unknown[] = [];
    h.app.bus.on('celebrate', (c) => seen.push(c));
    h.app.commit((st) => ({ ...st, attempts: [...st.attempts, att(NOW - 10 * DAY_MS)] })); // old: ignored
    expect(seen).toEqual([]);
    h.app.commit((st) => ({ ...st, attempts: [...st.attempts, att(NOW)] }));
    expect(seen).toEqual([{ kind: 'streak', days: 3 }]);
  });
});

describe('review combo', () => {
  it('shows a combo chip on the third right answer in a row', async () => {
    h = makeApp();
    h.app.start();
    h.app.navigate('#/review?topic=alpha%3Aregex');
    const sess = h.app.review!;
    for (let n = 1; n <= 3; n++) {
      await until(() => sess.current?.status === 'ready', 2000, `q${n}`);
      const inp = h.app.page.querySelector<HTMLInputElement>('[data-role=answer]')!;
      inp.value = h.answers.get(sess.current!.item!.id)!;
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      (h.app.page.querySelector('[data-action=submit]') as HTMLElement).click();
      await until(() => sess.current?.status === 'answered', 2000, `a${n}`);
      if (n < 3) {
        expect(h.app.page.querySelector('[data-role=combo]')).toBeNull();
        (h.app.page.querySelector('[data-action=next]') as HTMLElement).click();
      }
    }
    expect(h.app.page.querySelector('[data-role=combo]')?.textContent).toContain('3 in a row');
    expect(sess.bestRun).toBe(3);
  });
});

describe('module identity and empty states', () => {
  it('known modules have their own colour and icon; others get a stable palette colour', () => {
    expect(moduleLook('cryptography')).toEqual({ color: '#22d3ee', icon: 'lock' });
    const a = moduleLook('some-new-module');
    expect(MODULE_PALETTE).toContain(a.color);
    expect(moduleLook('some-new-module')).toEqual(a);
    expect(hashString('x')).toBe(hashString('x'));
  });

  it('home module cards and library cards carry the module colour', () => {
    h = makeApp();
    h.app.start();
    expect(h.root.querySelector('.module-card')?.getAttribute('style')).toContain('--mod');
    expect(h.root.querySelector('.module-card .mod-badge svg')).toBeTruthy();
    h.app.navigate('#/m');
    expect(h.root.querySelector('.lib-card')?.getAttribute('style')).toContain('--mod');
  });

  it('notes and search empty states use illustrations', () => {
    h = makeApp();
    h.app.start();
    h.app.navigate('#/notes');
    expect(h.app.page.querySelector('.empty .illo')).toBeTruthy();
    h.app.navigate('#/search?q=zzzzqqq');
    expect(h.app.page.querySelector('.empty .illo')).toBeTruthy();
  });
});
