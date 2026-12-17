import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const invokeMock = vi.fn();
vi.mock('@tauri-apps/api/core', () => ({ invoke: (...a: unknown[]) => invokeMock(...a) }));

import { defaultState, loadState, saveState, createAutosave, normalizeState, importState, exportState, isTauri, STORAGE_KEY } from '../src/core/storage';
import { recordAttempt } from '../src/core/progress';
import { createBus } from '../src/core/bus';
import type { AppState } from '../src/core/types';

beforeEach(() => { localStorage.clear(); invokeMock.mockReset(); });
afterEach(() => { delete (window as any).__TAURI_INTERNALS__; vi.useRealTimers(); });

describe('storage (browser fallback)', () => {
  it('defaults when nothing stored', async () => {
    expect(isTauri()).toBe(false);
    expect(await loadState()).toEqual(defaultState());
  });
  it('round-trips via localStorage', async () => {
    const s = recordAttempt(defaultState(), { at: 1, module: 'm', topicKey: 't', ok: true, source: 'practice' });
    await saveState(s);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).attempts.length).toBe(1);
    expect(await loadState()).toEqual(s);
  });
  it('corrupt JSON falls back to defaults', async () => {
    localStorage.setItem(STORAGE_KEY, '{nope');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await loadState()).toEqual(defaultState());
  });
  it('normalizeState repairs partial / bad data', () => {
    const s = normalizeState({
      attempts: [{ at: 1, module: 'm', topicKey: 't', ok: true }, { bad: true }],
      cards: { 'm:t': { ease: 0.5, interval: 3, reps: 2, lapses: 0, due: 5 } },
      pins: ['a', 'a', 3], settings: { theme: 'light', dailyGoal: -4 }, visits: { x: 'nope', y: 2 },
    });
    expect(s.attempts).toEqual([{ at: 1, module: 'm', topicKey: 't', ok: true, source: 'practice' }]);
    expect(s.cards['m:t']).toEqual({ key: 'm:t', ease: 1.3, interval: 3, reps: 2, lapses: 0, due: 5, last: null });
    expect(s.pins).toEqual(['a']);
    expect(s.settings).toEqual({ theme: 'light', dailyGoal: 1, examMinutes: 30, onboarded: true, focusMinutes: 25, breakMinutes: 5 });
    expect(s.sessions).toEqual([]);
    expect(s.visits).toEqual({ y: 2 });
    expect(normalizeState(null)).toEqual(defaultState());
  });
  it('export / import', () => {
    const s = defaultState();
    expect(importState(exportState(s))).toEqual(s);
    expect(() => importState('[1,2]')).toThrow();
    expect(() => importState('nah')).toThrow();
  });
});

describe('storage (Tauri branch)', () => {
  it('uses invoke when __TAURI_INTERNALS__ exists', async () => {
    (window as any).__TAURI_INTERNALS__ = {};
    expect(isTauri()).toBe(true);
    const stored: AppState = { ...defaultState(), pins: ['m:topic1'] };
    invokeMock.mockResolvedValueOnce(JSON.stringify(stored));
    expect(await loadState()).toEqual(stored);
    expect(invokeMock).toHaveBeenCalledWith('load_state', undefined);
    invokeMock.mockResolvedValueOnce(undefined);
    await saveState(stored);
    expect(invokeMock).toHaveBeenLastCalledWith('save_state', { json: JSON.stringify(stored) });
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });
  it('empty string from Rust means defaults', async () => {
    (window as any).__TAURI_INTERNALS__ = {};
    invokeMock.mockResolvedValueOnce('');
    expect(await loadState()).toEqual(defaultState());
  });
});

describe('createAutosave', () => {
  it('debounces and flushes', async () => {
    vi.useFakeTimers();
    let state = defaultState();
    const save = vi.fn(() => Promise.resolve());
    const a = createAutosave(() => state, 500, save);
    a.schedule(); a.schedule();
    state = { ...state, pins: ['x'] };
    a.schedule();
    expect(a.pending).toBe(true);
    vi.advanceTimersByTime(499);
    expect(save).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(save).toHaveBeenCalledTimes(1);
    expect((save.mock.calls[0] as unknown as [AppState])[0].pins).toEqual(['x']);
    expect(a.pending).toBe(false);
    await a.flush();
    expect(save).toHaveBeenCalledTimes(1);
    a.schedule();
    await a.flush();
    expect(save).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(1000);
    expect(save).toHaveBeenCalledTimes(2);
    a.schedule(); a.cancel();
    vi.advanceTimersByTime(1000);
    expect(save).toHaveBeenCalledTimes(2);
  });
  it('defaults to saveState (localStorage)', async () => {
    const a = createAutosave(() => ({ ...defaultState(), pins: ['p'] }), 10);
    await a.flush(true);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).pins).toEqual(['p']);
  });
});

describe('bus', () => {
  it('on / once / off / emit', () => {
    const b = createBus<{ a: number; b: string }>();
    const seen: unknown[] = [];
    const off = b.on('a', (n) => seen.push(n));
    b.once('b', (s) => seen.push(s));
    b.emit('a', 1); b.emit('b', 'x'); b.emit('b', 'y');
    off();
    b.emit('a', 2);
    expect(seen).toEqual([1, 'x']);
  });
  it('a throwing handler does not stop others', () => {
    const b = createBus<{ a: number }>();
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const got: number[] = [];
    b.on('a', () => { throw new Error('boom'); });
    b.on('a', (n) => got.push(n));
    b.emit('a', 3);
    expect(got).toEqual([3]);
    expect(err).toHaveBeenCalled();
  });
});

describe('state migration (tour, focus sessions)', () => {
  it('old state without the new fields loads with defaults; existing users skip the tour', async () => {
    const { normalizeState: norm, defaultState: def } = await import('../src/core');
    const old = { version: 1, attempts: [{ at: 1, module: 'm', topicKey: 't', ok: true, source: 'review' }], settings: { theme: 'dark', dailyGoal: 10, examMinutes: 20 } };
    const s = norm(old);
    expect(s.sessions).toEqual([]);
    expect(s.settings).toEqual({ theme: 'dark', dailyGoal: 10, examMinutes: 20, onboarded: true, focusMinutes: 25, breakMinutes: 5 });
    // a brand-new user sees the tour
    expect(norm({ settings: { theme: 'light' } }).settings.onboarded).toBe(false);
    expect(def().settings.onboarded).toBe(false);
    // an explicit flag wins
    expect(norm({ ...old, settings: { ...old.settings, onboarded: false } }).settings.onboarded).toBe(false);
  });
  it('repairs focus sessions and clamps focus settings', async () => {
    const { normalizeState: norm } = await import('../src/core');
    const s = norm({
      sessions: [{ id: 'a', at: 5, planned: 25, seconds: 1500, answered: 3, right: 2, completed: true }, { id: 'b', at: 6 }, { nope: 1 }, 'x'],
      settings: { focusMinutes: 0, breakMinutes: 9999 },
    });
    expect(s.sessions).toEqual([
      { id: 'a', at: 5, planned: 25, seconds: 1500, answered: 3, right: 2, completed: true },
      { id: 'b', at: 6, planned: 25, seconds: 0, answered: 0, right: 0, completed: false },
    ]);
    expect(s.settings.focusMinutes).toBe(1);
    expect(s.settings.breakMinutes).toBe(60);
  });
});
