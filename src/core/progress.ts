// Progress reducers (immutable: they always return a new state object and never mutate inputs) and stats.
import type { AppState, Attempt, Catalog, ExamRecord, FocusSession, Settings } from './types';
import { cardKey, sectionKey } from './types';
import { DAY_MS, grade, newCard } from './srs';

/** Hard cap on stored attempts (oldest dropped) so the state file stays small. */
export const MAX_ATTEMPTS = 20_000;

export interface RecordAttemptOptions {
  /** Also grade the SRS card for `${module}:${topicKey}` (creating it if needed). Default false. */
  srs?: boolean;
}

export function recordAttempt(state: AppState, a: Attempt, opts: RecordAttemptOptions = {}): AppState {
  const attempts = state.attempts.length >= MAX_ATTEMPTS
    ? [...state.attempts.slice(state.attempts.length - MAX_ATTEMPTS + 1), a]
    : [...state.attempts, a];
  let cards = state.cards;
  if (opts.srs) {
    const key = cardKey(a.module, a.topicKey);
    cards = { ...cards, [key]: grade(cards[key] ?? newCard(key, a.at), a.ok, a.at) };
  }
  return { ...state, attempts, cards };
}

export function recordVisit(state: AppState, module: string, section: string, now: number): AppState {
  return { ...state, visits: { ...state.visits, [sectionKey(module, section)]: now } };
}

/** Empty / whitespace-only text deletes the note. */
export function setNote(state: AppState, module: string, section: string, text: string): AppState {
  const key = sectionKey(module, section);
  const notes = { ...state.notes };
  if (text.trim() === '') delete notes[key];
  else notes[key] = text;
  return { ...state, notes };
}

export function togglePin(state: AppState, module: string, section: string): AppState {
  const key = sectionKey(module, section);
  const pins = state.pins.includes(key) ? state.pins.filter((p) => p !== key) : [...state.pins, key];
  return { ...state, pins };
}

export function isPinned(state: AppState, module: string, section: string): boolean {
  return state.pins.includes(sectionKey(module, section));
}

export function recordExam(state: AppState, rec: ExamRecord): AppState {
  return { ...state, exams: [...state.exams, rec] };
}

/** Keep at most this many focus sessions (oldest dropped). */
export const MAX_SESSIONS = 2000;

export function recordFocusSession(state: AppState, f: FocusSession): AppState {
  const sessions = [...state.sessions, f];
  return { ...state, sessions: sessions.length > MAX_SESSIONS ? sessions.slice(sessions.length - MAX_SESSIONS) : sessions };
}

export function updateSettings(state: AppState, patch: Partial<Settings>): AppState {
  return { ...state, settings: { ...state.settings, ...patch } };
}

// ---------------------------------------------------------------- stats

export interface ModuleStats {
  module: string;
  visitedSections: number;
  totalSections: number;
  attempts: number;
  right: number;
  accuracy: number | null; // 0..1, null when no attempts
  dueCount: number;
}

export function moduleStats(state: AppState, catalog: Catalog, now: number = Date.now()): ModuleStats[] {
  const per = new Map<string, { attempts: number; right: number }>();
  for (const a of state.attempts) {
    const s = per.get(a.module) ?? { attempts: 0, right: 0 };
    s.attempts++;
    if (a.ok) s.right++;
    per.set(a.module, s);
  }
  const due = new Map<string, number>();
  for (const c of Object.values(state.cards)) {
    if (c.due > now) continue;
    const m = c.key.slice(0, c.key.indexOf(':'));
    due.set(m, (due.get(m) ?? 0) + 1);
  }
  return catalog.modules.map((m) => {
    const s = per.get(m.id) ?? { attempts: 0, right: 0 };
    return {
      module: m.id,
      visitedSections: m.sections.filter((sec) => state.visits[sectionKey(m.id, sec.id)] !== undefined).length,
      totalSections: m.sections.length,
      attempts: s.attempts,
      right: s.right,
      accuracy: s.attempts ? s.right / s.attempts : null,
      dueCount: due.get(m.id) ?? 0,
    };
  });
}

/** Local-time day key 'YYYY-MM-DD'. */
export function dayKey(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Epoch ms of local midnight starting the day containing t (DST safe). */
export function startOfDay(t: number): number {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Local midnight `n` calendar days after the day containing t (n may be negative). */
export function addDays(t: number, n: number): number {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime();
}

/**
 * Consecutive local calendar days with ≥1 attempt, ending today. If there is no attempt today yet, the streak
 * still counts back from yesterday (it is only broken once a whole day passes without practice).
 */
export function streak(state: Pick<AppState, 'attempts'>, now: number): number {
  const days = new Set(state.attempts.map((a) => dayKey(a.at)));
  let cursor = startOfDay(now);
  if (!days.has(dayKey(cursor))) cursor = addDays(cursor, -1);
  let n = 0;
  while (days.has(dayKey(cursor))) {
    n++;
    cursor = addDays(cursor, -1);
  }
  return n;
}

export interface TopicStat {
  key: string; // `${module}:${topicKey}`
  module: string;
  topicKey: string;
  attempts: number;
  right: number;
  accuracy: number;
  lastAt: number;
}

export function topicStats(state: Pick<AppState, 'attempts'>): TopicStat[] {
  const m = new Map<string, TopicStat>();
  for (const a of state.attempts) {
    const key = cardKey(a.module, a.topicKey);
    let s = m.get(key);
    if (!s) { s = { key, module: a.module, topicKey: a.topicKey, attempts: 0, right: 0, accuracy: 0, lastAt: 0 }; m.set(key, s); }
    s.attempts++;
    if (a.ok) s.right++;
    if (a.at > s.lastAt) s.lastAt = a.at;
  }
  for (const s of m.values()) s.accuracy = s.right / s.attempts;
  return [...m.values()];
}

export interface WeakTopicOptions {
  minAttempts?: number; // default 3
  maxAccuracy?: number; // only topics with accuracy strictly below this; default 0.8
}

/** Lowest-accuracy topics with ≥ minAttempts attempts and accuracy < maxAccuracy. Ties: more attempts, then most recent. */
export function weakTopics(state: Pick<AppState, 'attempts'>, n: number, opts: WeakTopicOptions = {}): TopicStat[] {
  const minAttempts = opts.minAttempts ?? 3;
  const maxAccuracy = opts.maxAccuracy ?? 0.8;
  return topicStats(state)
    .filter((s) => s.attempts >= minAttempts && s.accuracy < maxAccuracy)
    .sort((a, b) => a.accuracy - b.accuracy || b.attempts - a.attempts || b.lastAt - a.lastAt)
    .slice(0, Math.max(0, n));
}

export interface DayActivity { day: string; start: number; attempts: number; right: number; }

/** `days` entries, oldest first, the last one being today (local time). */
export function activityByDay(state: Pick<AppState, 'attempts'>, days: number, now: number): DayActivity[] {
  const today = startOfDay(now);
  const out: DayActivity[] = [];
  const idx = new Map<string, DayActivity>();
  for (let i = days - 1; i >= 0; i--) {
    const start = addDays(today, -i);
    const d = { day: dayKey(start), start, attempts: 0, right: 0 };
    out.push(d);
    idx.set(d.day, d);
  }
  for (const a of state.attempts) {
    const d = idx.get(dayKey(a.at));
    if (d) { d.attempts++; if (a.ok) d.right++; }
  }
  return out;
}

/** Fraction right over all attempts, null if none. */
export function overallAccuracy(state: Pick<AppState, 'attempts'>): number | null {
  if (!state.attempts.length) return null;
  let r = 0;
  for (const a of state.attempts) if (a.ok) r++;
  return r / state.attempts.length;
}

/** The n most recent wrong attempts, newest first. */
export function recentMistakes(state: Pick<AppState, 'attempts'>, n: number): Attempt[] {
  const out: Attempt[] = [];
  for (let i = state.attempts.length - 1; i >= 0 && out.length < n; i--) if (!state.attempts[i].ok) out.push(state.attempts[i]);
  return out;
}

/** Attempts made today (local day of `now`). */
export function attemptsToday(state: Pick<AppState, 'attempts'>, now: number): number {
  const start = startOfDay(now), end = addDays(now, 1);
  let n = 0;
  for (const a of state.attempts) if (a.at >= start && a.at < end) n++;
  return n;
}

/** Most recently visited section, or null. */
export function lastVisit(state: Pick<AppState, 'visits'>): { module: string; section: string; at: number } | null {
  let best: { module: string; section: string; at: number } | null = null;
  for (const [k, at] of Object.entries(state.visits)) {
    if (!best || at > best.at) {
      const i = k.indexOf(':');
      best = { module: k.slice(0, i), section: k.slice(i + 1), at };
    }
  }
  return best;
}

