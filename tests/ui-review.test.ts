import { afterEach, describe, expect, it } from 'vitest';
import { DAY_MS, defaultState } from '../src/core';
import { makeApp, until, type Harness, last } from './ui-helpers';

let h: Harness | null = null;
afterEach(() => { h?.destroy(); h = null; });

describe('review', () => {
  it('asks a question through a hidden worker frame and grades the SRS card', async () => {
    h = makeApp();
    h.app.start();
    h.app.navigate('#/review');
    const sess = h.app.review!;
    expect(sess.cards.length).toBe(3); // alpha:regex, beta:sorting, alpha:gcd (new, interleaved)
    expect(sess.cards.map((c) => c.topic.key)).toEqual(['alpha:regex', 'beta:sorting', 'alpha:gcd']);
    await until(() => sess.current?.status === 'ready', 2000, 'question');
    // the generator frame is a hidden worker in the park
    expect(h.root.querySelector('.frame-park iframe.role-worker[data-module=alpha]')).toBeTruthy();
    const item = sess.current!.item!;
    const inp = h.app.page.querySelector<HTMLInputElement>('[data-role=answer]')!;
    inp.value = h.answers.get(item.id)!;
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await until(() => sess.current?.status === 'answered', 2000, 'answered');
    const card = h.app.state.cards['alpha:regex'];
    expect(card).toMatchObject({ reps: 1, interval: 1, lapses: 0 });
    expect(card.due).toBe(h.clock.t + DAY_MS);
    expect(last(h.app.state.attempts)).toMatchObject({ source: 'review', ok: true, module: 'alpha', topicKey: 'regex' });
    expect(h.app.page.querySelector('.feedback.ok')).toBeTruthy();
    expect(h.app.page.textContent).toContain('Next review tomorrow');
    // next question (beta), answer it wrong via "I don't know"
    (h.app.page.querySelector('[data-action=next]') as HTMLElement).click();
    await until(() => sess.current?.status === 'ready', 2000, 'q2');
    (h.app.page.querySelector('[data-action=dontknow]') as HTMLElement).click();
    await until(() => sess.current?.status === 'answered', 2000, 'q2 answered');
    expect(h.app.state.cards['beta:sorting']).toMatchObject({ reps: 0, lapses: 1 });
    // q3 is a choice question: press 2 → "6" is right
    (h.app.page.querySelector('[data-action=next]') as HTMLElement).click();
    await until(() => sess.current?.status === 'ready', 2000, 'q3');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '2', bubbles: true, cancelable: true }));
    await until(() => sess.current?.status === 'answered', 2000, 'q3 answered');
    expect(sess.current!.result!.ok).toBe(true);
    (h.app.page.querySelector('[data-action=next]') as HTMLElement).click();
    expect(sess.done).toBe(true);
    expect(h.app.page.querySelector('.summary')?.textContent).toContain('2/3');
  });

  it('due cards come first; module and topic filters work', () => {
    const s = defaultState();
    const now = new Date(2026, 5, 15, 12).getTime();
    s.cards['alpha:gcd'] = { key: 'alpha:gcd', ease: 2.5, interval: 1, reps: 1, lapses: 0, due: now - 1, last: now - DAY_MS };
    h = makeApp({ state: s, now });
    h.app.start();
    h.app.navigate('#/review');
    expect(h.app.review!.cards[0].topic).toMatchObject({ key: 'alpha:gcd', reason: 'due' });
    h.app.navigate('#/review?module=beta');
    expect(h.app.review!.cards.map((c) => c.topic.key)).toEqual(['beta:sorting']);
    h.app.navigate('#/review?topic=alpha%3Aregex');
    expect(h.app.review!.cards.length).toBe(5);
    expect(h.app.review!.cards.every((c) => c.topic.key === 'alpha:regex')).toBe(true);
  });
});
