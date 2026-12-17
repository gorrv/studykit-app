// Small inline-SVG illustrations for empty states. They use theme colours (currentColor + CSS variables), so they
// work in both themes; all are decorative.

const wrap = (body: string, w = 160, h = 120) =>
  `<svg class="illo" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="none" aria-hidden="true" focusable="false">${body}</svg>`;

const ART: Record<string, string> = {
  // a notebook with a pencil
  notes: wrap(`<ellipse cx="80" cy="108" rx="54" ry="6" class="illo-shadow"/>
    <rect x="42" y="18" width="70" height="86" rx="8" class="illo-card"/>
    <path d="M54 18v86" class="illo-line"/>
    <path d="M64 40h36M64 52h30M64 64h34M64 76h20" class="illo-line" stroke-linecap="round"/>
    <g transform="rotate(35 118 40)"><rect x="112" y="10" width="12" height="58" rx="3" class="illo-accent"/><path d="M112 68l6 12 6-12z" class="illo-card"/></g>`),
  // a calendar page with a check mark: all caught up
  done: wrap(`<ellipse cx="80" cy="108" rx="54" ry="6" class="illo-shadow"/>
    <rect x="36" y="22" width="88" height="80" rx="10" class="illo-card"/>
    <path d="M36 42h88" class="illo-line"/><path d="M56 14v16M104 14v16" class="illo-line" stroke-linecap="round"/>
    <circle cx="80" cy="70" r="18" class="illo-good"/><path d="m71 70 6 6 12-12" stroke="var(--surface)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="132" cy="28" r="4" class="illo-accent"/><circle cx="26" cy="60" r="3" class="illo-accent2"/>`),
  // a magnifier over a blank page
  search: wrap(`<ellipse cx="80" cy="108" rx="54" ry="6" class="illo-shadow"/>
    <rect x="34" y="20" width="68" height="84" rx="8" class="illo-card"/>
    <path d="M46 40h44M46 52h36M46 64h40" class="illo-line" stroke-linecap="round"/>
    <circle cx="104" cy="70" r="20" class="illo-glass"/><circle cx="104" cy="70" r="20" class="illo-ring"/>
    <path d="m119 85 14 14" class="illo-ring" stroke-width="7" stroke-linecap="round"/>`),
  // a bar chart growing from nothing
  chart: wrap(`<ellipse cx="80" cy="108" rx="54" ry="6" class="illo-shadow"/>
    <rect x="30" y="18" width="100" height="84" rx="10" class="illo-card"/>
    <path d="M44 88h72" class="illo-line" stroke-linecap="round"/>
    <rect x="50" y="70" width="12" height="18" rx="3" class="illo-accent2"/>
    <rect x="68" y="58" width="12" height="30" rx="3" class="illo-accent"/>
    <rect x="86" y="44" width="12" height="44" rx="3" class="illo-good"/>
    <path d="M50 52l18-10 18 4 18-16" class="illo-ring" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="3 5"/>`),
  // a timer
  focus: wrap(`<ellipse cx="80" cy="108" rx="54" ry="6" class="illo-shadow"/>
    <circle cx="80" cy="62" r="38" class="illo-card"/>
    <path d="M80 24a38 38 0 0 1 36.1 26.3" class="illo-ring" stroke-width="6" stroke-linecap="round"/>
    <path d="M80 62V40M80 62l14 8" class="illo-line" stroke-width="4" stroke-linecap="round"/>
    <rect x="72" y="10" width="16" height="8" rx="3" class="illo-accent"/>`),
  // a stack of cards
  review: wrap(`<ellipse cx="80" cy="108" rx="54" ry="6" class="illo-shadow"/>
    <rect x="44" y="30" width="76" height="62" rx="9" class="illo-card" transform="rotate(-8 82 61)"/>
    <rect x="40" y="28" width="76" height="62" rx="9" class="illo-card" transform="rotate(4 78 59)"/>
    <rect x="42" y="30" width="76" height="62" rx="9" class="illo-card"/>
    <path d="M56 50h40M56 62h28" class="illo-line" stroke-linecap="round"/>
    <circle cx="106" cy="78" r="9" class="illo-accent"/>`),
};

export function illustration(name: keyof typeof ART | string): string {
  return ART[name] ?? ART.chart;
}

export interface EmptyStateOpts { art: string; title: string; body: string; actions?: string; big?: boolean; }

/** A consistent empty state: illustration, one line of title, one of explanation, and the next action. */
export function emptyState(o: EmptyStateOpts): string {
  return `<div class="empty${o.big ? ' big' : ''}">${illustration(o.art)}<h2>${o.title}</h2><p>${o.body}</p>${o.actions ? `<div class="row gap-s empty-actions">${o.actions}</div>` : ''}</div>`;
}
