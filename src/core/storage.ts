// Persistence. Tauri: invoke('load_state') / invoke('save_state', { json }). Browser: localStorage.
import type { AppState, Attempt, ExamRecord, FocusSession, SrsCard } from './types';

export const STORAGE_KEY = 'studykit-app-state';

export function defaultState(): AppState {
  return {
    version: 1,
    attempts: [],
    cards: {},
    visits: {},
    notes: {},
    pins: [],
    exams: [],
    sessions: [],
    settings: { theme: 'dark', dailyGoal: 20, examMinutes: 30, onboarded: false, focusMinutes: 25, breakMinutes: 5 },
  };
}

export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

const isObj = (x: unknown): x is Record<string, any> => typeof x === 'object' && x !== null && !Array.isArray(x);
const num = (x: unknown, d: number): number => (typeof x === 'number' && Number.isFinite(x) ? x : d);

/** Coerce anything (old/partial/garbage JSON) into a valid AppState, keeping whatever is well-formed. */
export function normalizeState(raw: unknown): AppState {
  const s = defaultState();
  if (!isObj(raw)) return s;
  if (Array.isArray(raw.attempts)) {
    s.attempts = raw.attempts.filter(
      (a: any): a is Attempt => isObj(a) && typeof a.at === 'number' && typeof a.module === 'string' && typeof a.topicKey === 'string' && typeof a.ok === 'boolean',
    ).map((a: Attempt) => ({ ...a, source: a.source === 'review' || a.source === 'exam' ? a.source : 'practice' }));
  }
  if (isObj(raw.cards)) {
    for (const [k, c] of Object.entries(raw.cards)) {
      if (!isObj(c)) continue;
      s.cards[k] = {
        key: k, ease: Math.max(1.3, num(c.ease, 2.5)), interval: num(c.interval, 0), reps: num(c.reps, 0),
        lapses: num(c.lapses, 0), due: num(c.due, 0), last: typeof c.last === 'number' ? c.last : null,
      } satisfies SrsCard;
    }
  }
  if (isObj(raw.visits)) for (const [k, v] of Object.entries(raw.visits)) if (typeof v === 'number') s.visits[k] = v;
  if (isObj(raw.notes)) for (const [k, v] of Object.entries(raw.notes)) if (typeof v === 'string') s.notes[k] = v;
  if (Array.isArray(raw.pins)) s.pins = [...new Set(raw.pins.filter((p: unknown): p is string => typeof p === 'string'))];
  if (Array.isArray(raw.exams)) s.exams = raw.exams.filter((e: any): e is ExamRecord => isObj(e) && typeof e.id === 'string' && typeof e.at === 'number');
  if (Array.isArray(raw.sessions)) {
    s.sessions = raw.sessions.filter((x: any) => isObj(x) && typeof x.id === 'string' && typeof x.at === 'number').map((x: any): FocusSession => ({
      id: x.id, at: x.at, planned: Math.max(1, num(x.planned, 25)), seconds: Math.max(0, num(x.seconds, 0)),
      answered: Math.max(0, num(x.answered, 0)), right: Math.max(0, num(x.right, 0)), completed: x.completed === true,
    }));
  }
  // State saved before the tour existed: anyone who has already used the app does not need it.
  const used = s.attempts.length > 0 || Object.keys(s.visits).length > 0;
  s.settings.onboarded = used;
  if (isObj(raw.settings)) {
    const st = raw.settings;
    if (st.theme === 'light' || st.theme === 'dark') s.settings.theme = st.theme;
    s.settings.dailyGoal = Math.max(1, Math.round(num(st.dailyGoal, s.settings.dailyGoal)));
    s.settings.examMinutes = Math.max(1, Math.round(num(st.examMinutes, s.settings.examMinutes)));
    if (typeof st.onboarded === 'boolean') s.settings.onboarded = st.onboarded;
    s.settings.focusMinutes = Math.min(180, Math.max(1, Math.round(num(st.focusMinutes, s.settings.focusMinutes))));
    s.settings.breakMinutes = Math.min(60, Math.max(1, Math.round(num(st.breakMinutes, s.settings.breakMinutes))));
  }
  return s;
}

async function tauriInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd, args);
}

/** Load state; never throws (falls back to defaultState on any error). */
export async function loadState(): Promise<AppState> {
  try {
    let json: string | null;
    if (isTauri()) json = await tauriInvoke<string>('load_state');
    else json = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    if (!json) return defaultState();
    return normalizeState(JSON.parse(json));
  } catch (e) {
    console.warn('[storage] load failed, using defaults', e);
    return defaultState();
  }
}

/** Save state. In the browser the localStorage write happens synchronously (safe in beforeunload). */
export function saveState(state: AppState): Promise<void> {
  const json = JSON.stringify(state);
  if (isTauri()) return tauriInvoke<void>('save_state', { json });
  try {
    localStorage.setItem(STORAGE_KEY, json);
    return Promise.resolve();
  } catch (e) {
    return Promise.reject(e);
  }
}

export function exportState(state: AppState): string {
  return JSON.stringify(state, null, 2);
}

/** Parse an exported JSON string. Throws on invalid JSON or a non-object. */
export function importState(json: string): AppState {
  const raw = JSON.parse(json);
  if (!isObj(raw)) throw new Error('Not a StudyKit state object');
  return normalizeState(raw);
}

export interface Autosave {
  /** Schedule a save `delayMs` after the last call. */
  schedule(): void;
  /** Save now if something is pending (or `force`). */
  flush(force?: boolean): Promise<void>;
  cancel(): void;
  readonly pending: boolean;
}

/** Debounced autosave. Also flushes on `beforeunload` / `pagehide` when a window exists. */
export function createAutosave(
  getState: () => AppState,
  delayMs = 800,
  save: (s: AppState) => Promise<void> = saveState,
): Autosave {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending = false;
  const run = (): Promise<void> => {
    if (timer) { clearTimeout(timer); timer = null; }
    pending = false;
    return save(getState()).catch((e) => console.error('[storage] save failed', e));
  };
  const api: Autosave = {
    schedule() {
      pending = true;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { void run(); }, delayMs);
    },
    flush(force = false) {
      return pending || force ? run() : Promise.resolve();
    },
    cancel() {
      if (timer) clearTimeout(timer);
      timer = null;
      pending = false;
    },
    get pending() { return pending; },
  };
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    const onLeave = () => { if (pending) void run(); };
    window.addEventListener('beforeunload', onLeave);
    window.addEventListener('pagehide', onLeave);
  }
  return api;
}
