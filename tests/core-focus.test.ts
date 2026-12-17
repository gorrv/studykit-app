import { describe, expect, it } from 'vitest';
import {
  advance, focusedMs, formatTimer, isRunning, MINUTE_MS, pauseTimer, phaseElapsed, phaseProgress, phaseRemaining, resumeTimer, skipPhase, startFocus,
} from '../src/core';

const T0 = 1_000_000;

describe('focus timer', () => {
  it('counts down, pauses and resumes without losing time', () => {
    let t = startFocus(25, 5, T0);
    expect(isRunning(t)).toBe(true);
    expect(phaseRemaining(t, T0)).toBe(25 * MINUTE_MS);
    expect(phaseRemaining(t, T0 + 10 * MINUTE_MS)).toBe(15 * MINUTE_MS);
    t = pauseTimer(t, T0 + 10 * MINUTE_MS);
    expect(isRunning(t)).toBe(false);
    expect(phaseRemaining(t, T0 + 60 * MINUTE_MS)).toBe(15 * MINUTE_MS); // paused: no time passes
    expect(pauseTimer(t, T0 + 99)).toBe(t);
    t = resumeTimer(t, T0 + 60 * MINUTE_MS);
    expect(resumeTimer(t, T0)).toBe(t);
    expect(phaseElapsed(t, T0 + 65 * MINUTE_MS)).toBe(15 * MINUTE_MS);
    expect(phaseProgress(t, T0 + 65 * MINUTE_MS)).toBeCloseTo(0.6);
    expect(focusedMs(t, T0 + 65 * MINUTE_MS)).toBe(15 * MINUTE_MS);
  });

  it('moves focus → break (running) → focus (paused) and counts cycles', () => {
    let t = startFocus(25, 5, T0);
    expect(advance(t, T0 + 24 * MINUTE_MS).event).toBeNull();
    // the tick arrives 3 s late: the break started when the focus phase really ended
    let r = advance(t, T0 + 25 * MINUTE_MS + 3000);
    expect(r.event).toBe('focus-done');
    t = r.timer;
    expect(t.phase).toBe('break');
    expect(t.cycles).toBe(1);
    expect(isRunning(t)).toBe(true);
    expect(phaseRemaining(t, T0 + 25 * MINUTE_MS + 3000)).toBe(5 * MINUTE_MS - 3000);
    expect(focusedMs(t, T0 + 26 * MINUTE_MS)).toBe(25 * MINUTE_MS);
    r = advance(t, T0 + 31 * MINUTE_MS);
    expect(r.event).toBe('break-done');
    t = r.timer;
    expect(t.phase).toBe('focus');
    expect(isRunning(t)).toBe(false);
    expect(phaseRemaining(t, T0 + 99 * MINUTE_MS)).toBe(25 * MINUTE_MS);
  });

  it('skipping a focus phase only counts the time really spent', () => {
    const t = startFocus(25, 5, T0);
    const r = skipPhase(t, T0 + 10 * MINUTE_MS);
    expect(r.timer.phase).toBe('break');
    expect(r.timer.cycles).toBe(0);
    expect(focusedMs(r.timer, T0 + 11 * MINUTE_MS)).toBe(10 * MINUTE_MS);
    const r2 = skipPhase(r.timer, T0 + 11 * MINUTE_MS);
    expect(r2.event).toBe('break-done');
    expect(r2.timer.phase).toBe('focus');
  });

  it('formats mm:ss rounding up', () => {
    expect(formatTimer(25 * MINUTE_MS)).toBe('25:00');
    expect(formatTimer(61_000)).toBe('1:01');
    expect(formatTimer(500)).toBe('0:01');
    expect(formatTimer(0)).toBe('0:00');
    expect(formatTimer(-5)).toBe('0:00');
  });
});
