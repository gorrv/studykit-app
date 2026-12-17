// Full-page search (#/search?q=…): all modules, filters by module and result kind.
import type { App } from '../app';
import type { Route } from '../router';
import { search, type SearchResult } from '../../core';
import { actions, debounce, esc, plural } from '../dom';
import { icon } from '../icons';
import { emptyState } from '../illustrations';

export function renderSearchPage(app: App, root: HTMLElement, route: Route): () => void {
  let q = route.query.get('q') ?? '';
  let mod = route.query.get('module') ?? '';
  let kind = '';
  root.innerHTML = `<header class="page-head"><div><h1>Search</h1><p class="muted">Every module's notes, tools and sections. The last word matches prefixes.</p></div></header>
    <div class="search-bar card">${icon('search', 20)}<input class="input big" type="search" data-role="q" placeholder="e.g. Brzozowski derivative, RSA, cyclomatic" aria-label="Search" value="${esc(q)}" autofocus></div>
    <div class="filters" data-role="filters"></div>
    <div class="search-results" data-role="results" aria-live="polite"></div>`;
  const input = root.querySelector<HTMLInputElement>('[data-role=q]')!;
  const filters = root.querySelector<HTMLElement>('[data-role=filters]')!;
  const out = root.querySelector<HTMLElement>('[data-role=results]')!;

  let results: SearchResult[] = [];
  const run = () => {
    results = q.trim() ? search(app.searchIndex(), q, 200) : [];
    const counts = new Map<string, number>();
    for (const r of results) counts.set(r.module, (counts.get(r.module) ?? 0) + 1);
    filters.innerHTML = q.trim() ? `<button class="chip-btn${mod ? '' : ' on'}" data-action="mod" data-module="">All <span>${results.length}</span></button>`
      + app.catalog.modules.filter((m) => counts.get(m.id)).map((m) => `<button class="chip-btn${mod === m.id ? ' on' : ''}" data-action="mod" data-module="${esc(m.id)}">${esc(m.title)} <span>${counts.get(m.id)}</span></button>`).join('')
      + `<span class="sep"></span>` + [['', 'Everything'], ['section', 'Sections'], ['tool', 'Tools'], ['text', 'Text']].map(([k, l]) => `<button class="chip-btn${kind === k ? ' on' : ''}" data-action="kind" data-kind="${k}">${l}</button>`).join('') : '';
    const shown = results.filter((r) => (!mod || r.module === mod) && (!kind || r.kind === kind));
    if (!q.trim()) {
      out.innerHTML = emptyState({ art: 'search', title: 'Search everything', body: `Notes, tools and sections across ${app.catalog.modules.length} modules. Tip: <kbd>⌘K</kbd> opens quick search from anywhere.` });
      return;
    }
    if (!shown.length) { out.innerHTML = emptyState({ art: 'search', title: `No results for “${esc(q)}”`, body: 'Check the spelling or try a shorter word — the last word matches prefixes.' }); return; }
    out.innerHTML = `<p class="muted small">${plural(shown.length, 'result')}</p>` + shown.map((r, i) => `<a class="result card" href="#/m/${encodeURIComponent(r.module)}/${encodeURIComponent(r.section)}${r.anchor ? `?a=${encodeURIComponent(r.anchor)}` : ''}" data-i="${i}">
      <span class="result-icon">${icon(r.kind === 'tool' ? 'tool' : r.kind === 'section' ? 'book' : 'notes', 18)}</span>
      <span class="result-body"><span class="result-title">${esc(r.title)}</span>
      <span class="result-path muted small">${esc(r.moduleTitle)} ${icon('chevronRight', 12)} ${esc(r.sectionTitle)}${r.kind === 'tool' ? ' · interactive tool' : ''}</span>
      ${r.kind === 'text' ? `<span class="result-snippet">${r.snippet}</span>` : ''}</span></a>`).join('');
  };
  const update = debounce(() => { q = input.value; app.replaceHash(`#/search${q ? `?q=${encodeURIComponent(q)}` : ''}`); run(); }, 120);
  input.addEventListener('input', () => update());
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { update.flush(); const first = out.querySelector<HTMLAnchorElement>('a.result'); first?.focus(); }
  });
  const off = actions(root, {
    mod: (t) => { mod = t.dataset.module ?? ''; run(); },
    kind: (t) => { kind = t.dataset.kind ?? ''; run(); },
  });
  run();
  setTimeout(() => input.focus(), 0);
  return () => { off(); update.cancel(); };
}
