// Home dashboard.
import type { App } from '../app';
import type { Route } from '../router';
import { activityByDay, attemptsToday, dueCards, lastVisit, moduleStats, overallAccuracy, recentMistakes, streak, weakTopics } from '../../core';
import { esc, pct, plural, relTime, sanitizeHtml } from '../dom';
import { heatmap, ring } from '../charts';
import { icon } from '../icons';
import { illustration } from '../illustrations';
import { moduleLook, modStyle } from '../modules';
import { actions } from '../dom';

export function greeting(now: number): string {
  const h = new Date(now).getHours();
  return h < 5 ? 'Up late' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

/** Days shown in the heatmap: 11 full weeks plus the current (partial) week, Monday-first. */
export function heatmapDays(now: number): number {
  const dow = (new Date(now).getDay() + 6) % 7;
  return 77 + dow + 1;
}

export function renderHome(app: App, root: HTMLElement, _route: Route): () => void {
  const draw = () => { root.innerHTML = homeHtml(app); };
  draw();
  const off = app.bus.on('state', () => draw());
  const offFocus = app.focusTimer.onChange(() => { if (root.querySelector('[data-role=focus-cta]')?.getAttribute('data-active') !== String(app.focusTimer.active)) draw(); });
  const offA = actions(root, {
    tour: () => app.tour.open(),
    focus: () => { if (!app.focusTimer.active) app.focusTimer.start(); app.navigate('#/focus'); },
  });
  return () => { off(); offFocus(); offA(); };
}

function homeHtml(app: App): string {
  const s = app.state, now = app.now(), cat = app.catalog;
  const today = attemptsToday(s, now), goal = s.settings.dailyGoal;
  const st = streak(s, now);
  const due = dueCards(s, now).filter((c) => { const i = c.key.indexOf(':'); return app.mod(c.key.slice(0, i))?.quizTopics.some((t) => t.key === c.key.slice(i + 1)); }).length;
  const acc = overallAccuracy(s);
  const stats = moduleStats(s, cat, now);
  const weak = weakTopics(s, 6);
  const mistakes = recentMistakes(s, 5);
  const last = lastVisit(s);
  const days = activityByDay(s, heatmapDays(now), now);
  const activeDays = days.filter((d) => d.attempts > 0).length;
  const totalQ = days.reduce((a, d) => a + d.attempts, 0);
  const fresh = s.attempts.length === 0 && Object.keys(s.visits).length === 0;
  const dateStr = new Date(now).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const goalDone = today >= goal;

  const welcome = fresh ? `<section class="card welcome">
      <div class="welcome-art">${illustration('notes')}</div>
      <div><h2>${icon('sparkle', 20)} Welcome to StudyKit</h2>
      <p>Open a module from the <a href="#/m">Library</a> and work through its notes and tools. Every answer in a module's <b>Practice</b> tab is tracked here, and topics you miss come back in <a href="#/review">Review</a> on a spaced-repetition schedule.</p>
      <p class="muted small">Tip: press <kbd>⌘K</kbd> / <kbd>Ctrl K</kbd> to search everything, or <kbd>?</kbd> for all shortcuts.</p></div>
      <div class="welcome-actions"><a class="btn primary" href="#/m">${icon('book', 16)} Open the library</a><a class="btn" href="#/review">${icon('review', 16)} Try a review</a><button class="btn ghost" data-action="tour">${icon('compass', 16)} Take the tour</button></div>
    </section>` : '';

  const cont = last && app.mod(last.module) ? `<a class="card continue" href="#/m/${encodeURIComponent(last.module)}/${encodeURIComponent(last.section)}">
      <div class="continue-icon">${icon('play', 18)}</div>
      <div class="continue-text"><span class="eyebrow">Continue where you left off · ${esc(relTime(last.at, now))}</span>
      <strong>${esc(app.sectionTitle(last.module, last.section))}</strong><span class="muted">${esc(app.mod(last.module)!.title)}</span></div>
      ${icon('chevronRight', 20)}</a>` : '';

  const modCards = stats.map((m) => {
    const mod = app.mod(m.module)!;
    const read = m.totalSections ? m.visitedSections / m.totalSections : 0;
    return `<article class="card module-card mod-accent" style="${modStyle(m.module)}">
      <header><span class="mod-badge">${icon(moduleLook(m.module).icon, 18)}</span><a href="#/m/${encodeURIComponent(m.module)}" class="module-title">${esc(mod.title)}</a>${mod.year ? `<span class="chip">Year ${mod.year}</span>` : ''}</header>
      <div class="module-rings">
        <div class="ring-box">${ring(read, { size: 66, label: `${m.visitedSections}/${m.totalSections}`, color: 'var(--mod)', title: `${m.visitedSections} of ${m.totalSections} sections visited` })}<span>Sections read</span></div>
        <div class="ring-box">${ring(m.accuracy, { size: 66, color: m.accuracy === null ? 'var(--muted)' : m.accuracy >= 0.8 ? 'var(--good)' : m.accuracy >= 0.5 ? 'var(--warn)' : 'var(--bad)', title: `Accuracy ${pct(m.accuracy)}` })}<span>${m.attempts ? plural(m.attempts, 'answer') : 'No answers yet'}</span></div>
      </div>
      <footer>
        <a class="btn small" href="#/m/${encodeURIComponent(m.module)}">${icon('book', 14)} Open</a>
        ${mod.quizTopics.length ? `<a class="btn small ${m.dueCount ? 'primary' : 'ghost'}" href="#/review?module=${encodeURIComponent(m.module)}">${icon('review', 14)} ${m.dueCount ? `${m.dueCount} due` : 'Review'}</a>` : ''}
      </footer>
    </article>`;
  }).join('');

  const weakHtml = weak.length ? `<ul class="weak-list">${weak.map((w) => `<li>
      <div class="weak-text"><strong>${esc(app.topicLabel(w.module, w.topicKey))}</strong><span class="muted small">${esc(app.mod(w.module)?.title ?? w.module)} · ${w.right}/${w.attempts}</span></div>
      <div class="meter" title="${pct(w.accuracy)}"><span style="width:${Math.round(w.accuracy * 100)}%" class="${w.accuracy >= 0.5 ? 'warn' : 'bad'}"></span></div>
      <a class="btn small" href="#/review?topic=${encodeURIComponent(w.key)}">${icon('target', 14)} Drill</a></li>`).join('')}</ul>`
    : `<p class="empty-inline">No weak spots yet. Topics show up here once you have answered them at least 3 times with under 80% right.</p>`;

  const mistakesHtml = mistakes.length ? `<div class="mistakes">${mistakes.map((m) => `<details class="mistake">
      <summary><span class="badge bad">${icon('x', 12)}</span><span class="m-topic">${esc(app.topicLabel(m.module, m.topicKey))}</span><span class="muted small">${esc(app.mod(m.module)?.title ?? m.module)} · ${esc(relTime(m.at, now))}</span></summary>
      <div class="mistake-body">
        ${m.prompt ? `<div class="q-prompt">${sanitizeHtml(m.prompt)}</div>` : ''}
        <dl><dt>You said</dt><dd>${m.given ? esc(m.given) : '<span class="muted">(no answer)</span>'}</dd>
        ${m.answer ? `<dt>Answer</dt><dd>${sanitizeHtml(m.answer)}</dd>` : ''}</dl>
        ${m.explain ? `<div class="explain">${sanitizeHtml(m.explain)}</div>` : ''}
      </div></details>`).join('')}</div>`
    : `<p class="empty-inline">No mistakes recorded. Wrong answers appear here with their explanations.</p>`;

  return `<div class="home">
  <header class="page-head">
    <div><h1>${esc(greeting(now))}</h1><p class="muted">${esc(dateStr)}</p></div>
    <div class="row gap-s">
      <button class="btn ghost search-hint" data-open-palette aria-label="Search">${icon('search', 16)} Search <kbd>⌘K</kbd></button>
      <button class="btn${app.focusTimer.active ? ' focus-on' : ''}" data-action="focus" data-role="focus-cta" data-active="${app.focusTimer.active}">${icon('timer', 16)} ${app.focusTimer.active ? 'Focus running' : 'Focus session'}</button>
    </div>
  </header>
  ${welcome}
  <section class="stat-row">
    <div class="card stat streak ${st ? 'on' : ''}">
      <div class="flame" aria-hidden="true">${icon('flame', 30)}</div>
      <div><span class="stat-num" data-stat="streak">${st}</span><span class="stat-label">day${st === 1 ? '' : 's'} streak</span>
      <span class="muted small">${st ? (today ? 'Practised today' : 'Answer a question to keep it going') : 'Answer a question to start one'}</span></div>
    </div>
    <div class="card stat goal ${goalDone ? 'done' : ''}">
      ${ring(today / Math.max(1, goal), { size: 74, label: String(today), sub: `of ${goal}`, color: goalDone ? 'var(--good)' : 'var(--accent)', title: `${today} of ${goal} questions today` })}
      <div><span class="stat-label">Today</span><span class="muted small" data-stat="today">${today}/${goal} questions${goalDone ? ' · goal reached' : ''}</span></div>
    </div>
    <div class="card stat due">
      <div><span class="stat-num" data-stat="due">${due}</span><span class="stat-label">topic${due === 1 ? '' : 's'} due</span>
      <span class="muted small">${due ? 'Spaced repetition says now' : 'New topics are always available'}</span></div>
      <a class="btn primary" href="#/review">${icon('play', 14)} ${due ? 'Start review' : 'Learn new'}</a>
    </div>
    <div class="card stat acc">
      ${ring(acc, { size: 74, color: acc === null ? 'var(--muted)' : acc >= 0.8 ? 'var(--good)' : acc >= 0.5 ? 'var(--warn)' : 'var(--bad)', title: `Overall accuracy ${pct(acc)}` })}
      <div><span class="stat-label">Accuracy</span><span class="muted small" data-stat="answers">${plural(s.attempts.length, 'answer')} · ${plural(s.exams.length, 'exam')}</span></div>
    </div>
  </section>
  ${cont}
  <section class="card activity">
    <header class="card-head"><h2>Activity</h2><span class="muted small">${plural(totalQ, 'question')} on ${plural(activeDays, 'day')} in the last 12 weeks</span><a class="btn small ghost" href="#/stats">${icon('chart', 14)} Statistics</a></header>
    <div class="heatmap-wrap">${heatmap(days, goal)}</div>
    <div class="legend muted small">Less <i class="hm-cell hm-0"></i><i class="hm-cell hm-1"></i><i class="hm-cell hm-2"></i><i class="hm-cell hm-3"></i><i class="hm-cell hm-4"></i> More (goal ${goal}/day)</div>
  </section>
  <section class="two-col">
    <div class="card"><header class="card-head"><h2>${icon('target', 18)} Weak topics</h2></header>${weakHtml}</div>
    <div class="card"><header class="card-head"><h2>${icon('alert', 18)} Recent mistakes</h2></header>${mistakesHtml}</div>
  </section>
  <section>
    <header class="section-head"><h2>Modules</h2><a class="muted small" href="#/m">Library ${icon('chevronRight', 14)}</a></header>
    <div class="module-grid">${modCards || '<p class="empty-inline">No modules found. Run <code>npm run sync</code> to build them.</p>'}</div>
  </section>
</div>`;
}
