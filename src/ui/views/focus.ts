// Focus: a Pomodoro-style study session. The timer itself lives in app.focusTimer (FocusController) so it keeps
// running while you study elsewhere; this page is its big clock, controls and session summary.
import type { App } from '../app';
import type { Route } from '../router';
import { focusTotals, formatTimer, updateSettings } from '../../core';
import { actions, esc, fmtDate, isTyping, pct, plural } from '../dom';
import { ring } from '../charts';
import { icon } from '../icons';
import { emptyState } from '../illustrations';

export const FOCUS_PRESETS: { focus: number; brk: number; label: string }[] = [
  { focus: 15, brk: 3, label: 'Short' },
  { focus: 25, brk: 5, label: 'Classic' },
  { focus: 50, brk: 10, label: 'Deep' },
];

export function renderFocus(app: App, root: HTMLElement, _route: Route): () => void {
  const fc = app.focusTimer;
  let lastPhase: string | null = null;
  const draw = () => {
    const snap = fc.snapshot();
    // the clock ticks every second: only redraw the whole page when the phase or run state changes
    const key = snap ? `${snap.phase}:${snap.running}:${snap.cycles}` : `idle:${fc.summary?.id ?? ''}:${app.state.sessions.length}`;
    if (key === lastPhase && snap) { updateClock(); return; }
    lastPhase = key;
    root.innerHTML = focusHtml(app);
  };
  const updateClock = () => {
    const snap = fc.snapshot();
    if (!snap) return;
    const t = root.querySelector('[data-role=clock]');
    if (t) t.textContent = formatTimer(snap.remaining);
    const arc = root.querySelector<SVGCircleElement>('.focus-dial .ring-arc');
    const big = root.querySelector<SVGElement>('.focus-dial svg');
    if (arc && big) {
      const r = Number(arc.getAttribute('r')), c = 2 * Math.PI * r;
      arc.setAttribute('stroke-dasharray', `${(c * snap.progress).toFixed(2)} ${c.toFixed(2)}`);
      arc.removeAttribute('opacity');
    }
    const live = root.querySelector('[data-role=live]');
    if (live && snap.phase === 'focus') live.textContent = `${plural(snap.answered, 'question')} answered${snap.answered ? ` · ${pct(snap.right / snap.answered)} right` : ''}`;
  };
  draw();
  const offFocus = fc.onChange(draw);
  const offState = app.bus.on('state', () => { if (!fc.active) draw(); });
  const offActions = actions(root, {
    start: () => fc.start(),
    toggle: () => fc.toggle(),
    skip: () => fc.skip(),
    stop: () => fc.stop(),
    preset: (t) => {
      const f = Number(t.dataset.focus), b = Number(t.dataset.break);
      if (f > 0 && b > 0) app.commit((s) => updateSettings(s, { focusMinutes: f, breakMinutes: b }));
      lastPhase = null; draw();
    },
  });
  const onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || isTyping(e) || document.querySelector('[data-modal],[data-palette]')) return;
    if (e.key === ' ') { e.preventDefault(); fc.toggle(); }
  };
  document.addEventListener('keydown', onKey);
  return () => { offFocus(); offState(); offActions(); document.removeEventListener('keydown', onKey); };
}

function focusHtml(app: App): string {
  const fc = app.focusTimer, st = app.state.settings, now = app.now();
  const snap = fc.snapshot();
  const head = `<header class="page-head"><div><h1>Focus</h1><p class="muted">Study in focused blocks with short breaks. The timer keeps running while you work anywhere in the app.</p></div></header>`;

  const summary = fc.summary ? `<section class="card focus-summary">
      <div class="summary-top">${ring(fc.summary.answered ? fc.summary.right / fc.summary.answered : null, { size: 96, stroke: 9, label: fc.summary.answered ? `${fc.summary.right}/${fc.summary.answered}` : '—', sub: 'right', color: 'var(--good)' })}
      <div><span class="eyebrow">${fc.summary.completed ? 'Session complete' : 'Session ended early'}</span>
      <h2>${esc(Math.round(fc.summary.seconds / 60))} focused minute${Math.round(fc.summary.seconds / 60) === 1 ? '' : 's'}</h2>
      <p class="muted">${fc.summary.answered ? `${plural(fc.summary.answered, 'question')} answered, ${pct(fc.summary.right / fc.summary.answered)} right.` : 'No questions answered in this block — reading counts too.'}</p></div></div>
    </section>` : '';

  let main: string;
  if (snap) {
    const isFocus = snap.phase === 'focus';
    main = `<section class="card focus-card" data-phase="${snap.phase}">
      <div class="focus-dial ${snap.running ? 'running' : 'paused'}">
        ${ring(snap.progress, { size: 240, stroke: 12, label: ' ', color: isFocus ? 'var(--accent)' : 'var(--good)', title: isFocus ? 'Focus time' : 'Break time' })}
        <div class="focus-dial-center"><span class="eyebrow">${isFocus ? 'Focus' : 'Break'}${snap.running ? '' : ' · paused'}</span>
        <span class="focus-clock" data-role="clock">${formatTimer(snap.remaining)}</span>
        <span class="muted small" data-role="live">${isFocus ? `${plural(snap.answered, 'question')} answered${snap.answered ? ` · ${pct(snap.right / snap.answered)} right` : ''}` : `${icon('coffee', 14)} Stand up, stretch, look away`}</span></div>
      </div>
      <div class="row gap focus-controls">
        <button class="btn primary big" data-action="toggle">${snap.running ? `${icon('pause', 16)} Pause` : `${icon('play', 16)} ${isFocus && snap.cycles > 0 && snap.progress === 0 ? 'Start next block' : 'Resume'}`} <kbd>Space</kbd></button>
        <button class="btn big" data-action="skip" title="${isFocus ? 'End this block and take the break' : 'Skip the break'}">${icon('skip', 16)} ${isFocus ? 'Finish block' : 'Skip break'}</button>
        <button class="btn ghost big" data-action="stop">${icon('stop', 16)} Stop</button>
      </div>
      ${isFocus ? `<div class="focus-go"><span class="muted small">Study while the clock runs:</span>
        <a class="btn small" href="#/review">${icon('review', 14)} Review</a><a class="btn small" href="#/m">${icon('book', 14)} Library</a><a class="btn small" href="#/exam">${icon('exam', 14)} Exam</a></div>` : ''}
      <p class="muted small">${plural(snap.cycles, 'block')} done · ${Math.round(snap.focusedMs / 60_000)} min focused this session</p>
    </section>`;
  } else {
    main = `<section class="card focus-setup">
      ${emptyState({ art: 'focus', title: 'Ready to focus?', body: `${st.focusMinutes} minutes of study, then a ${st.breakMinutes}-minute break. Answers you give anywhere in the app count towards the session.`,
        actions: `<button class="btn primary big" data-action="start">${icon('play', 16)} Start focusing</button>` })}
      <div class="presets focus-presets" role="group" aria-label="Session length">${FOCUS_PRESETS.map((p) => `<button class="chip-btn${p.focus === st.focusMinutes && p.brk === st.breakMinutes ? ' on' : ''}" data-action="preset" data-focus="${p.focus}" data-break="${p.brk}">${esc(p.label)} <span>${p.focus}/${p.brk}</span></button>`).join('')}
      <a class="chip-btn" href="#/settings">Custom…</a></div>
    </section>`;
  }

  const tot = focusTotals(app.state.sessions, now);
  const recent = app.state.sessions.slice(-6).reverse();
  const history = `<section class="card">
    <header class="card-head"><h2>${icon('timer', 18)} Your focus</h2><span class="muted small">${tot.weekMinutes} min this week · ${tot.minutes} min all time</span></header>
    ${recent.length ? `<ul class="summary-list focus-history">${recent.map((s) => `<li class="${s.completed ? 'ok' : 'skip'}"><span class="badge">${icon(s.completed ? 'check' : 'stop', 12)}</span>
      <span><strong>${Math.round(s.seconds / 60)} min</strong> <span class="muted small">of ${s.planned}</span></span>
      <span class="muted small">${s.answered ? `${s.right}/${s.answered} right · ` : ''}${esc(fmtDate(s.at))}</span></li>`).join('')}</ul>`
      : `<p class="empty-inline">Finished sessions show up here with what you got done.</p>`}
  </section>`;

  return `${head}${summary}${main}${history}`;
}
