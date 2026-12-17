import { describe, it, expect } from 'vitest';
import { planExam, scoreExam, makeExamRecord, examAttempts, formatClock, remainingMs, isExpired, percent } from '../src/core/exam';
import type { Catalog, CatalogModule, ExamItem, ExamResult } from '../src/core/types';

const mod = (id: string, counts: number[]): CatalogModule => ({
  id, title: id, year: null, file: `modules/${id}.html`, sections: [], tools: [], search: [],
  quizTopics: counts.map((c, i) => ({ key: `t${i}`, label: `T${i}`, count: c })),
});
const catalog: Catalog = { generatedAt: '', modules: [mod('a', [10, 10]), mod('b', [5, 5]), mod('c', [1]), mod('empty', [])] };
const sum = (p: { n: number }[]) => p.reduce((s, e) => s + e.n, 0);

describe('planExam', () => {
  it('sums to n and is proportional', () => {
    const p = planExam(catalog, ['a', 'b'], 30);
    expect(p).toEqual([{ module: 'a', n: 20, weight: 20 }, { module: 'b', n: 10, weight: 10 }]);
  });
  it('largest remainder', () => {
    // weights 20,10,1 (W=31), n=10: quotas 6.45, 3.23, 0.32 → 6,3,0 + 1 leftover to a (0.45) → 7,3,0 → min-1 fix: c takes from a
    const p = planExam(catalog, ['a', 'b', 'c'], 10);
    expect(p.map((e) => e.n)).toEqual([6, 3, 1]);
    expect(sum(p)).toBe(10);
  });
  it('every module ≥ 1 when n allows; sums always n', () => {
    for (let n = 0; n <= 60; n++) {
      const p = planExam(catalog, ['c', 'a', 'b'], n);
      expect(sum(p)).toBe(n);
      if (n >= 3) expect(p.every((e) => e.n >= 1)).toBe(true);
      expect(p.map((e) => e.module)).toEqual(['c', 'a', 'b']);
    }
  });
  it('n smaller than modules: heaviest modules first', () => {
    const p = planExam(catalog, ['c', 'b', 'a'], 2);
    expect(p.map((e) => e.n)).toEqual([0, 1, 1]);
  });
  it('drops unknown, duplicate and generator-less modules', () => {
    expect(planExam(catalog, ['empty', 'zzz', 'b', 'b'], 4)).toEqual([{ module: 'b', n: 4, weight: 10 }]);
    expect(planExam(catalog, ['empty'], 5)).toEqual([]);
    expect(sum(planExam(catalog, ['a'], 0))).toBe(0);
  });
});

describe('scoreExam', () => {
  const items: ExamItem[] = [
    { id: '1', module: 'a', topicKey: 'x', label: 'X', prompt: 'p1', kind: 'text' },
    { id: '2', module: 'a', topicKey: 'x', label: 'X', prompt: 'p2', kind: 'text' },
    { id: '3', module: 'b', topicKey: 'y', label: 'Y', prompt: 'p3', kind: 'choice', choices: ['a', 'b'] },
    { id: '4', module: 'b', topicKey: 'y', label: 'Y', prompt: 'p4', kind: 'text' },
  ];
  const results: ExamResult[] = [
    { id: '1', ok: true, answer: 'A', explain: 'e', given: 'A' },
    { id: '2', ok: false, answer: 'B', explain: 'e', given: 'C' },
    { id: '3', ok: true, answer: 'a', explain: 'e', given: 'a' },
  ];
  it('aggregates byTopic, unanswered counts wrong', () => {
    const s = scoreExam(items, results);
    expect(s).toEqual({ total: 4, right: 2, byTopic: { 'a:x': { right: 1, total: 2 }, 'b:y': { right: 1, total: 2 } } });
    const rec = makeExamRecord({ id: 'e1', at: 5, minutes: 30, modules: ['a', 'b'] }, s);
    expect(rec).toMatchObject({ id: 'e1', total: 4, right: 2, minutes: 30 });
    expect(percent(2, 4)).toBe(50);
    expect(percent(0, 0)).toBe(0);
  });
  it('examAttempts', () => {
    const a = examAttempts(items, results, 99);
    expect(a.length).toBe(4);
    expect(a.every((x) => x.source === 'exam' && x.at === 99)).toBe(true);
    expect(a[3]).toMatchObject({ ok: false, given: '' });
  });
});

describe('timer', () => {
  it('formatClock', () => {
    expect(formatClock(0)).toBe('00:00');
    expect(formatClock(-5000)).toBe('00:00');
    expect(formatClock(1)).toBe('00:01');
    expect(formatClock(59_001)).toBe('01:00');
    expect(formatClock(5 * 60_000)).toBe('05:00');
    expect(formatClock(3_600_000)).toBe('1:00:00');
    expect(formatClock(3_725_000)).toBe('1:02:05');
    expect(formatClock(NaN)).toBe('00:00');
  });
  it('remaining / expired', () => {
    expect(remainingMs(0, 1, 30_000)).toBe(30_000);
    expect(remainingMs(0, 1, 90_000)).toBe(0);
    expect(isExpired(0, 1, 59_999)).toBe(false);
    expect(isExpired(0, 1, 60_000)).toBe(true);
  });
});
