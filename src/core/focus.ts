// Focus (Pomodoro) timer as a pure state machine. Every function takes `now` and returns a new timer; nothing here
// reads a clock or schedules anything, so the UI drives it with a 1 s interval and tests drive it by hand.

export type FocusPhase = 'focus' | 'break';

export interface FocusTimer {
  phase: FocusPhase;
  focusMs: number;
  breakMs: number;
  /** When the whole session started (first focus phase). */
  sessionStart: number;
  /** Elapsed ms in the current phase before the latest resume. */
  banked: number;
  /** Epoch ms of the latest start/resume while running, else null (paused). */
  resumedAt: number | null;
  /** Focused ms in focus phases that have already ended. */
  focusedBefore: number;
  /** Completed focus phases. */
  cycles: number;
}

export const MINUTE_MS = 60_000;

export function startFocus(focusMinutes: number, breakMinutes: number, now: number): FocusTimer {
  return {
    phase: 'focus', focusMs: Math.max(1, focusMinutes) * MINUTE_MS, breakMs: Math.max(1, breakMinutes) * MINUTE_MS,
    sessionStart: now, banked: 0, resumedAt: now, focusedBefore: 0, cycles: 0,
  };
}

export const isRunning = (t: FocusTimer): boolean => t.resumedAt !== null;

export function phaseLength(t: FocusTimer): number {
  return t.phase === 'focus' ? t.focusMs : t.breakMs;
}

export function phaseElapsed(t: FocusTimer, now: number): number {
  return Math.min(phaseLength(t), t.banked + (t.resumedAt !== null ? Math.max(0, now - t.resumedAt) : 0));
}

export function phaseRemaining(t: FocusTimer, now: number): number {
  return Math.max(0, phaseLength(t) - phaseElapsed(t, now));
}

/** 0..1 through the current phase. */
export function phaseProgress(t: FocusTimer, now: number): number {
  return phaseElapsed(t, now) / phaseLength(t);
}

export function pauseTimer(t: FocusTimer, now: number): FocusTimer {
  if (t.resumedAt === null) return t;
  return { ...t, banked: phaseElapsed(t, now), resumedAt: null };
}

export function resumeTimer(t: FocusTimer, now: number): FocusTimer {
  if (t.resumedAt !== null) return t;
  return { ...t, resumedAt: now };
}

/** Total focused ms so far (ended focus phases + the current one if it is a focus phase). */
export function focusedMs(t: FocusTimer, now: number): number {
  return t.focusedBefore + (t.phase === 'focus' ? phaseElapsed(t, now) : 0);
}

export type FocusEvent = 'focus-done' | 'break-done' | null;

/**
 * Move to the next phase if the current one has run out. A finished focus phase starts the break straight away
 * (running); a finished break waits, paused, at the start of the next focus phase so the user chooses when to resume.
 */
export function advance(t: FocusTimer, now: number): { timer: FocusTimer; event: FocusEvent } {
  if (phaseRemaining(t, now) > 0) return { timer: t, event: null };
  if (t.phase === 'focus') {
    const endedAt = t.resumedAt !== null ? t.resumedAt + (t.focusMs - t.banked) : now;
    return {
      timer: { ...t, phase: 'break', banked: 0, resumedAt: Math.min(now, endedAt), focusedBefore: t.focusedBefore + t.focusMs, cycles: t.cycles + 1 },
      event: 'focus-done',
    };
  }
  return { timer: { ...t, phase: 'focus', banked: 0, resumedAt: null }, event: 'break-done' };
}

/** Skip the rest of the current phase. */
export function skipPhase(t: FocusTimer, now: number): { timer: FocusTimer; event: FocusEvent } {
  const elapsed = phaseElapsed(t, now);
  const filled: FocusTimer = { ...t, banked: phaseLength(t), resumedAt: null };
  if (t.phase === 'focus') {
    // count only the time really spent focusing
    return { timer: { ...filled, phase: 'break', banked: 0, resumedAt: now, focusedBefore: t.focusedBefore + elapsed, cycles: t.cycles }, event: null };
  }
  return advance(filled, now);
}

/** mm:ss for a non-negative duration (rounded up to whole seconds so 0:00 only shows at the end). */
export function formatTimer(ms: number): string {
  const s = Math.ceil(Math.max(0, ms) / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
