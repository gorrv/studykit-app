// Statistics and milestones for the Statistics page and the celebration feedback. Pure, no DOM.
import type { AppState, Catalog, FocusSession, SrsCard } from './types';
import { cardKey } from './types';
import { activityByDay, addDays, attemptsToday, startOfDay, streak } from './progress';

// ---------------------------------------------------------------- accuracy over time

export interface AccuracyPoint {
  start: number;          // local midnight
  attempts: number;
  right: number;
  /** Accuracy over the `window` days ending on this day (0..1), null when there were no attempts in it. */
  rolling: number | null;
}

/**
 * One point per day for the last `days` days (oldest first). `rolling` smooths over a trailing window so a single
 * bad day does not dominate the line.
 */
export function accuracyOverTime(state: Pick<AppState, 'attempts'>, days: number, now: number, window = 7): AccuracyPoint[] {
  const all = activityByDay(state, days + window - 1, now);
  const out: AccuracyPoint[] = [];
  for (let i = window - 1; i < all.length; i++) {
    let a = 0, r = 0;
    for (let j = i - window + 1; j <= i; j++) { a += all[j].attempts; r += all[j].right; }
    out.push({ start: all[i].start, attempts: all[i].attempts, right: all[i].right, rolling: a ? r / a : null });
  }
  return out;
}

// ---------------------------------------------------------------- time of day

/** Attempts by weekday (Monday = 0) × hour (0..23), local time, over the last `days` days (all time if omitted). */
export function hourHeatmap(state: Pick<AppState, 'attempts'>, now: number, days?: number): number[][] {
  const grid = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  const from = days === undefined ? -Infinity : addDays(startOfDay(now), -(days - 1));
  for (const a of state.attempts) {
    if (a.at < from || a.at > now) continue;
    const d = new Date(a.at);
    grid[(d.getDay() + 6) % 7][d.getHours()]++;
  }
  return grid;
}

/** The hour (0..23) with the most attempts, or null without data. Ties: the earlier hour. */
export function bestHour(grid: number[][]): number | null {
  const byHour = new Array<number>(24).fill(0);
  for (const row of grid) row.forEach((v, h) => { byHour[h] += v; });
  let best = -1, max = 0;
  byHour.forEach((v, h) => { if (v > max) { max = v; best = h; } });
  return best < 0 ? null : best;
}

// ---------------------------------------------------------------- SRS maturity

export type Maturity = 'new' | 'learning' | 'young' | 'mature';
/** Anki's threshold: a card is mature once its interval reaches 21 days. */
export const MATURE_DAYS = 21;

export function cardMaturity(card: SrsCard | undefined | null): Maturity {
  if (!card || card.last === null) return 'new';
  if (card.reps < 2) return 'learning';
  return card.interval >= MATURE_DAYS ? 'mature' : 'young';
}

export type MaturityCounts = Record<Maturity, number> & { total: number };

/** Maturity of every quiz topic in the catalog (topics without a card count as new). */
export function maturityDistribution(state: Pick<AppState, 'cards'>, catalog: Catalog, module?: string): MaturityCounts {
  const out: MaturityCounts = { new: 0, learning: 0, young: 0, mature: 0, total: 0 };
  for (const m of catalog.modules) {
    if (module && m.id !== module) continue;
    for (const t of m.quizTopics) {
      out[cardMaturity(state.cards[cardKey(m.id, t.key)])]++;
      out.total++;
    }
  }
  return out;
}

// ---------------------------------------------------------------- milestones & feedback

export const STREAK_MILESTONES = [3, 7, 14, 30, 50, 100, 200, 365] as const;

/** The largest streak milestone m with prev < m ≤ next, or null. */
export function crossedStreakMilestone(prev: number, next: number): number | null {
  let hit: number | null = null;
  for (const m of STREAK_MILESTONES) if (prev < m && m <= next) hit = m;
  return hit;
}

export type Celebration = { kind: 'goal'; goal: number } | { kind: 'streak'; days: number };

/** What changed between two states worth celebrating (daily goal reached, a streak milestone). */
export function celebrations(prev: AppState, next: AppState, now: number): Celebration[] {
  const out: Celebration[] = [];
  const goal = next.settings.dailyGoal;
  if (attemptsToday(prev, now) < goal && attemptsToday(next, now) >= goal) out.push({ kind: 'goal', goal });
  const m = crossedStreakMilestone(streak(prev, now), streak(next, now));
  if (m !== null) out.push({ kind: 'streak', days: m });
  return out;
}

/** Trailing run of right answers. */
export function rightRun(oks: readonly boolean[]): number {
  let n = 0;
  for (let i = oks.length - 1; i >= 0 && oks[i]; i--) n++;
  return n;
}

/** A short cheer for a run of right answers at 3, 5, 10 and every 10 after; null otherwise. */
export function comboMessage(run: number): string | null {
  if (run === 3) return '3 in a row';
  if (run === 5) return '5 in a row — on fire';
  if (run >= 10 && run % 10 === 0) return `${run} in a row — unstoppable`;
  return null;
}

// ---------------------------------------------------------------- focus sessions

export interface FocusTotals { count: number; minutes: number; weekMinutes: number; answered: number; right: number; completed: number; }

export function focusTotals(sessions: readonly FocusSession[], now: number): FocusTotals {
  const weekStart = addDays(startOfDay(now), -6);
  const t: FocusTotals = { count: 0, minutes: 0, weekMinutes: 0, answered: 0, right: 0, completed: 0 };
  for (const s of sessions) {
    t.count++;
    t.minutes += s.seconds / 60;
    if (s.at >= weekStart) t.weekMinutes += s.seconds / 60;
    t.answered += s.answered;
    t.right += s.right;
    if (s.completed) t.completed++;
  }
  t.minutes = Math.round(t.minutes);
  t.weekMinutes = Math.round(t.weekMinutes);
  return t;
}

/** Attempts in [from, to] (inclusive). */
export function attemptsBetween(state: Pick<AppState, 'attempts'>, from: number, to: number): { answered: number; right: number } {
  let answered = 0, right = 0;
  for (const a of state.attempts) if (a.at >= from && a.at <= to) { answered++; if (a.ok) right++; }
  return { answered, right };
}
