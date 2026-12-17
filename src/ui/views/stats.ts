// Statistics: accuracy over time, per-module breakdown, when you study, SRS maturity and focus totals.
import type { App } from '../app';
import type { Route } from '../router';
import { accuracyOverTime, bestHour, focusTotals, hourHeatmap, maturityDistribution, moduleStats, overallAccuracy, streak, type MaturityCounts } from '../../core';
import { actions, esc, pct, plural } from '../dom';
import { hourGrid, lineChart, stackedBar } from '../charts';
import { icon } from '../icons';
import { emptyState } from '../illustrations';
import { moduleLook, modStyle } from '../modules';

export const STATS_RANGES = [30, 90, 365] as const;

const MATURITY_COLORS = { new: 'var(--mat-new)', learning: 'var(--mat-learning)', young: 'var(--mat-young)', mature: 'var(--mat-mature)' };

export function maturityParts(m: MaturityCounts) {
  return [
    { key: 'new', label: 'New', value: m.new, color: MATURITY_COLORS.new },
    { key: 'learning', label: 'Learning', value: m.learning, color: MATURITY_COLORS.learning },
    { key: 'young', label: 'Young', value: m.young, color: MATURITY_COLORS.young },
    { key: 'mature', label: 'Mature', value: m.mature, color: MATURITY_COLORS.mature },
  ];
}

function hourName(h: number): string {
  const d = new Date(2000, 0, 1, h);
  return d.toLocaleTimeString(undefined, { hour: 'numeric' });
}

export function renderStats(app: App, root: HTMLElement, route: Route): () => void {
  const q = Number(route.query.get('days'));
  let days: number = (STATS_RANGES as readonly number[]).includes(q) ? q : 30;
  const draw = () => { root.innerHTML = statsHtml(app, days); };
  draw();
  const off = app.bus.on('state', draw);
  const offA = actions(root, {
    range: (t) => { const d = Number(t.dataset.days); if (d) { days = d; app.replaceHash(`#/stats?days=${d}`); draw(); } },
  });
  return () => { off(); offA(); };
}

function statsHtml(app: App, days: number): string {
  const s = app.state, now = app.now(), cat = app.catalog;
  const head = `<header class="page-head"><div><h1>Statistics</h1><p class="muted">How your studying is going, and where to put the next hour.</p></div>
    <div class="seg" role="tablist" aria-label="Range">${STATS_RANGES.map((d) => `<button role="tab" data-action="range" data-days="${d}" aria-selected="${d === days}">${d === 365 ? '1 year' : `${d} days`}</button>`).join('')}</div></header>`;
  if (!s.attempts.length && !s.sessions.length && !Object.keys(s.cards).length) {
    return head + `<section class="card">${emptyState({ art: 'chart', big: true, title: 'No statistics yet',
      body: 'Answer a few questions in a module\'s Practice tab or in Review, and your accuracy, habits and memory strength will be charted here.',
      actions: `<a class="btn primary" href="#/review">${icon('review', 16)} Start a review</a><a class="btn" href="#/focus">${icon('timer', 16)} Focus session</a>` })}</section>`;
  }

  const trend = accuracyOverTime(s, days, now);
  const inRange = trend.reduce((a, p) => a + p.attempts, 0);
  const rightInRange = trend.reduce((a, p) => a + p.right, 0);
  const activeDays = trend.filter((p) => p.attempts > 0).length;
  const points = trend.filter((p) => p.rolling !== null).map((p) => ({ at: p.start, value: (p.rolling as number) * 100, label: `${new Date(p.start).toLocaleDateString()} · 7-day accuracy` }));
  const acc = overallAccuracy(s);
  const ft = focusTotals(s.sessions, now);

  const kpis = `<section class="kpi-row">
    <div class="card kpi"><span class="kpi-label">Answered</span><span class="kpi-num" data-kpi="answered">${inRange}</span><span class="muted small">in the last ${days} days</span></div>
    <div class="card kpi"><span class="kpi-label">Accuracy</span><span class="kpi-num" data-kpi="accuracy">${inRange ? pct(rightInRange / inRange) : '—'}</span><span class="muted small">all time ${pct(acc)}</span></div>
    <div class="card kpi"><span class="kpi-label">Active days</span><span class="kpi-num">${activeDays}</span><span class="muted small">current streak ${plural(streak(s, now), 'day')}</span></div>
    <div class="card kpi"><span class="kpi-label">Focused</span><span class="kpi-num" data-kpi="focus">${ft.minutes}<small> min</small></span><span class="muted small">${plural(ft.count, 'session')} · ${ft.weekMinutes} min this week</span></div>
  </section>`;

  const line = points.length >= 2
    ? lineChart(points, 720, 200, 'Accuracy over time (7-day rolling)')
    : `<p class="empty-inline">Practise on a couple of different days to see a trend line.</p>`;

  // per-module breakdown
  const mods = moduleStats(s, cat, now);
  const modRows = mods.map((m) => {
    const mod = app.mod(m.module)!;
    const mat = maturityDistribution(s, cat, m.module);
    const look = moduleLook(m.module);
    const strong = mat.total ? (mat.young + mat.mature) / mat.total : 0;
    return `<tr style="${modStyle(m.module)}">
      <td><a class="mod-name" href="#/m/${encodeURIComponent(m.module)}"><span class="mod-icon">${icon(look.icon, 14)}</span>${esc(mod.title)}</a></td>
      <td class="num">${m.attempts}</td>
      <td><div class="acc-cell"><div class="meter"><span style="width:${Math.round((m.accuracy ?? 0) * 100)}%" class="${m.accuracy === null ? '' : m.accuracy >= 0.8 ? 'good' : m.accuracy >= 0.5 ? 'warn' : 'bad'}"></span></div><span class="num">${pct(m.accuracy)}</span></div></td>
      <td class="num">${m.visitedSections}/${m.totalSections}</td>
      <td><div class="acc-cell"><div class="meter"><span class="mod" style="width:${Math.round(strong * 100)}%"></span></div><span class="num">${mat.total ? `${mat.young + mat.mature}/${mat.total}` : '—'}</span></div></td>
      <td class="num">${m.dueCount ? `<a class="chip warn" href="#/review?module=${encodeURIComponent(m.module)}">${m.dueCount} due</a>` : '<span class="muted">—</span>'}</td>
    </tr>`;
  }).join('');

  const grid = hourHeatmap(s, now, days);
  const best = bestHour(grid);
  const mat = maturityDistribution(s, cat);

  return `${head}${kpis}
  <section class="card">
    <header class="card-head"><h2>${icon('chart', 18)} Accuracy over time</h2><span class="muted small">7-day rolling average</span></header>
    ${line}
  </section>
  <section class="two-col">
    <div class="card"><header class="card-head"><h2>${icon('layers', 18)} Memory strength</h2><span class="muted small">${plural(mat.total, 'topic')}</span></header>
      ${stackedBar(maturityParts(mat))}
      <p class="muted small stat-note"><b>New</b>: never reviewed. <b>Learning</b>: seen, not yet stable. <b>Young</b>: next review under ${21} days away. <b>Mature</b>: 21 days or more — these you really know.</p>
    </div>
    <div class="card"><header class="card-head"><h2>${icon('clock', 18)} When you study</h2><span class="muted small">${best === null ? 'no data in range' : `most active around ${esc(hourName(best))}`}</span></header>
      <div class="heatmap-wrap">${hourGrid(grid)}</div>
    </div>
  </section>
  <section class="card">
    <header class="card-head"><h2>${icon('grid', 18)} By module</h2><span class="muted small">all time</span></header>
    <div class="table-wrap"><table class="table stats-table"><thead><tr><th>Module</th><th class="num">Answers</th><th>Accuracy</th><th class="num">Read</th><th>Young + mature</th><th class="num">Due</th></tr></thead>
    <tbody>${modRows}</tbody></table></div>
  </section>`;
}
