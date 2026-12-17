import { describe, it, expect } from 'vitest';
import { newCard, grade, dueCards, nextReviewTopics, gradeInState, DAY_MS, MIN_EASE } from '../src/core/srs';
import type { Catalog, SrsCard } from '../src/core/types';

const T0 = Date.UTC(2026, 0, 1, 12);

describe('srs.grade', () => {
  it('new card defaults', () => {
    expect(newCard('m:t', T0)).toEqual({ key: 'm:t', ease: 2.5, interval: 0, reps: 0, lapses: 0, due: T0, last: null });
  });

  it('interval growth 1, 6, then × ease', () => {
    let c = newCard('m:t', T0);
    let now = T0;
    const intervals: number[] = [];
    const eases: number[] = [];
    for (let i = 0; i < 5; i++) {
      c = grade(c, true, now);
      intervals.push(c.interval);
      eases.push(c.ease);
      expect(c.due).toBe(now + c.interval * DAY_MS);
      expect(c.last).toBe(now);
      now = c.due;
    }
    expect(eases).toEqual([2.6, 2.7, 2.8, 2.9, 3]);
    expect(intervals).toEqual([1, 6, Math.round(6 * 2.8), Math.round(17 * 2.9), Math.round(49 * 3)]);
    expect(intervals).toEqual([1, 6, 17, 49, 147]);
    expect(c.reps).toBe(5);
    expect(c.lapses).toBe(0);
  });

  it('lapse resets reps and interval, lowers ease by 0.32', () => {
    let c = newCard('m:t', T0);
    c = grade(c, true, T0);
    c = grade(c, true, T0 + DAY_MS);
    const lapsed = grade(c, false, T0 + 7 * DAY_MS);
    expect(lapsed.reps).toBe(0);
    expect(lapsed.interval).toBe(1);
    expect(lapsed.lapses).toBe(1);
    expect(lapsed.ease).toBe(2.38);
    expect(lapsed.due).toBe(T0 + 8 * DAY_MS);
    const again = grade(lapsed, true, lapsed.due);
    expect(again.interval).toBe(1);
    expect(again.reps).toBe(1);
  });

  it('ease never drops below 1.3', () => {
    let c = newCard('m:t', T0);
    for (let i = 0; i < 10; i++) c = grade(c, false, T0 + i * DAY_MS);
    expect(c.ease).toBe(MIN_EASE);
    expect(c.lapses).toBe(10);
    const up = grade(c, true, T0 + 20 * DAY_MS);
    expect(up.ease).toBe(1.4);
  });

  it('interval always grows on success even at low ease', () => {
    let c: SrsCard = { key: 'k', ease: 1.3, interval: 2, reps: 5, lapses: 3, due: T0, last: T0 };
    c = grade(c, true, T0);
    expect(c.interval).toBeGreaterThanOrEqual(3);
  });

  it('is pure (does not mutate input)', () => {
    const c = newCard('m:t', T0);
    const copy = { ...c };
    grade(c, true, T0);
    grade(c, false, T0);
    expect(c).toEqual(copy);
  });

  it('eases are stored at 2 decimals', () => {
    let c = newCard('m:t', T0);
    for (let i = 0; i < 30; i++) {
      c = grade(c, i % 3 === 0, T0 + i);
      expect(Math.round(c.ease * 100) / 100).toBe(c.ease);
    }
  });
});

describe('due ordering and review topics', () => {
  const card = (key: string, due: number): SrsCard => ({ key, ease: 2.5, interval: 1, reps: 1, lapses: 0, due, last: 0 });
  const state = { cards: { 'a:x': card('a:x', T0 - 10), 'a:y': card('a:y', T0 - 100), 'b:z': card('b:z', T0 + 1), 'b:w': card('b:w', T0 - 10) } };

  it('dueCards returns overdue first, ties by key, excludes future', () => {
    expect(dueCards(state, T0).map((c) => c.key)).toEqual(['a:y', 'a:x', 'b:w']);
    expect(dueCards(state, T0 + 1).map((c) => c.key)).toContain('b:z');
  });

  const catalog: Catalog = {
    generatedAt: '', modules: [
      { id: 'a', title: 'A', year: null, file: '', sections: [], tools: [], search: [],
        quizTopics: [{ key: 'x', label: 'X', count: 1 }, { key: 'y', label: 'Y', count: 1 }, { key: 'n1', label: 'N1', count: 1 }, { key: 'n2', label: 'N2', count: 1 }] },
      { id: 'b', title: 'B', year: null, file: '', sections: [], tools: [], search: [],
        quizTopics: [{ key: 'z', label: 'Z', count: 1 }, { key: 'w', label: 'W', count: 1 }, { key: 'm1', label: 'M1', count: 1 }] },
    ],
  };

  it('nextReviewTopics: due first, then new round-robin', () => {
    const r = nextReviewTopics(state, catalog, T0, 10);
    expect(r.map((t) => `${t.reason}:${t.key}`)).toEqual(['due:a:y', 'due:a:x', 'due:b:w', 'new:a:n1', 'new:b:m1', 'new:a:n2']);
    expect(r[0].label).toBe('Y');
    expect(nextReviewTopics(state, catalog, T0, 2).length).toBe(2);
  });

  it('skips due cards no longer in the catalog', () => {
    const s = { cards: { ...state.cards, 'gone:q': card('gone:q', 0) } };
    expect(nextReviewTopics(s, catalog, T0, 10).some((t) => t.key === 'gone:q')).toBe(false);
  });

  it('gradeInState creates and grades immutably', () => {
    const s0 = { cards: {} as Record<string, SrsCard> };
    const s1 = gradeInState(s0, 'a:x', true, T0);
    expect(s0.cards).toEqual({});
    expect(s1.cards['a:x'].reps).toBe(1);
  });
});

describe('interval cap', () => {
  it('never exceeds MAX_INTERVAL', async () => {
    const { MAX_INTERVAL } = await import('../src/core/srs');
    let c = newCard('m:t', T0);
    for (let i = 0; i < 30; i++) c = grade(c, true, c.due);
    expect(c.interval).toBe(MAX_INTERVAL);
  });
});
