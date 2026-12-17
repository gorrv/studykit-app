// Tiny typed event emitter.
import type { AppState, Attempt } from './types';

export type Handler<T> = (payload: T) => void;

export interface Bus<E extends Record<string, unknown>> {
  on<K extends keyof E>(type: K, fn: Handler<E[K]>): () => void;
  once<K extends keyof E>(type: K, fn: Handler<E[K]>): () => void;
  off<K extends keyof E>(type: K, fn: Handler<E[K]>): void;
  emit<K extends keyof E>(type: K, payload: E[K]): void;
  clear(): void;
}

export function createBus<E extends Record<string, unknown>>(): Bus<E> {
  const map = new Map<keyof E, Set<Handler<any>>>();
  const bus: Bus<E> = {
    on(type, fn) {
      let s = map.get(type);
      if (!s) map.set(type, (s = new Set()));
      s.add(fn);
      return () => bus.off(type, fn);
    },
    once(type, fn) {
      const off = bus.on(type, (p) => { off(); fn(p); });
      return off;
    },
    off(type, fn) {
      map.get(type)?.delete(fn);
    },
    emit(type, payload) {
      const s = map.get(type);
      if (!s) return;
      for (const fn of [...s]) {
        try { fn(payload); } catch (e) { console.error('[bus]', String(type), e); }
      }
    },
    clear() { map.clear(); },
  };
  return bus;
}

/** Suggested app-wide events; the UI may use its own map with createBus. */
export interface AppEvents extends Record<string, unknown> {
  state: AppState;                                  // state replaced (after any reducer)
  attempt: Attempt;                                 // a quiz attempt was recorded
  navigate: string;                                 // hash route requested
  toast: { text: string; kind?: 'info' | 'ok' | 'error' };
  theme: 'dark' | 'light';
}

export const bus: Bus<AppEvents> = createBus<AppEvents>();
