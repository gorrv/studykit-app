/**
 * Spaced repetition — an SM-2 variant with binary grading.
 *
 * Formula (mirrored exactly by Rust `studykit_core::srs`; parity fixture tests/fixtures/srs.json):
 *   DAY_MS = 86_400_000
 *   quality q = 5 if ok else 2
 *   ease' = round2( max(1.3, ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))) )
 *         i.e. ok: ease + 0.10, wrong: ease - 0.32, never below 1.3
 *         round2(x) = Math.round(x * 100) / 100   (applied after the floor; ease stays ≥ 1.3)
 *   ok:    reps' = reps + 1
 *          interval' = 1 if reps' == 1, 6 if reps' == 2, else min(MAX_INTERVAL, max(interval + 1, round(interval * ease')))
 *          MAX_INTERVAL = 3650 days
 *          lapses' = lapses
 *   wrong: reps' = 0, lapses' = lapses + 1, interval' = 1
 *   due' = now + interval' * DAY_MS, last' = now
 * New card: ease 2.5, interval 0, reps 0, lapses 0, due = now, last = null.
 * Everything is deterministic given `now`; no clocks are read here.
 */
import type { AppState, Catalog, SrsCard } from './types';
import { cardKey } from './types';

export const DAY_MS = 86_400_000;
export const INITIAL_EASE = 2.5;
export const MIN_EASE = 1.3;
export const MAX_INTERVAL = 3650; // days

const round2 = (x: number): number => Math.round(x * 100) / 100;

export function newCard(key: string, now: number): SrsCard {
  return { key, ease: INITIAL_EASE, interval: 0, reps: 0, lapses: 0, due: now, last: null };
}

export function grade(card: SrsCard, ok: boolean, now: number): SrsCard {
  const q = ok ? 5 : 2;
  const d = 5 - q;
  const ease = round2(Math.max(MIN_EASE, card.ease + (0.1 - d * (0.08 + d * 0.02))));
  if (!ok) {
    return { key: card.key, ease, interval: 1, reps: 0, lapses: card.lapses + 1, due: now + DAY_MS, last: now };
  }
  const reps = card.reps + 1;
  const interval = reps === 1 ? 1 : reps === 2 ? 6 : Math.min(MAX_INTERVAL, Math.max(card.interval + 1, Math.round(card.interval * ease)));
  return { key: card.key, ease, interval, reps, lapses: card.lapses, due: now + interval * DAY_MS, last: now };
}

/** Cards with due <= now, most overdue first (ties: key order). */
export function dueCards(state: Pick<AppState, 'cards'>, now: number): SrsCard[] {
  return Object.values(state.cards)
    .filter((c) => c.due <= now)
    .sort((a, b) => a.due - b.due || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

export interface ReviewTopic {
  key: string;        // `${module}:${topicKey}`
  module: string;
  topicKey: string;
  label: string;
  reason: 'due' | 'new';
  card: SrsCard | null;
}

/**
 * Topics to review now: due cards first (most overdue first), then never-seen quiz topics in catalog order
 * (interleaved round-robin across modules so one module does not dominate). Due cards whose module/topic is
 * no longer in the catalog are skipped.
 */
export function nextReviewTopics(state: Pick<AppState, 'cards'>, catalog: Catalog, now: number, limit: number): ReviewTopic[] {
  const labels = new Map<string, { module: string; topicKey: string; label: string }>();
  for (const m of catalog.modules) for (const t of m.quizTopics) labels.set(cardKey(m.id, t.key), { module: m.id, topicKey: t.key, label: t.label });
  const out: ReviewTopic[] = [];
  for (const c of dueCards(state, now)) {
    if (out.length >= limit) return out;
    const info = labels.get(c.key);
    if (info) out.push({ key: c.key, ...info, reason: 'due', card: c });
  }
  const queues = catalog.modules.map((m) => m.quizTopics.filter((t) => !state.cards[cardKey(m.id, t.key)]).map((t) => ({ m, t })));
  let i = 0;
  while (out.length < limit && queues.some((q) => i < q.length)) {
    for (const q of queues) {
      if (out.length >= limit) break;
      const e = q[i];
      if (e) out.push({ key: cardKey(e.m.id, e.t.key), module: e.m.id, topicKey: e.t.key, label: e.t.label, reason: 'new', card: null });
    }
    i++;
  }
  return out;
}

/** Grade a topic inside the state (creating the card if needed). Immutable. */
export function gradeInState<S extends Pick<AppState, 'cards'>>(state: S, key: string, ok: boolean, now: number): S {
  const card = state.cards[key] ?? newCard(key, now);
  return { ...state, cards: { ...state.cards, [key]: grade(card, ok, now) } };
}
