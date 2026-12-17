// All notes: filter, preview, jump to the section, delete.
import type { App } from '../app';
import type { Route } from '../router';
import { setNote } from '../../core';
import { actions, esc, plural, relTime } from '../dom';
import { icon } from '../icons';
import { emptyState } from '../illustrations';
import { renderMarkdown } from '../markdown';
import { modal } from '../toast';

export function renderNotes(app: App, root: HTMLElement, _route: Route): () => void {
  let filter = '';
  root.innerHTML = `<header class="page-head"><div><h1>Notes</h1><p class="muted" data-role="count"></p></div>
    <div class="row gap-s"><input class="input" type="search" placeholder="Filter notes" aria-label="Filter notes" data-role="filter">
    <button class="btn" data-action="export">${icon('download', 16)} Export Markdown</button></div></header>
    <div class="notes-grid" data-role="list"></div>`;
  const list = root.querySelector<HTMLElement>('[data-role=list]')!;
  const all = () => Object.entries(app.state.notes).map(([k, text]) => {
    const i = k.indexOf(':'); const m = k.slice(0, i), s = k.slice(i + 1);
    return { key: k, module: m, section: s, text, moduleTitle: app.mod(m)?.title ?? m, sectionTitle: app.sectionTitle(m, s), at: app.state.visits[k] ?? 0 };
  }).sort((a, b) => a.moduleTitle.localeCompare(b.moduleTitle) || (app.mod(a.module)?.sections.findIndex((x) => x.id === a.section) ?? 0) - (app.mod(b.module)?.sections.findIndex((x) => x.id === b.section) ?? 0));
  const draw = () => {
    const notes = all();
    const f = filter.toLowerCase();
    const shown = notes.filter((n) => !f || n.text.toLowerCase().includes(f) || n.sectionTitle.toLowerCase().includes(f) || n.moduleTitle.toLowerCase().includes(f));
    root.querySelector('[data-role=count]')!.textContent = `${plural(notes.length, 'note')} across ${plural(new Set(notes.map((n) => n.module)).size, 'module')}`;
    if (!notes.length) {
      list.innerHTML = emptyState({ art: 'notes', big: true, title: 'No notes yet', body: 'Open any section in the <a href="#/m">Library</a> and press <kbd>n</kbd> (or the pencil button) to write notes beside it. Markdown is supported.',
        actions: `<a class="btn primary" href="#/m">${icon('book', 16)} Open the library</a>` });
      return;
    }
    if (!shown.length) { list.innerHTML = `<p class="empty-inline">No note matches “${esc(filter)}”.</p>`; return; }
    let html = '', mod = '';
    for (const n of shown) {
      if (n.moduleTitle !== mod) { mod = n.moduleTitle; html += `<h2 class="notes-module">${esc(mod)}</h2>`; }
      html += `<article class="card note-card">
        <header><a href="#/m/${encodeURIComponent(n.module)}/${encodeURIComponent(n.section)}" class="note-title">${esc(n.sectionTitle)}</a>
        <span class="muted small">${n.at ? `visited ${esc(relTime(n.at, app.now()))}` : ''}</span>
        <span class="row gap-s"><a class="icon-btn" href="#/m/${encodeURIComponent(n.module)}/${encodeURIComponent(n.section)}" title="Open section" aria-label="Open section">${icon('external', 16)}</a>
        <button class="icon-btn" data-action="del" data-key="${esc(n.key)}" title="Delete note" aria-label="Delete note">${icon('trash', 16)}</button></span></header>
        <div class="md">${renderMarkdown(n.text)}</div></article>`;
    }
    list.innerHTML = html;
  };
  root.querySelector<HTMLInputElement>('[data-role=filter]')!.addEventListener('input', (e) => { filter = (e.target as HTMLInputElement).value; draw(); });
  const off = actions(root, {
    del: async (t) => {
      const k = t.dataset.key!; const i = k.indexOf(':');
      const ok = await modal({ title: 'Delete this note?', body: `<p>${esc(app.sectionTitle(k.slice(0, i), k.slice(i + 1)))}</p>`, confirm: 'Delete', danger: true });
      if (ok) { app.commit((s) => setNote(s, k.slice(0, i), k.slice(i + 1), '')); draw(); app.toast('Note deleted', 'ok'); }
    },
    export: () => {
      const notes = all();
      if (!notes.length) { app.toast('No notes to export'); return; }
      let md = `# StudyKit notes\n\n`, mod = '';
      for (const n of notes) { if (n.moduleTitle !== mod) { mod = n.moduleTitle; md += `\n## ${mod}\n\n`; } md += `### ${n.sectionTitle}\n\n${n.text.trim()}\n\n`; }
      download('studykit-notes.md', md, 'text/markdown');
    },
  });
  draw();
  return off;
}

export function download(name: string, text: string, type = 'application/json'): void {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
