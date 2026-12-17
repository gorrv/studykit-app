import { describe, expect, it } from 'vitest';
import {
  accuracyOverTime, attemptsBetween, bestHour, cardMaturity, celebrations, comboMessage, crossedStreakMilestone, DAY_MS, defaultState,
  focusTotals, hourHeatmap, maturityDistribution, MAX_SESSIONS, recordFocusSession, rightRun, type Attempt, type Catalog, type FocusSession, type SrsCard,
} from '../src/core';

const NOW = new Date(2026, 5, 15, 12, 0, 0).getTime(); // a Monday
const att = (at: number, ok = true, extra: Partial<Attempt> = {}): Attempt => ({ at, module: 'a', topicKey: 't', ok, source: 'practice', ...extra });
const card = (o: Partial<SrsCard>): SrsCard => ({ key: 'a:t', ease: 2.5, interval: 1, reps: 1, lapses: 0, due: NOW, last: NOW - DAY_MS, ...o });

describe('accuracyOverTime', () => {
  it('gives one point per day with a trailing-window rolling accuracy', () => {
    const s = { attempts: [att(NOW - 2 * DAY_MS, true), att(NOW - 2 * DAY_MS, false), att(NOW, true), att(NOW, true)] };
    const pts = accuracyOverTime(s, 5, NOW, 3);
    expect(pts.length).toBe(5);
    expect(pts[4]).toMatchObject({ attempts: 2, right: 2 });
    expect(pts[4].rolling).toBeCloseTo(3 / 4); // days -2..0
    expect(pts[2].rolling).toBeCloseTo(1 / 2); // only day -2
    expect(pts[0].rolling).toBeNull();
    expect(pts[4].start).toBeLessThanOrEqual(NOW);
  });
  it('a window of 1 is plain daily accuracy', () => {
    const pts = accuracyOverTime({ attempts: [att(NOW - DAY_MS, false), att(NOW, true)] }, 2, NOW, 1);
    expect(pts.map((p) => p.rolling)).toEqual([0, 1]);
  });
});

describe('hourHeatmap / bestHour', () => {
  it('buckets by local weekday (Monday first) and hour, honouring the range', () => {
    const mon9 = new Date(2026, 5, 15, 9, 30).getTime();
    const sun22 = new Date(2026, 5, 14, 22, 5).getTime();
    const old = new Date(2026, 0, 1, 9).getTime();
    const g = hourHeatmap({ attempts: [att(mon9), att(mon9), att(sun22), att(old)] }, NOW, 30);
    expect(g.length).toBe(7);
    expect(g[0].length).toBe(24);
    expect(g[0][9]).toBe(2);
    expect(g[6][22]).toBe(1);
    expect(g.flat().reduce((a, b) => a + b, 0)).toBe(3);
    expect(hourHeatmap({ attempts: [att(old)] }, NOW).flat().reduce((a, b) => a + b, 0)).toBe(1);
    expect(bestHour(g)).toBe(9);
    expect(bestHour(hourHeatmap({ attempts: [] }, NOW))).toBeNull();
  });
});

describe('SRS maturity', () => {
  it('classifies cards like Anki (21-day mature threshold)', () => {
    expect(cardMaturity(undefined)).toBe('new');
    expect(cardMaturity(card({ last: null }))).toBe('new');
    expect(cardMaturity(card({ reps: 0, lapses: 1 }))).toBe('learning');
    expect(cardMaturity(card({ reps: 1 }))).toBe('learning');
    expect(cardMaturity(card({ reps: 2, interval: 6 }))).toBe('young');
    expect(cardMaturity(card({ reps: 3, interval: 20 }))).toBe('young');
    expect(cardMaturity(card({ reps: 4, interval: 21 }))).toBe('mature');
  });
  it('counts every catalog topic, ignoring cards for topics no longer in the catalog', () => {
    const cat: Catalog = { generatedAt: '', modules: [
      { id: 'a', title: 'A', year: null, file: '', sections: [], tools: [], search: [], quizTopics: [{ key: 't', label: 'T', count: 1 }, { key: 'u', label: 'U', count: 1 }, { key: 'v', label: 'V', count: 1 }] },
      { id: 'b', title: 'B', year: null, file: '', sections: [], tools: [], search: [], quizTopics: [{ key: 'x', label: 'X', count: 1 }] },
    ] };
    const cards = { 'a:t': card({}), 'a:u': card({ key: 'a:u', reps: 5, interval: 40 }), 'gone:z': card({ key: 'gone:z', reps: 5, interval: 40 }) };
    expect(maturityDistribution({ cards }, cat)).toEqual({ new: 2, learning: 1, young: 0, mature: 1, total: 4 });
    expect(maturityDistribution({ cards }, cat, 'b')).toEqual({ new: 1, learning: 0, young: 0, mature: 0, total: 1 });
  });
});

describe('milestones and combos', () => {
  it('crossedStreakMilestone returns the largest milestone crossed', () => {
    expect(crossedStreakMilestone(2, 3)).toBe(3);
    expect(crossedStreakMilestone(3, 4)).toBeNull();
    expect(crossedStreakMilestone(6, 7)).toBe(7);
    expect(crossedStreakMilestone(0, 30)).toBe(30);
    expect(crossedStreakMilestone(5, 5)).toBeNull();
  });
  it('celebrations: daily goal crossing and streak milestones', () => {
    const prev = defaultState();
    prev.settings.dailyGoal = 2;
    prev.attempts = [att(NOW - 2 * DAY_MS), att(NOW - DAY_MS), att(NOW - 60_000)];
    const next = { ...prev, attempts: [...prev.attempts, att(NOW)] };
    expect(celebrations(prev, next, NOW)).toEqual([{ kind: 'goal', goal: 2 }]);
    // the first answer today extends a 2-day streak to 3
    const p2 = { ...prev, attempts: prev.attempts.slice(0, 2) };
    const n2 = { ...p2, attempts: [...p2.attempts, att(NOW)] };
    expect(celebrations(p2, n2, NOW)).toEqual([{ kind: 'streak', days: 3 }]);
    expect(celebrations(next, next, NOW)).toEqual([]);
  });
  it('rightRun / comboMessage', () => {
    expect(rightRun([])).toBe(0);
    expect(rightRun([true, false, true, true])).toBe(2);
    expect(comboMessage(2)).toBeNull();
    expect(comboMessage(3)).toContain('3 in a row');
    expect(comboMessage(5)).toContain('5 in a row');
    expect(comboMessage(7)).toBeNull();
    expect(comboMessage(20)).toContain('20 in a row');
  });
});

describe('focus sessions', () => {
  const f = (o: Partial<FocusSession>): FocusSession => ({ id: 'f', at: NOW, planned: 25, seconds: 1500, answered: 10, right: 8, completed: true, ...o });
  it('focusTotals sums minutes, this week and answers', () => {
    const t = focusTotals([f({}), f({ at: NOW - 10 * DAY_MS, seconds: 600, completed: false, answered: 2, right: 1 })], NOW);
    expect(t).toEqual({ count: 2, minutes: 35, weekMinutes: 25, answered: 12, right: 9, completed: 1 });
    expect(focusTotals([], NOW).minutes).toBe(0);
  });
  it('attemptsBetween is inclusive', () => {
    const s = { attempts: [att(10, true), att(20, false), att(30, true)] };
    expect(attemptsBetween(s, 10, 20)).toEqual({ answered: 2, right: 1 });
    expect(attemptsBetween(s, 31, 40)).toEqual({ answered: 0, right: 0 });
  });
  it('recordFocusSession appends immutably and caps the list', () => {
    const s = defaultState();
    const n = recordFocusSession(s, f({}));
    expect(s.sessions.length).toBe(0);
    expect(n.sessions.length).toBe(1);
    const big = { ...s, sessions: Array.from({ length: MAX_SESSIONS }, (_, i) => f({ id: String(i) })) };
    const m = recordFocusSession(big, f({ id: 'new' }));
    expect(m.sessions.length).toBe(MAX_SESSIONS);
    expect(m.sessions[m.sessions.length - 1].id).toBe('new');
    expect(m.sessions[0].id).toBe('1');
  });
});
