// Review: a spaced-repetition session. Each topic gets one freshly generated question from its module
// (exam:make in a hidden frame), marked by the module (exam:check), then graded into the SRS card.
import type { App } from '../app';
import type { Route } from '../router';
import type { ExamItem, ExamResult, ReviewTopic } from '../../core';
import { cardKey, comboMessage, DAY_MS, nextReviewTopics, recordAttempt, rightRun } from '../../core';
import { emptyState } from '../illustrations';
import { actions, esc, isTyping, plural } from '../dom';
import { ring } from '../charts';
import { icon } from '../icons';
import { feedbackHtml, questionHtml } from '../question';

export const REVIEW_SIZE = 10;

export interface ReviewCard {
  topic: ReviewTopic;
  status: 'loading' | 'ready' | 'error' | 'checking' | 'answered';
  item?: ExamItem;
  given: string;
  result?: ExamResult;
  error?: string;
  nextDue?: number;
  /** Cheer shown with the feedback for a run of right answers. */
  combo?: string | null;
}

export class ReviewSession {
  cards: ReviewCard[];
  idx = 0;
  done = false;
  readonly mode: string;
  readonly title: string;
  private loads = new Map<number, Promise<void>>();
  onChange: () => void = () => {};

  constructor(private app: App, mode: string, topics: ReviewTopic[], title: string) {
    this.mode = mode;
    this.title = title;
    this.cards = topics.map((t) => ({ topic: t, status: 'loading', given: '' }));
  }

  static create(app: App, route: Route): ReviewSession {
    const now = app.now();
    const topicKey = route.query.get('topic');
    const moduleId = route.query.get('module');
    if (topicKey) {
      const i = topicKey.indexOf(':');
      const m = topicKey.slice(0, i), t = topicKey.slice(i + 1);
      const label = app.topicLabel(m, t);
      const card = app.state.cards[topicKey] ?? null;
      const topics: ReviewTopic[] = Array.from({ length: 5 }, () => ({ key: topicKey, module: m, topicKey: t, label, reason: card ? 'due' : 'new', card }));
      return new ReviewSession(app, `topic=${topicKey}`, app.mod(m)?.quizTopics.some((q) => q.key === t) ? topics : [], `Drill · ${label}`);
    }
    if (moduleId) {
      const mod = app.mod(moduleId);
      const cat = { ...app.catalog, modules: mod ? [mod] : [] };
      return new ReviewSession(app, `module=${moduleId}`, nextReviewTopics(app.state, cat, now, REVIEW_SIZE), `Review · ${mod?.title ?? moduleId}`);
    }
    return new ReviewSession(app, '', nextReviewTopics(app.state, app.catalog, now, REVIEW_SIZE), 'Review');
  }

  get current(): ReviewCard | undefined { return this.cards[this.idx]; }

  /** Ensure the question for card i is requested. */
  load(i: number): Promise<void> {
    const c = this.cards[i];
    if (!c || c.status !== 'loading') return Promise.resolve();
    let p = this.loads.get(i);
    if (p) return p;
    p = this.app.frames.makeQuestions(c.topic.module, [c.topic.topicKey], 1).then((items) => {
      if (!items.length) { c.status = 'error'; c.error = 'The module produced no question for this topic.'; }
      else { c.item = items[0]; c.status = 'ready'; }
    }).catch((e: Error) => { c.status = 'error'; c.error = e.message || 'Could not load a question.'; })
      .finally(() => { this.loads.delete(i); this.onChange(); });
    this.loads.set(i, p);
    return p;
  }

  async submit(): Promise<void> {
    const c = this.current;
    if (!c || c.status !== 'ready' || !c.item) return;
    c.status = 'checking';
    this.onChange();
    try {
      const [r] = await this.app.frames.check([{ id: c.item.id, given: c.given }]);
      c.result = r;
      c.status = 'answered';
      const now = this.app.now();
      this.app.commit((s) => recordAttempt(s, {
        at: now, module: c.topic.module, topicKey: c.topic.topicKey, ok: r.ok, prompt: c.item!.prompt,
        given: c.given, answer: r.answer, explain: r.explain, source: 'review',
      }, { srs: true }));
      c.nextDue = this.app.state.cards[cardKey(c.topic.module, c.topic.topicKey)]?.due;
      c.combo = r.ok ? comboMessage(this.run) : null;
    } catch (e) {
      c.status = 'ready';
      this.app.toast(`Could not mark the answer: ${(e as Error).message}`, 'error');
    }
    this.onChange();
  }

  next(): void {
    if (this.idx < this.cards.length - 1) { this.idx++; void this.load(this.idx); void this.load(this.idx + 1); }
    else this.done = true;
    this.onChange();
  }

  skip(): void { this.next(); }

  get answered(): ReviewCard[] { return this.cards.filter((c) => c.status === 'answered'); }
  get right(): number { return this.answered.filter((c) => c.result?.ok).length; }
  /** Current run of right answers. */
  get run(): number { return rightRun(this.answered.map((c) => c.result?.ok === true)); }
  /** Longest run of right answers in this session. */
  get bestRun(): number {
    let best = 0, cur = 0;
    for (const c of this.answered) { cur = c.result?.ok ? cur + 1 : 0; best = Math.max(best, cur); }
    return best;
  }
}

function inDays(t: number | undefined, now: number): string {
  if (t === undefined) return '';
  const d = Math.max(0, Math.round((t - now) / DAY_MS));
  return d <= 0 ? 'later today' : d === 1 ? 'tomorrow' : `in ${d} days`;
}

export function renderReview(app: App, root: HTMLElement, route: Route): () => void {
  const mode = route.query.get('topic') ? `topic=${route.query.get('topic')}` : route.query.get('module') ? `module=${route.query.get('module')}` : '';
  if (!app.review || app.review.mode !== mode || app.review.done || app.review.cards.length === 0) {
    app.review = ReviewSession.create(app, route);
  }
  let sess = app.review;

  const draw = () => {
    if (app.review !== sess) return;
    root.innerHTML = reviewHtml(app, sess);
    const inp = root.querySelector<HTMLInputElement>('[data-role=answer]');
    if (inp && !inp.disabled) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    else root.querySelector<HTMLElement>('[data-focus]')?.focus();
  };
  sess.onChange = draw;
  draw();
  void sess.load(sess.idx);
  void sess.load(sess.idx + 1);

  const restart = () => { app.review = ReviewSession.create(app, route); sess = app.review; sess.onChange = draw; draw(); void sess.load(0); void sess.load(1); };
  const offActions = actions(root, {
    choose: (t) => { const c = sess.current; if (c && c.status === 'ready') { c.given = t.dataset.choice ?? ''; void sess.submit(); } },
    submit: () => void sess.submit(),
    dontknow: () => { const c = sess.current; if (c && c.status === 'ready') { c.given = ''; void sess.submit(); } },
    next: () => sess.next(),
    skip: () => sess.skip(),
    end: () => { sess.done = true; draw(); },
    again: () => restart(),
  });
  const onInput = (e: Event) => {
    const t = e.target as HTMLInputElement;
    if (t.dataset.role === 'answer' && sess.current) sess.current.given = t.value;
  };
  root.addEventListener('input', onInput);
  const onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('[data-modal],[data-palette]')) return;
    const c = sess.current;
    if (sess.done || !c) return;
    if (e.key === 'Enter') {
      if (c.status === 'answered' || c.status === 'error') { e.preventDefault(); sess.next(); }
      else if (c.status === 'ready' && c.item?.kind !== 'choice') { e.preventDefault(); void sess.submit(); }
      return;
    }
    if (isTyping(e)) return;
    if (/^[1-9]$/.test(e.key) && c.status === 'ready' && c.item?.choices) {
      const ch = c.item.choices[Number(e.key) - 1];
      if (ch !== undefined) { e.preventDefault(); c.given = ch; void sess.submit(); }
    }
  };
  document.addEventListener('keydown', onKey);
  return () => { offActions(); root.removeEventListener('input', onInput); document.removeEventListener('keydown', onKey); sess.onChange = () => {}; };
}

function reviewHtml(app: App, s: ReviewSession): string {
  const now = app.now();
  if (!s.cards.length) {
    return emptyState({ art: 'done', big: true, title: 'Nothing to review', body: `No quiz topics were found${s.mode ? ' for this selection' : ''}. Modules with a Practice tab provide review questions.`,
      actions: `<a class="btn primary" href="#/">${icon('home', 16)} Back home</a><a class="btn" href="#/m">${icon('book', 16)} Library</a>` });
  }
  const head = `<header class="page-head review-head">
    <div><h1>${esc(s.title)}</h1><p class="muted">${s.done ? 'Session complete' : `Question ${s.idx + 1} of ${s.cards.length}`}</p></div>
    ${s.done ? '' : `<button class="btn ghost" data-action="end">End session</button>`}
  </header>
  <div class="progress-steps" aria-hidden="true">${s.cards.map((c, i) => `<span class="${c.status === 'answered' ? (c.result?.ok ? 'ok' : 'bad') : i === s.idx && !s.done ? 'cur' : c.status === 'error' ? 'skip' : ''}"></span>`).join('')}</div>`;

  if (s.done) {
    const ans = s.answered, right = s.right;
    return `${head}<section class="card summary">
      <div class="summary-top">${ring(ans.length ? right / ans.length : null, { size: 110, stroke: 10, label: `${right}/${ans.length}`, sub: 'right', color: ans.length && right / ans.length >= 0.8 ? 'var(--good)' : 'var(--accent)' })}
      <div><h2>${ans.length ? (right === ans.length ? 'Flawless.' : right / ans.length >= 0.7 ? 'Solid session.' : 'Good work — the misses will come back sooner.') : 'No questions answered.'}</h2>
      <p class="muted">${plural(ans.length, 'question')} answered. Each topic's next review date has been scheduled.</p>
      ${s.bestRun >= 3 ? `<p class="best-run">${icon('zap', 14)} Best run: ${s.bestRun} in a row</p>` : ''}
      <div class="row gap"><button class="btn primary" data-action="again" data-focus>${icon('refresh', 16)} Another round</button><a class="btn" href="#/">${icon('home', 16)} Home</a></div></div></div>
      <ul class="summary-list">${s.cards.map((c) => `<li class="${c.status === 'answered' ? (c.result?.ok ? 'ok' : 'bad') : 'skip'}">
        <span class="badge">${icon(c.status === 'answered' ? (c.result?.ok ? 'check' : 'x') : 'arrowRight', 12)}</span>
        <span><strong>${esc(c.topic.label)}</strong> <span class="muted small">${esc(app.mod(c.topic.module)?.title ?? c.topic.module)}</span></span>
        <span class="muted small">${c.status === 'answered' ? `next ${inDays(c.nextDue, now)}` : 'skipped'}</span></li>`).join('')}</ul>
    </section>`;
  }

  const c = s.current!;
  const mod = app.mod(c.topic.module);
  const meta = `<div class="q-meta"><span class="chip accent">${esc(c.topic.label)}</span><span class="muted small">${esc(mod?.title ?? c.topic.module)}</span>
    <span class="chip ${c.topic.reason === 'due' ? 'warn' : ''}">${c.topic.reason === 'due' ? 'Due' : 'New'}</span>
    ${c.topic.card ? `<span class="muted small" title="Spaced repetition">${plural(c.topic.card.reps, 'streak')} · every ${plural(c.topic.card.interval, 'day')}</span>` : ''}</div>`;
  let body = '';
  if (c.status === 'loading') body = `<div class="q-loading"><div class="spinner"></div><span>Generating a question from ${esc(mod?.title ?? c.topic.module)}…</span></div>`;
  else if (c.status === 'error') body = `<div class="q-error">${icon('alert', 20)}<div><strong>Couldn't get a question.</strong><p class="muted">${esc(c.error ?? '')}</p></div><button class="btn" data-action="skip" data-focus>Skip ${icon('arrowRight', 14)}</button></div>`;
  else if (c.item) {
    body = questionHtml(c.item, { given: c.given, result: c.result, locked: c.status !== 'ready', autofocus: true });
    if (c.status === 'answered' && c.result) {
      body += feedbackHtml(c.result, `${c.combo ? `<span class="combo" data-role="combo">${icon('zap', 14)} ${esc(c.combo)}</span>` : ''}<span class="muted small">Next review ${inDays(c.nextDue, now)}</span>`);
      body += `<div class="q-actions"><button class="btn primary" data-action="next" data-focus>${s.idx < s.cards.length - 1 ? 'Next' : 'Finish'} ${icon('arrowRight', 16)} <kbd>Enter</kbd></button></div>`;
    } else {
      body += `<div class="q-actions">${c.item.kind !== 'choice' ? `<button class="btn primary" data-action="submit"${c.status === 'checking' ? ' disabled' : ''}>Check <kbd>Enter</kbd></button>` : ''}<button class="btn ghost" data-action="dontknow"${c.status === 'checking' ? ' disabled' : ''}>I don't know</button></div>`;
    }
  }
  return `${head}<section class="card review-card">${meta}${body}</section>`;
}
