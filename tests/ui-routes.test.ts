import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeApp, until, type Harness, last } from './ui-helpers';
import { parseRoute } from '../src/ui/router';

let h: Harness | null = null;
afterEach(() => { h?.destroy(); h = null; vi.restoreAllMocks(); });

describe('routes', () => {
  const routes = ['#/', '#/m', '#/m/alpha', '#/m/alpha/topic2?a=deriv', '#/m/nope', '#/review', '#/review?module=beta', '#/review?topic=alpha:regex',
    '#/exam', '#/search', '#/search?q=deriv', '#/workspace', '#/workspace?a=alpha:topic1&b=beta:topic2', '#/notes', '#/settings', '#/does-not-exist'];
  for (const r of routes) {
    it(`renders ${r} without throwing`, () => {
      const err = vi.spyOn(console, 'error');
      h = makeApp();
      h.app.start();
      expect(() => h!.app.navigate(r)).not.toThrow();
      expect(h.root.textContent).not.toContain('Something went wrong');
      expect(err).not.toHaveBeenCalled();
      const name = parseRoute(r).name;
      expect(h.app.main.dataset.view).toBe(name);
      const active = h.root.querySelector('.rail [aria-current=page]') as HTMLElement | null;
      if (['home', 'library', 'review', 'exam', 'workspace', 'notes', 'search', 'settings'].includes(name)) expect(active?.dataset.route).toBe(name);
    });
  }

  it('renders every route in sequence on one app (view teardown works)', () => {
    const err = vi.spyOn(console, 'error');
    h = makeApp();
    h.app.start();
    for (const r of routes) h.app.navigate(r);
    for (const r of routes.slice().reverse()) h.app.navigate(r);
    expect(err).not.toHaveBeenCalled();
  });

  it('library caches module iframes across view switches', async () => {
    h = makeApp();
    h.app.start();
    h.app.navigate('#/m/alpha/topic1');
    const f1 = h.root.querySelector('iframe.role-library[data-module=alpha]');
    expect(f1).toBeTruthy();
    h.app.navigate('#/');
    h.app.navigate('#/m/beta');
    h.app.navigate('#/m/alpha/topic2');
    expect(h.root.querySelectorAll('iframe.role-library[data-module=alpha]').length).toBe(1);
    expect(h.root.querySelector('iframe.role-library[data-module=alpha]')).toBe(f1);
    expect(f1!.classList.contains('active')).toBe(true);
    await until(() => h!.posted.some((p) => p.module === 'alpha' && p.msg.type === 'goto' && p.msg.section === 'topic2'), 2000, 'goto topic2');
    // the fake module answers goto with a section message → a visit is recorded
    await until(() => h!.app.state.visits['alpha:topic2'] !== undefined, 2000, 'visit');
    expect(location.hash).toBe('#/m/alpha/topic2');
  });

  it('a section change inside the module updates the library and records a visit', async () => {
    const { sendFromFrame } = await import('./ui-helpers');
    h = makeApp();
    h.app.start();
    h.app.navigate('#/m/alpha/topic1');
    const rec = h.app.frames.find('alpha', 'library')!;
    await until(() => rec.ready && rec.section === 'topic1', 2000, 'ready');
    sendFromFrame(rec, { type: 'section', section: 'topic2' });
    expect(h.app.library.section).toBe('topic2');
    expect(location.hash).toBe('#/m/alpha/topic2');
    expect(h.app.state.visits['alpha:topic2']).toBe(h.clock.t);
    expect(h.root.querySelector('.lib-row.current')?.textContent).toContain('Number theory');
  });

  it('quiz messages from a module record an attempt and grade the SRS card', async () => {
    const { sendFromFrame } = await import('./ui-helpers');
    h = makeApp();
    h.app.start();
    h.app.navigate('#/m/alpha/practice');
    const rec = h.app.frames.find('alpha', 'library')!;
    await until(() => rec.ready, 2000, 'ready');
    sendFromFrame(rec, { type: 'quiz', topicKey: 'regex', label: 'Regex', prompt: '<p>p</p>', given: 'a*', ok: false, answer: 'a+', explain: 'x' });
    const a = last(h.app.state.attempts)!;
    expect(a).toMatchObject({ module: 'alpha', topicKey: 'regex', ok: false, given: 'a*', source: 'practice' });
    expect(h.app.state.cards['alpha:regex']).toMatchObject({ reps: 0, lapses: 1 });
    // messages from unknown windows are ignored
    window.dispatchEvent(new MessageEvent('message', { data: { source: 'studykit', type: 'quiz', topicKey: 'regex', ok: true } }));
    expect(h.app.state.attempts.length).toBe(1);
  });

  it('theme is posted (source studykit-app) to frames when ready and when toggled', async () => {
    h = makeApp();
    h.app.start();
    h.app.navigate('#/m/alpha');
    await until(() => h!.posted.some((p) => p.msg.type === 'theme'), 2000, 'theme on ready');
    h.app.setTheme('light');
    await until(() => h!.posted.some((p) => p.msg.type === 'theme' && p.msg.theme === 'light'), 2000, 'theme light');
    expect(h.posted.every((p) => p.msg.source === 'studykit-app')).toBe(true);
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });

  it('notes drawer saves markdown and previews it escaped', async () => {
    h = makeApp();
    h.app.start();
    h.app.navigate('#/m/alpha/topic1');
    h.app.library.toggleNotes(true);
    const ta = h.root.querySelector<HTMLTextAreaElement>('[data-role=note]')!;
    ta.value = '# Title\n**bold** <script>x</script>';
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    ta.dispatchEvent(new Event('blur'));
    expect(h.app.state.notes['alpha:topic1']).toContain('**bold**');
    (h.root.querySelector('[data-mode=preview]') as HTMLElement).click();
    const pv = h.root.querySelector('[data-role=preview]')!;
    expect(pv.querySelector('h1')?.textContent).toBe('Title');
    expect(pv.querySelector('script')).toBeNull();
    h.app.navigate('#/notes');
    expect(h.root.querySelector('.note-card')?.textContent).toContain('Regular expressions');
  });

  it('workspace shows two panes with pickers and a keyboard-resizable splitter', async () => {
    h = makeApp();
    h.app.start();
    h.app.navigate('#/workspace?a=alpha:topic1&b=beta:topic2');
    const ws = h.app.workspace;
    expect(ws.panes.a.sel).toEqual({ module: 'alpha', section: 'topic1' });
    expect(ws.panes.b.sel).toEqual({ module: 'beta', section: 'topic2' });
    expect(h.root.querySelectorAll('iframe.role-workspace').length).toBe(2);
    const sp = h.root.querySelector<HTMLElement>('.ws-splitter')!;
    sp.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }));
    expect(ws.split).toBe(60);
    expect(sp.getAttribute('aria-valuenow')).toBe('60');
    // change the right pane's module with its picker
    const sel = h.root.querySelector<HTMLSelectElement>('#ws-mod-b')!;
    sel.value = 'alpha';
    sel.dispatchEvent(new Event('change'));
    expect(ws.panes.b.sel?.module).toBe('alpha');
    expect(location.hash).toContain('b=alpha');
    // leaving and returning keeps the same frames (cached)
    const before = Array.from(h.root.querySelectorAll('iframe.role-workspace'));
    h.app.navigate('#/');
    h.app.navigate('#/workspace');
    expect(Array.from(h.root.querySelectorAll('iframe.role-workspace'))).toEqual(before);
    expect(ws.panes.b.sel?.module).toBe('alpha');
  });

  it('? opens the shortcuts help and Esc closes it', async () => {
    h = makeApp();
    h.app.start();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true }));
    expect(document.querySelector('[data-modal]')?.textContent).toContain('Keyboard shortcuts');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await until(() => !document.querySelector('[data-modal]'), 1000, 'modal closed');
  });

  it('g-sequences navigate', () => {
    h = makeApp();
    h.app.start();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'g', bubbles: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', bubbles: true }));
    expect(h.app.route.name).toBe('exam');
  });
});
