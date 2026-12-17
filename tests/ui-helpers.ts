// Shared helpers for the UI tests: a small fake catalog, an App factory and a fake module-frame responder
// that speaks the bridge protocol (ready / section / exam:make / exam:check / quiz).
import type { AppState, Catalog, ExamItem } from '../src/core';
import { defaultState } from '../src/core';
import { App } from '../src/ui/app';
import type { FrameRec } from '../src/ui/frames';

export function fakeCatalog(): Catalog {
  const mk = (id: string, title: string, topics: { key: string; label: string; count: number }[]) => ({
    id, title, year: 2, file: `modules/${id}.html`,
    sections: [
      { id: 'start', title: `${title} start`, kind: 'start' as const },
      { id: 'topic1', title: 'Regular expressions', kind: 'topic' as const },
      { id: 'topic2', title: 'Number theory', kind: 'topic' as const },
      { id: 'practice', title: 'Practice', kind: 'practice' as const },
    ],
    tools: [{ id: 'runRegex', section: 'topic1', title: 'Regex matcher' }],
    quizTopics: topics,
    search: [
      { section: 'topic1', heading: 'Brzozowski derivatives', anchor: 'deriv', text: 'The derivative of a regular expression with respect to a character.' },
      { section: 'topic2', heading: 'Euclid', anchor: null, text: 'The greatest common divisor via the Euclidean algorithm.' },
    ],
  });
  return {
    generatedAt: '2026-01-01T00:00:00.000Z',
    modules: [
      mk('alpha', 'Alpha Module', [{ key: 'regex', label: 'Regex', count: 2 }, { key: 'gcd', label: 'GCD', count: 1 }]),
      mk('beta', 'Beta Module', [{ key: 'sorting', label: 'Sorting', count: 1 }]),
    ],
  };
}

export interface Harness {
  app: App;
  root: HTMLElement;
  clock: { t: number };
  saved: AppState[];
  /** Messages the app posted to frames, with the frame's module. */
  posted: { module: string; role: string; msg: any }[];
  /** Answers kept by the fake responder: item id → correct answer. */
  answers: Map<string, string>;
  destroy(): void;
}

export interface HarnessOptions {
  state?: AppState;
  catalog?: Catalog;
  now?: number;
  /** Attach the fake responder to every frame (default true). */
  responder?: boolean;
  /** Section reported in the 'ready' message. */
  readySection?: string;
  /** Show the first-run tour (default false in tests). */
  tour?: boolean;
}

export const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

/** Wait until `cond()` is truthy (polling), or throw. */
export async function until(cond: () => unknown, ms = 2000, what = 'condition'): Promise<void> {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await tick(5);
  }
}

export function sendFromFrame(rec: FrameRec, data: Record<string, unknown>): void {
  window.dispatchEvent(new MessageEvent('message', { data: { source: 'studykit', module: rec.module, ...data }, source: rec.iframe.contentWindow as any }));
}

export function makeApp(o: HarnessOptions = {}): Harness {
  document.body.innerHTML = '';
  history.replaceState(null, '', '#/');
  const root = document.createElement('div');
  document.body.appendChild(root);
  const clock = { t: o.now ?? new Date(2026, 5, 15, 12, 0, 0).getTime() };
  const saved: AppState[] = [];
  const posted: Harness['posted'] = [];
  const answers = new Map<string, string>();
  const app = new App({
    root, catalog: o.catalog ?? fakeCatalog(), state: o.state ?? defaultState(), now: () => clock.t, tour: o.tour ?? false,
    save: async (s) => { saved.push(s); }, autosaveMs: 5, readyTimeoutMs: 1500, requestTimeoutMs: 1500,
  });
  let seq = 0;
  if (o.responder !== false) {
    const create = app.frames.create.bind(app.frames);
    app.frames.create = (module, role, parent, title) => {
      const rec = create(module, role, parent, title);
      const w = rec.iframe.contentWindow!;
      w.addEventListener('message', (ev: MessageEvent) => {
        const d = ev.data;
        if (!d || d.source !== 'studykit-app') return;
        posted.push({ module, role, msg: d });
        if (d.type === 'goto') sendFromFrame(rec, { type: 'section', section: d.section });
        else if (d.type === 'exam:make') {
          const items: ExamItem[] = [];
          const topics: string[] = d.topics === 'all' ? (app.mod(module)?.quizTopics.map((t) => t.key) ?? []) : d.topics;
          for (let i = 0; i < d.n; i++) {
            const topicKey = topics[i % topics.length];
            const id = `${module}:q${++seq}`;
            if (topicKey === 'gcd') {
              answers.set(id, '6');
              items.push({ id, module, topicKey, label: 'GCD', prompt: `<p>gcd(12, 18)? <img src=x onerror="window.__pwned=1"></p>`, kind: 'choice', choices: ['4', '6', '9'] });
            } else {
              answers.set(id, `ans${seq}`);
              items.push({ id, module, topicKey, label: topicKey, prompt: `<p>Question ${seq} <b>${topicKey}</b></p>`, kind: 'text', placeholder: 'type' });
            }
          }
          sendFromFrame(rec, { type: 'exam:made', reqId: d.reqId, items });
        } else if (d.type === 'exam:check') {
          const results = d.answers.map((a: { id: string; given: string }) => ({
            id: a.id, ok: answers.get(a.id) === a.given, answer: answers.get(a.id) ?? '', explain: `<em>because</em>`, given: a.given,
          }));
          sendFromFrame(rec, { type: 'exam:checked', reqId: d.reqId, results });
        }
      });
      setTimeout(() => sendFromFrame(rec, { type: 'ready', section: o.readySection ?? 'start', title: module }), 0);
      return rec;
    };
  }
  return {
    app, root, clock, saved, posted, answers,
    destroy() { app.destroy(); document.body.innerHTML = ''; },
  };
}

export function go(h: Harness, hash: string): void {
  h.app.navigate(hash);
}

export const last = <T>(a: readonly T[]): T => a[a.length - 1];
