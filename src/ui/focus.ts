// Focus (Pomodoro) controller: owns the running timer for the whole app, so it keeps going while the user studies
// in the Library or Review. It updates the pill in the nav rail every second, records finished sessions in the
// state and tells listeners (the Focus view) when something changes.
import type { App } from './app';
import type { FocusSession, FocusTimer } from '../core';
import {
  advance, attemptsBetween, focusedMs, formatTimer, isRunning, makeId, pauseTimer, phaseElapsed, phaseProgress, phaseRemaining,
  recordFocusSession, resumeTimer, skipPhase, startFocus,
} from '../core';

export interface FocusSummary extends FocusSession {}

/** Sessions shorter than this are not worth recording when stopped early. */
export const MIN_RECORD_SECONDS = 60;

export class FocusController {
  timer: FocusTimer | null = null;
  /** Start of the current focus phase (for counting answers). */
  phaseStart = 0;
  /** The most recently finished session (shown as a summary). */
  summary: FocusSummary | null = null;
  private interval: ReturnType<typeof setInterval> | null = null;
  private listeners = new Set<() => void>();

  constructor(private app: App) {}

  get active(): boolean { return this.timer !== null; }

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    this.renderPill();
    for (const fn of [...this.listeners]) { try { fn(); } catch (e) { console.error('[focus]', e); } }
  }

  start(): void {
    const st = this.app.state.settings;
    const now = this.app.now();
    this.timer = startFocus(st.focusMinutes, st.breakMinutes, now);
    this.phaseStart = now;
    this.summary = null;
    this.ensureInterval();
    this.emit();
  }

  toggle(): void {
    if (!this.timer) { this.start(); return; }
    const now = this.app.now();
    if (isRunning(this.timer)) this.timer = pauseTimer(this.timer, now);
    else {
      if (this.timer.phase === 'focus' && phaseElapsed(this.timer, now) === 0) this.phaseStart = now;
      this.timer = resumeTimer(this.timer, now);
    }
    this.emit();
  }

  /** Skip to the next phase (ends a focus phase early, or the break). */
  skip(): void {
    if (!this.timer) return;
    const now = this.app.now();
    const wasFocus = this.timer.phase === 'focus';
    const elapsed = phaseElapsed(this.timer, now);
    const r = skipPhase(this.timer, now);
    this.timer = r.timer;
    if (wasFocus) this.finishPhase(now, Math.round(elapsed / 1000), false);
    else if (r.event === 'break-done') this.app.toast('Break over — ready when you are', 'info');
    this.emit();
  }

  /** Stop the session. A focus phase that ran at least a minute is recorded as stopped early. */
  stop(): void {
    if (!this.timer) return;
    const now = this.app.now();
    if (this.timer.phase === 'focus') {
      const secs = Math.round(phaseElapsed(this.timer, now) / 1000);
      if (secs >= MIN_RECORD_SECONDS) this.finishPhase(now, secs, false);
    }
    this.timer = null;
    this.clearInterval();
    this.emit();
  }

  /** Advance the clock; called every second while a timer exists (and by tests). */
  tick(): void {
    if (!this.timer) return;
    const now = this.app.now();
    const before = this.timer;
    const r = advance(before, now);
    this.timer = r.timer;
    if (r.event === 'focus-done') {
      this.finishPhase(now, Math.round(before.focusMs / 1000), true);
      this.app.toast(`Focus session done — enjoy a ${this.app.state.settings.breakMinutes}-minute break`, 'ok', 5000);
      chime();
    } else if (r.event === 'break-done') {
      this.app.toast('Break over — start the next focus session when ready', 'info', 5000);
      chime();
    }
    this.emit();
  }

  private finishPhase(now: number, seconds: number, completed: boolean): void {
    const t = this.timer!;
    const { answered, right } = attemptsBetween(this.app.state, this.phaseStart, now);
    const rec: FocusSession = {
      id: makeId('f', now), at: this.phaseStart, planned: Math.round(t.focusMs / 60_000), seconds, answered, right, completed,
    };
    this.summary = rec;
    this.phaseStart = now;
    this.app.commit((s) => recordFocusSession(s, rec));
  }

  /** Live numbers for the view. */
  snapshot(): { phase: 'focus' | 'break'; running: boolean; remaining: number; progress: number; focusedMs: number; answered: number; right: number; cycles: number } | null {
    const t = this.timer;
    if (!t) return null;
    const now = this.app.now();
    const a = t.phase === 'focus' ? attemptsBetween(this.app.state, this.phaseStart, now) : { answered: 0, right: 0 };
    return { phase: t.phase, running: isRunning(t), remaining: phaseRemaining(t, now), progress: phaseProgress(t, now), focusedMs: focusedMs(t, now), cycles: t.cycles, ...a };
  }

  private ensureInterval(): void {
    if (this.interval || typeof setInterval !== 'function') return;
    this.interval = setInterval(() => this.tick(), 1000);
  }

  private clearInterval(): void {
    if (this.interval) clearInterval(this.interval);
    this.interval = null;
  }

  renderPill(): void {
    const pill = this.app.root.querySelector<HTMLElement>('.focus-pill');
    if (!pill) return;
    const snap = this.snapshot();
    if (!snap) { pill.hidden = true; return; }
    pill.hidden = false;
    pill.dataset.phase = snap.phase;
    pill.classList.toggle('paused', !snap.running);
    const label = pill.querySelector('.focus-pill-time');
    if (label) label.textContent = formatTimer(snap.remaining);
    pill.style.setProperty('--p', String(snap.progress));
    pill.title = `${snap.phase === 'focus' ? 'Focus' : 'Break'} · ${formatTimer(snap.remaining)} left${snap.running ? '' : ' (paused)'}`;
  }

  destroy(): void {
    this.clearInterval();
    this.listeners.clear();
  }
}

/** A soft two-note chime (Web Audio). Silent where audio is unavailable. */
function chime(): void {
  try {
    const AC = (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
      ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    [660, 880].forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = f;
      const t0 = ctx.currentTime + i * 0.18;
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(0.08, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.6);
      o.connect(g).connect(ctx.destination);
      o.start(t0); o.stop(t0 + 0.65);
    });
    setTimeout(() => { void ctx.close?.(); }, 1200);
  } catch { /* no audio */ }
}
