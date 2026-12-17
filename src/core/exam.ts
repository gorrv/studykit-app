// Exam planning, scoring and timer helpers.
import type { Attempt, Catalog, ExamItem, ExamRecord, ExamResult } from './types';
import { cardKey } from './types';

export interface ExamPlanEntry {
  module: string;
  n: number;      // questions to request from this module
  weight: number; // number of quiz generators in the module
}

/**
 * Distribute n questions over the chosen modules proportionally to their quiz generator counts
 * (sum of quizTopics[].count), using the largest-remainder method. If n ≥ number of eligible modules, every
 * module gets at least 1 (taken from the module with the most questions). Modules that are unknown or have no
 * generators are dropped. Output keeps the order of `modules`; entries sum to n (or 0 if nothing is eligible).
 * Ties for remainders go to the larger weight, then the earlier module.
 */
export function planExam(catalog: Catalog, modules: string[], n: number): ExamPlanEntry[] {
  const seen = new Set<string>();
  const entries: ExamPlanEntry[] = [];
  for (const id of modules) {
    if (seen.has(id)) continue;
    seen.add(id);
    const m = catalog.modules.find((x) => x.id === id);
    if (!m) continue;
    const weight = m.quizTopics.reduce((s, t) => s + Math.max(0, t.count), 0);
    if (weight > 0) entries.push({ module: id, n: 0, weight });
  }
  n = Math.max(0, Math.floor(n));
  if (!entries.length || n === 0) return entries;
  const W = entries.reduce((s, e) => s + e.weight, 0);
  const quotas = entries.map((e) => (n * e.weight) / W);
  entries.forEach((e, i) => (e.n = Math.floor(quotas[i])));
  let left = n - entries.reduce((s, e) => s + e.n, 0);
  const order = entries
    .map((e, i) => ({ i, r: quotas[i] - e.n, w: e.weight }))
    .sort((a, b) => b.r - a.r || b.w - a.w || a.i - b.i);
  for (let k = 0; left > 0; k++, left--) entries[order[k % order.length].i].n++;
  if (n >= entries.length) {
    for (const e of [...entries].sort((a, b) => b.weight - a.weight)) {
      if (e.n > 0) continue;
      let donor = entries[0];
      for (const d of entries) if (d.n > donor.n || (d.n === donor.n && d.weight > donor.weight)) donor = d;
      donor.n--;
      e.n++;
    }
  }
  return entries;
}

export interface ExamScore {
  total: number;
  right: number;
  byTopic: Record<string, { right: number; total: number }>; // key `${module}:${topicKey}`
}

/** Score results against the items they answer. Items without a result count as wrong (unanswered). */
export function scoreExam(items: ExamItem[], results: ExamResult[]): ExamScore {
  const byId = new Map(results.map((r) => [r.id, r]));
  const byTopic: Record<string, { right: number; total: number }> = {};
  let right = 0;
  for (const it of items) {
    const ok = byId.get(it.id)?.ok === true;
    const k = cardKey(it.module, it.topicKey);
    const t = (byTopic[k] ??= { right: 0, total: 0 });
    t.total++;
    if (ok) { t.right++; right++; }
  }
  return { total: items.length, right, byTopic };
}

export function makeExamRecord(meta: { id: string; at: number; minutes: number; modules: string[] }, score: ExamScore): ExamRecord {
  return { id: meta.id, at: meta.at, minutes: meta.minutes, modules: [...meta.modules], total: score.total, right: score.right, byTopic: score.byTopic };
}

/** Attempts (source 'exam') for every item, for recordAttempt. Unanswered items become wrong with given ''. */
export function examAttempts(items: ExamItem[], results: ExamResult[], at: number): Attempt[] {
  const byId = new Map(results.map((r) => [r.id, r]));
  return items.map((it) => {
    const r = byId.get(it.id);
    return { at, module: it.module, topicKey: it.topicKey, ok: r?.ok === true, prompt: it.prompt, given: r?.given ?? '', answer: r?.answer, explain: r?.explain, source: 'exam' as const };
  });
}

/** Percentage 0..100 rounded to an integer (0 when total is 0). */
export function percent(right: number, total: number): number {
  return total ? Math.round((100 * right) / total) : 0;
}

// ---------------------------------------------------------------- timer

/** Countdown clock: ceil to whole seconds, never negative. 'MM:SS', or 'H:MM:SS' from one hour. */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil((Number.isFinite(ms) ? ms : 0) / 1000));
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${String(m).padStart(2, '0')}:${ss}`;
}

export function examDeadline(startedAt: number, minutes: number): number {
  return startedAt + minutes * 60_000;
}

export function remainingMs(startedAt: number, minutes: number, now: number): number {
  return Math.max(0, examDeadline(startedAt, minutes) - now);
}

export function isExpired(startedAt: number, minutes: number, now: number): boolean {
  return now >= examDeadline(startedAt, minutes);
}

/** Simple unique-enough id for exams / requests (not crypto). */
export function makeId(prefix = 'x', now: number = Date.now()): string {
  return `${prefix}-${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
