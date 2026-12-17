// SVG chart builders. Each returns an SVG string; colours come from CSS variables so themes apply.
import { esc } from './dom';
import type { DayActivity } from '../core';

export interface RingOpts {
  size?: number;
  stroke?: number;
  color?: string;   // CSS colour / var()
  label?: string;   // centre text (defaults to the percentage)
  sub?: string;     // small text under the label
  title?: string;   // accessible name
}

/** Circular progress ring; value in 0..1 (clamped), or null for "no data". */
export function ring(value: number | null, o: RingOpts = {}): string {
  const size = o.size ?? 64, stroke = o.stroke ?? 7;
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const v = value === null ? 0 : Math.max(0, Math.min(1, value));
  const label = o.label ?? (value === null ? '—' : `${Math.round(v * 100)}%`);
  const color = o.color ?? 'var(--accent)';
  const fs = Math.max(10, Math.round(size * (label.length > 4 ? 0.19 : 0.24)));
  const title = o.title ?? label;
  return `<svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="${esc(title)}">
  <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--ring-track)" stroke-width="${stroke}"/>
  <circle class="ring-arc" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round"
    stroke-dasharray="${(c * v).toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 ${size / 2} ${size / 2})"${v === 0 ? ' opacity="0"' : ''}/>
  <text x="50%" y="${o.sub ? '46%' : '50%'}" text-anchor="middle" dominant-baseline="central" class="ring-label" font-size="${fs}">${esc(label)}</text>
  ${o.sub ? `<text x="50%" y="68%" text-anchor="middle" dominant-baseline="central" class="ring-sub" font-size="${Math.max(9, Math.round(size * 0.12))}">${esc(o.sub)}</text>` : ''}
</svg>`;
}

/** Heat level 0..4 for a day's attempt count relative to the goal. */
export function heatLevel(attempts: number, goal: number): number {
  if (attempts <= 0) return 0;
  const g = Math.max(1, goal);
  if (attempts >= g) return 4;
  if (attempts >= g * 0.6) return 3;
  if (attempts >= g * 0.25) return 2;
  return 1;
}

/**
 * GitHub-style activity heatmap. `days` is oldest-first (activityByDay); the grid has one column per week,
 * Monday at the top. The first column is padded so weekdays line up.
 */
export function heatmap(days: DayActivity[], goal: number): string {
  if (!days.length) return '';
  const cell = 13, gap = 3, top = 18, left = 26;
  const dow = (t: number) => (new Date(t).getDay() + 6) % 7; // Monday = 0
  const pad = dow(days[0].start);
  const cols = Math.ceil((pad + days.length) / 7);
  const w = left + cols * (cell + gap), h = top + 7 * (cell + gap);
  const parts: string[] = [];
  let lastMonth = -1, lastLabelCol = -9;
  days.forEach((d, i) => {
    const idx = pad + i, col = Math.floor(idx / 7), row = idx % 7;
    const x = left + col * (cell + gap), y = top + row * (cell + gap);
    const month = new Date(d.start).getMonth();
    if (row === 0 || i === 0) {
      if (month !== lastMonth) {
        if ((col < cols - 1 || i === 0) && col - lastLabelCol >= 3) { lastLabelCol = col; parts.push(`<text x="${x}" y="11" class="hm-month">${new Date(d.start).toLocaleDateString(undefined, { month: 'short' })}</text>`); }
        lastMonth = month;
      }
    }
    const lvl = heatLevel(d.attempts, goal);
    const acc = d.attempts ? ` · ${Math.round((100 * d.right) / d.attempts)}% right` : '';
    parts.push(`<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="3" class="hm-cell hm-${lvl}" data-day="${d.day}" data-count="${d.attempts}"><title>${esc(d.day)}: ${d.attempts} question${d.attempts === 1 ? '' : 's'}${acc}</title></rect>`);
  });
  const labels = ['Mon', '', 'Wed', '', 'Fri', '', ''].map((t, r) => t ? `<text x="0" y="${top + r * (cell + gap) + cell - 3}" class="hm-dow">${t}</text>` : '').join('');
  return `<svg class="heatmap" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Activity over the last ${days.length} days">${labels}${parts.join('')}</svg>`;
}

export interface BarRow { label: string; right: number; total: number; sub?: string; }

/** Horizontal bar chart of accuracy per row (sorted as given). */
export function barChart(rows: BarRow[], width = 560): string {
  if (!rows.length) return '';
  const rowH = 30, labelW = Math.min(240, Math.round(width * 0.42)), barW = width - labelW - 70;
  const h = rows.length * rowH + 6;
  const body = rows.map((r, i) => {
    const y = i * rowH + 4;
    const f = r.total ? r.right / r.total : 0;
    const cls = f >= 0.8 ? 'good' : f >= 0.5 ? 'warn' : 'bad';
    const label = r.label.length > 34 ? r.label.slice(0, 33) + '…' : r.label;
    return `<g class="bar-row">
      <text x="0" y="${y + 15}" class="bar-label">${esc(label)}<title>${esc(r.label)}</title></text>
      <rect x="${labelW}" y="${y + 4}" width="${barW}" height="16" rx="5" class="bar-track"/>
      <rect x="${labelW}" y="${y + 4}" width="${Math.max(f > 0 ? 4 : 0, barW * f).toFixed(1)}" height="16" rx="5" class="bar-fill ${cls}"/>
      <text x="${labelW + barW + 8}" y="${y + 16}" class="bar-value">${r.right}/${r.total}</text>
    </g>`;
  }).join('');
  return `<svg class="barchart" viewBox="0 0 ${width} ${h}" width="100%" preserveAspectRatio="xMinYMin meet" role="img" aria-label="Accuracy by topic">${body}</svg>`;
}

export interface LinePoint { at: number; value: number; label?: string; } // value 0..100

/** Score-over-time line chart (0–100 %). */
export function lineChart(points: LinePoint[], width = 560, height = 180, ariaLabel = 'Exam scores over time'): string {
  if (!points.length) return '';
  const pl = 34, pr = 12, pt = 12, pb = 26;
  const iw = width - pl - pr, ih = height - pt - pb;
  const xs = (i: number) => pl + (points.length === 1 ? iw / 2 : (i * iw) / (points.length - 1));
  const ys = (v: number) => pt + ih - (Math.max(0, Math.min(100, v)) / 100) * ih;
  const grid = [0, 25, 50, 75, 100].map((v) => `<line x1="${pl}" x2="${width - pr}" y1="${ys(v)}" y2="${ys(v)}" class="lc-grid"/><text x="${pl - 6}" y="${ys(v) + 4}" text-anchor="end" class="lc-axis">${v}</text>`).join('');
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${xs(i).toFixed(1)},${ys(p.value).toFixed(1)}`).join(' ');
  const area = `${path} L${xs(points.length - 1).toFixed(1)},${ys(0)} L${xs(0).toFixed(1)},${ys(0)} Z`;
  const dots = points.map((p, i) => `<circle cx="${xs(i).toFixed(1)}" cy="${ys(p.value).toFixed(1)}" r="4" class="lc-dot"><title>${esc(p.label ?? new Date(p.at).toLocaleDateString())}: ${Math.round(p.value)}%</title></circle>`).join('');
  const step = Math.max(1, Math.ceil(points.length / 6));
  const xl = points.map((p, i) => (i % step === 0 || i === points.length - 1) ? `<text x="${xs(i).toFixed(1)}" y="${height - 6}" text-anchor="middle" class="lc-axis">${esc(new Date(p.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }))}</text>` : '').join('');
  return `<svg class="linechart" viewBox="0 0 ${width} ${height}" width="100%" preserveAspectRatio="xMinYMin meet" role="img" aria-label="${esc(ariaLabel)}">
  ${grid}<path d="${area}" class="lc-area"/><path d="${path}" class="lc-line"/>${dots}${xl}</svg>`;
}

/** Tiny sparkline of daily counts. */
export function sparkline(values: number[], width = 120, height = 28): string {
  if (!values.length) return '';
  const max = Math.max(1, ...values);
  const bw = width / values.length;
  return `<svg class="spark" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" aria-hidden="true">${values.map((v, i) => {
    const hgt = Math.max(v ? 2 : 1, (v / max) * (height - 2));
    return `<rect x="${(i * bw + 1).toFixed(1)}" y="${(height - hgt).toFixed(1)}" width="${Math.max(1, bw - 2).toFixed(1)}" height="${hgt.toFixed(1)}" rx="1.5" class="${v ? 'spark-on' : 'spark-off'}"/>`;
  }).join('')}</svg>`;
}

const HOUR_LABELS = ['12a', '3a', '6a', '9a', '12p', '3p', '6p', '9p'];

/** Weekday (rows, Monday first) × hour (columns) heatmap of counts. */
export function hourGrid(grid: number[][]): string {
  const cell = 16, gap = 3, left = 32, top = 4, bottom = 18;
  const w = left + 24 * (cell + gap), h = top + 7 * (cell + gap) + bottom;
  const max = Math.max(1, ...grid.flat());
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const parts: string[] = [];
  grid.forEach((row, r) => {
    parts.push(`<text x="0" y="${top + r * (cell + gap) + cell - 4}" class="hm-dow">${days[r]}</text>`);
    row.forEach((v, c) => {
      const lvl = v === 0 ? 0 : Math.min(4, Math.max(1, Math.ceil((v / max) * 4)));
      parts.push(`<rect x="${left + c * (cell + gap)}" y="${top + r * (cell + gap)}" width="${cell}" height="${cell}" rx="3" class="hm-cell hm-${lvl}" data-count="${v}"><title>${days[r]} ${String(c).padStart(2, '0')}:00 — ${v} question${v === 1 ? '' : 's'}</title></rect>`);
    });
  });
  HOUR_LABELS.forEach((t, i) => parts.push(`<text x="${left + i * 3 * (cell + gap)}" y="${h - 4}" class="hm-month">${t}</text>`));
  return `<svg class="hourgrid" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Questions by weekday and hour">${parts.join('')}</svg>`;
}

export interface StackPart { key: string; label: string; value: number; color: string; }

/** One horizontal 100% stacked bar with a legend underneath (HTML, so it wraps nicely). */
export function stackedBar(parts: StackPart[]): string {
  const total = parts.reduce((a, p) => a + p.value, 0);
  const segs = parts.filter((p) => p.value > 0).map((p) => `<span class="stack-seg" data-key="${esc(p.key)}" style="flex-grow:${p.value};background:${p.color}" title="${esc(p.label)}: ${p.value}"></span>`).join('');
  const legend = parts.map((p) => `<span class="stack-key" data-key="${esc(p.key)}"><i style="background:${p.color}"></i>${esc(p.label)} <b>${p.value}</b>${total ? ` <span class="muted">${Math.round((100 * p.value) / total)}%</span>` : ''}</span>`).join('');
  return `<div class="stack" role="img" aria-label="${esc(parts.map((p) => `${p.label} ${p.value}`).join(', '))}"><div class="stack-bar">${segs || '<span class="stack-seg empty" style="flex-grow:1"></span>'}</div><div class="stack-legend">${legend}</div></div>`;
}
