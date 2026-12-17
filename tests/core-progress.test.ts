import { describe, it, expect } from 'vitest';
import {
  recordAttempt, recordVisit, setNote, togglePin, isPinned, recordExam, updateSettings, moduleStats, streak,
  weakTopics, activityByDay, overallAccuracy, recentMistakes, attemptsToday, lastVisit, startOfDay, addDays, dayKey, MAX_ATTEMPTS,
} from '../src/core/progress';
import { defaultState } from '../src/core/storage';
import type { AppState, Attempt, Catalog } from '../src/core/types';

const local = (y: number, mo: number, d: number, h = 12, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();
const att = (at: number, ok: boolean, module = 'm', topicKey = 't'): Attempt => ({ at, module, topicKey, ok, source: 'practice' });
const withAttempts = (as: Attempt[]): AppState => ({ ...defaultState(), attempts: as });

function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object') { Object.values(o as object).forEach(deepFreeze); Object.freeze(o); }
  return o;
}

describe('reducers are immutable', () => {
  it('recordAttempt / recordVisit / setNote / togglePin / recordExam / updateSettings never mutate', () => {
    const s0 = deepFreeze(defaultState());
    const s1 = recordAttempt(s0, att(1, true));
    expect(s1).not.toBe(s0);
    expect(s0.attempts.length).toBe(0);
    expect(s1.attempts.length).toBe(1);
    expect(s1.cards).toBe(s0.cards); // untouched branches shared
    const s2 = recordVisit(s1, 'm', 'topic1', 5);
    expect(s2.visits['m:topic1']).toBe(5);
    expect(s1.visits).toEqual({});
    const s3 = setNote(deepFreeze(s2), 'm', 'topic1', '# hi');
    expect(s3.notes['m:topic1']).toBe('# hi');
    const s4 = setNote(deepFreeze(s3), 'm', 'topic1', '   ');
    expect('m:topic1' in s4.notes).toBe(false);
    expect(s3.notes['m:topic1']).toBe('# hi');
    const s5 = togglePin(deepFreeze(s4), 'm', 'topic1');
    expect(isPinned(s5, 'm', 'topic1')).toBe(true);
    const s6 = togglePin(deepFreeze(s5), 'm', 'topic1');
    expect(s6.pins).toEqual([]);
    expect(s5.pins).toEqual(['m:topic1']);
    const s7 = recordExam(deepFreeze(s6), { id: 'e', at: 1, minutes: 5, modules: ['m'], total: 1, right: 1, byTopic: {} });
    expect(s7.exams.length).toBe(1);
    const s8 = updateSettings(deepFreeze(s7), { theme: 'light' });
    expect(s8.settings).toEqual({ ...s7.settings, theme: 'light' });
  });

  it('recordAttempt with srs grades the card', () => {
    const s = recordAttempt(deepFreeze(defaultState()), att(1000, true), { srs: true });
    expect(s.cards['m:t'].reps).toBe(1);
    const s2 = recordAttempt(deepFreeze(s), att(2000, false), { srs: true });
    expect(s2.cards['m:t'].lapses).toBe(1);
    expect(s.cards['m:t'].lapses).toBe(0);
  });

  it('caps stored attempts', () => {
    const s = withAttempts(Array.from({ length: MAX_ATTEMPTS }, (_, i) => att(i, true)));
    const s2 = recordAttempt(s, att(MAX_ATTEMPTS, false));
    expect(s2.attempts.length).toBe(MAX_ATTEMPTS);
    expect(s2.attempts[0].at).toBe(1);
    expect(s2.attempts[s2.attempts.length - 1].ok).toBe(false);
  });
});

describe('streak (local days)', () => {
  const now = local(2026, 3, 10, 9);
  it('0 with no attempts', () => expect(streak(withAttempts([]), now)).toBe(0));
  it('counts consecutive days ending today', () => {
    const s = withAttempts([att(local(2026, 3, 8, 23, 59), true), att(local(2026, 3, 9, 0, 1), false), att(local(2026, 3, 10, 0, 0), true)]);
    expect(streak(s, now)).toBe(3);
  });
  it('day boundary: 23:59 and 00:01 are different days', () => {
    const s = withAttempts([att(local(2026, 3, 9, 23, 59), true), att(local(2026, 3, 10, 0, 1), true)]);
    expect(streak(s, now)).toBe(2);
    const same = withAttempts([att(local(2026, 3, 10, 0, 1), true), att(local(2026, 3, 10, 23, 59), true)]);
    expect(streak(same, local(2026, 3, 10, 23, 59))).toBe(1);
  });
  it('no attempt today yet still keeps yesterday’s streak', () => {
    const s = withAttempts([att(local(2026, 3, 8), true), att(local(2026, 3, 9), true)]);
    expect(streak(s, now)).toBe(2);
  });
  it('a gap day breaks the streak', () => {
    const s = withAttempts([att(local(2026, 3, 7), true), att(local(2026, 3, 8), true)]);
    expect(streak(s, now)).toBe(0);
    const s2 = withAttempts([att(local(2026, 3, 7), true), att(local(2026, 3, 9), true), att(local(2026, 3, 10), true)]);
    expect(streak(s2, now)).toBe(2);
  });
  it('across month/year boundaries', () => {
    const s = withAttempts([att(local(2025, 12, 31), true), att(local(2026, 1, 1), true)]);
    expect(streak(s, local(2026, 1, 1, 20))).toBe(2);
  });
  it('startOfDay / addDays are local midnight', () => {
    const t = local(2026, 3, 10, 15, 30);
    expect(new Date(startOfDay(t)).getHours()).toBe(0);
    expect(dayKey(addDays(t, -10))).toBe('2026-02-28');
    expect(dayKey(t)).toBe('2026-03-10');
  });
});

describe('weakTopics', () => {
  const as: Attempt[] = [
    // a: 1/3 (weak)
    att(1, true, 'm', 'a'), att(2, false, 'm', 'a'), att(3, false, 'm', 'a'),
    // b: 0/2 (too few attempts)
    att(4, false, 'm', 'b'), att(5, false, 'm', 'b'),
    // c: 3/4 = 0.75 (weak, below 0.8)
    att(6, true, 'm', 'c'), att(7, true, 'm', 'c'), att(8, true, 'm', 'c'), att(9, false, 'm', 'c'),
    // d: 4/5 = 0.8 (not weak, threshold is strict)
    ...[10, 11, 12, 13].map((t) => att(t, true, 'n', 'd')), att(14, false, 'n', 'd'),
    // e: 1/3 but more recent and other module (tie with a on accuracy and attempts → most recent first)
    att(20, false, 'n', 'e'), att(21, true, 'n', 'e'), att(22, false, 'n', 'e'),
  ];
  it('applies minAttempts=3 and accuracy<0.8, sorted ascending', () => {
    const w = weakTopics(withAttempts(as), 10);
    expect(w.map((x) => x.key)).toEqual(['n:e', 'm:a', 'm:c']);
    expect(w[1]).toMatchObject({ module: 'm', topicKey: 'a', attempts: 3, right: 1 });
  });
  it('respects n and options', () => {
    expect(weakTopics(withAttempts(as), 1).length).toBe(1);
    expect(weakTopics(withAttempts(as), 10, { minAttempts: 2 }).map((x) => x.key)[0]).toBe('m:b');
    expect(weakTopics(withAttempts(as), 10, { maxAccuracy: 1 }).map((x) => x.key)).toContain('n:d');
  });
});

describe('stats', () => {
  const catalog: Catalog = {
    generatedAt: '', modules: [
      { id: 'm', title: 'M', year: 1, file: 'modules/m.html', sections: [{ id: 'start', title: 'S', kind: 'start' }, { id: 'topic1', title: 'T1', kind: 'topic' }, { id: 'topic2', title: 'T2', kind: 'topic' }], tools: [], quizTopics: [], search: [] },
      { id: 'n', title: 'N', year: 1, file: 'modules/n.html', sections: [{ id: 'topic1', title: 'T1', kind: 'topic' }], tools: [], quizTopics: [], search: [] },
    ],
  };
  it('moduleStats', () => {
    let s = withAttempts([att(1, true, 'm'), att(2, false, 'm'), att(3, true, 'm')]);
    s = recordVisit(s, 'm', 'topic1', 10);
    s = recordVisit(s, 'm', 'ghost', 11);
    s = { ...s, cards: { 'm:t': { key: 'm:t', ease: 2.5, interval: 1, reps: 1, lapses: 0, due: 50, last: 0 }, 'm:u': { key: 'm:u', ease: 2.5, interval: 1, reps: 1, lapses: 0, due: 500, last: 0 } } };
    const st = moduleStats(s, catalog, 100);
    expect(st[0]).toEqual({ module: 'm', visitedSections: 1, totalSections: 3, attempts: 3, right: 2, accuracy: 2 / 3, dueCount: 1 });
    expect(st[1]).toEqual({ module: 'n', visitedSections: 0, totalSections: 1, attempts: 0, right: 0, accuracy: null, dueCount: 0 });
  });
  it('activityByDay buckets by local day, oldest first', () => {
    const now = local(2026, 3, 10, 8);
    const s = withAttempts([att(local(2026, 3, 10, 0, 0), true), att(local(2026, 3, 9, 23, 59), false), att(local(2026, 3, 9, 1), true), att(local(2026, 2, 1), true)]);
    const a = activityByDay(s, 3, now);
    expect(a.map((d) => d.day)).toEqual(['2026-03-08', '2026-03-09', '2026-03-10']);
    expect(a.map((d) => [d.attempts, d.right])).toEqual([[0, 0], [2, 1], [1, 1]]);
    expect(a[2].start).toBe(startOfDay(now));
  });
  it('overallAccuracy, recentMistakes, attemptsToday, lastVisit', () => {
    expect(overallAccuracy(withAttempts([]))).toBeNull();
    const s = withAttempts([att(1, false, 'm', 'a'), att(2, true), att(3, false, 'm', 'b'), att(4, false, 'm', 'c')]);
    expect(overallAccuracy(s)).toBe(0.25);
    expect(recentMistakes(s, 2).map((a) => a.topicKey)).toEqual(['c', 'b']);
    expect(recentMistakes(s, 10).length).toBe(3);
    const now = local(2026, 3, 10, 12);
    expect(attemptsToday(withAttempts([att(local(2026, 3, 10, 0, 0), true), att(local(2026, 3, 9, 23, 59), true)]), now)).toBe(1);
    expect(lastVisit(defaultState())).toBeNull();
    const v = recordVisit(recordVisit(defaultState(), 'm', 'topic1', 5), 'n', 'scala:1', 9);
    expect(lastVisit(v)).toEqual({ module: 'n', section: 'scala:1', at: 9 });
  });
});
