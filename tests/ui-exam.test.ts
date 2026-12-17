import { afterEach, describe, expect, it } from 'vitest';
import { makeApp, tick, until, type Harness, last } from './ui-helpers';

let h: Harness | null = null;
afterEach(() => { h?.destroy(); h = null; });

const click = (root: ParentNode, sel: string) => { const b = root.querySelector<HTMLElement>(sel); if (!b) throw new Error(`no ${sel}`); b.click(); };
const confirmModal = async () => { await until(() => document.querySelector('[data-modal] [data-ok]'), 1000, 'modal'); (document.querySelector('[data-modal] [data-ok]') as HTMLElement).click(); };

describe('exam mode', () => {
  it('setup → paper → answer → submit → marked, with bars, history chart and recorded attempts', async () => {
    h = makeApp();
    h.app.start();
    h.app.navigate('#/exam');
    const page = h.app.page;
    expect(page.querySelectorAll('.pick.on').length).toBe(2);
    click(page, '[data-action=toggleModule][data-module=beta]');
    expect(page.querySelectorAll('.pick.on').length).toBe(1);
    const n = page.querySelector<HTMLInputElement>('[data-role=n]')!;
    n.value = '6'; n.dispatchEvent(new Event('input', { bubbles: true }));
    expect(page.querySelector('[data-role=plan]')?.textContent).toContain('Alpha Module · 6');
    click(page, '[data-action=start]');
    await until(() => h!.app.exam?.phase === 'paper', 2000, 'paper');
    const ctl = h.app.exam!;
    expect(ctl.items.length).toBe(6);
    expect(page.querySelector('[data-role=clock]')?.textContent).toBe('30:00');
    expect(page.querySelectorAll('.nav-cell[data-i]').length).toBe(6);
    // the prompt HTML from the module is sanitized
    expect(page.innerHTML).not.toContain('onerror');
    // answer every question correctly except the first
    for (let i = 0; i < ctl.items.length; i++) {
      ctl.go(i);
      const it = ctl.items[i];
      const correct = h.answers.get(it.id)!;
      if (it.kind === 'choice') {
        const b = Array.from(page.querySelectorAll<HTMLElement>('.choice')).find((x) => x.dataset.choice === (i === 0 ? '4' : correct))!;
        b.click();
      } else {
        const inp = page.querySelector<HTMLInputElement>('[data-role=answer]')!;
        inp.value = i === 0 ? 'wrong' : correct;
        inp.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }
    expect(page.querySelector('[data-role=answered]')?.textContent).toBe('6/6 answered');
    expect(page.querySelectorAll('.nav-cell.answered[data-i]').length).toBe(6);
    click(page, '.paper-bar [data-action=submit]');
    await confirmModal();
    await until(() => ctl.phase === 'marked', 2000, 'marked');
    expect(page.querySelector('[data-role=score]')?.textContent).toBe('5/6 right');
    expect(page.querySelector('svg.barchart')).toBeTruthy();
    expect(page.querySelectorAll('.bar-row').length).toBeGreaterThan(0);
    expect(page.querySelector('svg.linechart')).toBeTruthy();
    expect(page.querySelectorAll('.marked').length).toBe(6);
    expect(page.querySelectorAll('.marked.bad').length).toBe(1);
    const st = h.app.state;
    expect(st.exams.length).toBe(1);
    expect(st.exams[0]).toMatchObject({ total: 6, right: 5, modules: ['alpha'] });
    expect(st.attempts.filter((a) => a.source === 'exam').length).toBe(6);
    expect(Object.keys(st.cards).length).toBeGreaterThan(0);
    click(page, '[data-action=filter][data-wrong="1"]');
    expect(page.querySelectorAll('.marked').length).toBe(1);
    click(page, '[data-action=newExam]');
    expect(ctl.phase).toBe('setup');
  });

  it('auto-submits when the timer expires (even after leaving the page)', async () => {
    h = makeApp();
    h.app.start();
    h.app.navigate('#/exam');
    const ctl = h.app.exam!;
    ctl.n = 3; ctl.minutes = 1;
    click(h.app.page, '[data-action=start]');
    await until(() => ctl.phase === 'paper', 2000, 'paper');
    ctl.setAnswer(ctl.items[1].id, h.answers.get(ctl.items[1].id)!);
    h.clock.t += 30_000;
    await tick(600);
    expect(ctl.phase).toBe('paper');
    expect(h.app.page.querySelector('[data-role=clock]')?.textContent).toBe('00:30');
    h.app.navigate('#/'); // timer keeps running in the controller
    h.clock.t += 31_000;
    await until(() => ctl.phase === 'marked', 3000, 'auto-submit');
    expect(ctl.autoSubmitted).toBe(true);
    expect(last(h.app.state.exams)).toMatchObject({ total: 3, right: 1, minutes: 1 });
    h.app.navigate('#/exam');
    expect(h.app.page.textContent).toContain('Submitted automatically');
  });
});
