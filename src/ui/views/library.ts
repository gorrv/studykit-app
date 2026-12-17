// Library: the app's section list, a cached iframe per module, and a notes drawer. Kept mounted for the app's
// lifetime so module iframes are never reloaded when the user switches views.
import type { App } from '../app';
import type { Route } from '../router';
import type { CatalogModule } from '../../core';
import { isPinned, moduleStats, sectionKey, setNote, togglePin } from '../../core';
import { actions, debounce, esc, pct, plural, qs } from '../dom';
import type { FrameRec } from '../frames';
import { icon } from '../icons';
import { renderMarkdown } from '../markdown';
import { ring } from '../charts';
import { moduleLook, modStyle } from '../modules';

const NOTES_OPEN_KEY = 'studykit-ui-notes-open';
const NOTES_MODE_KEY = 'studykit-ui-notes-mode';
const SIDE_KEY = 'studykit-ui-side-collapsed';

type NotesMode = 'write' | 'preview' | 'split';

function lsGet(k: string): string | null { try { return localStorage.getItem(k); } catch { return null; } }
function lsSet(k: string, v: string): void { try { localStorage.setItem(k, v); } catch { /* ignore */ } }

export class LibraryView {
  module: string | null = null;
  section: string | null = null;
  visible = false;
  private indexEl: HTMLElement;
  private libEl: HTMLElement;
  private stack: HTMLElement;
  private listEl: HTMLElement;
  private filterEl: HTMLInputElement;
  private notesEl: HTMLElement;
  private textarea: HTMLTextAreaElement;
  private previewEl: HTMLElement;
  private notesOpen: boolean;
  private notesMode: NotesMode;
  private saveNote: ReturnType<typeof debounce<[string, string, string]>>;

  constructor(private app: App, private host: HTMLElement) {
    this.notesOpen = lsGet(NOTES_OPEN_KEY) === '1';
    const m = lsGet(NOTES_MODE_KEY);
    this.notesMode = m === 'preview' || m === 'split' ? m : 'write';
    host.innerHTML = `
      <div class="lib-index page" hidden></div>
      <div class="lib" hidden>
        <aside class="lib-side" aria-label="Sections">
          <div class="lib-side-head">
            <label class="sr-only" for="lib-module">Module</label>
            <select id="lib-module" class="select" data-role="module">${app.catalog.modules.map((mm) => `<option value="${esc(mm.id)}">${esc(mm.title)}</option>`).join('')}</select>
            <div class="lib-progress" data-role="progress"></div>
            <input class="input small" type="search" placeholder="Filter sections" aria-label="Filter sections" data-role="filter">
          </div>
          <nav class="lib-list" data-role="list"></nav>
        </aside>
        <section class="lib-center">
          <div class="lib-bar">
            <button class="icon-btn" data-action="side" title="Toggle section list" aria-label="Toggle section list">${icon('sidebar', 18)}</button>
            <div class="crumbs" data-role="crumbs"></div>
            <div class="lib-bar-actions">
              <button class="icon-btn" data-action="prev" title="Previous section ([)" aria-label="Previous section">${icon('arrowLeft', 18)}</button>
              <button class="icon-btn" data-action="next" title="Next section (])" aria-label="Next section">${icon('arrowRight', 18)}</button>
              <button class="icon-btn" data-action="pin" title="Pin section (p)" aria-label="Pin section" aria-pressed="false">${icon('pin', 18)}</button>
              <button class="icon-btn" data-action="split" title="Open in split workspace" aria-label="Open in split workspace">${icon('split', 18)}</button>
              <button class="icon-btn" data-action="notes" title="Notes (n)" aria-label="Toggle notes" aria-pressed="false">${icon('edit', 18)}</button>
            </div>
          </div>
          <div class="frame-stack" data-role="stack"><div class="frame-loading" data-role="loading"><div class="spinner"></div><span>Loading module…</span></div></div>
        </section>
        <aside class="lib-notes" aria-label="Notes" data-role="notes">
          <header>
            <div><span class="eyebrow">Notes</span><strong data-role="note-title"></strong></div>
            <div class="seg" role="tablist" aria-label="Notes mode">
              <button role="tab" data-action="mode" data-mode="write">Write</button>
              <button role="tab" data-action="mode" data-mode="split">Both</button>
              <button role="tab" data-action="mode" data-mode="preview">Preview</button>
            </div>
            <button class="icon-btn" data-action="notes" aria-label="Close notes">${icon('x', 16)}</button>
          </header>
          <div class="notes-body">
            <textarea class="note-input" data-role="note" spellcheck="true" aria-label="Notes for this section"
              placeholder="Write notes for this section. Markdown works: # heading, **bold**, *italic*, \`code\`, - lists, [links](https://…)"></textarea>
            <div class="note-preview md" data-role="preview" aria-live="polite"></div>
          </div>
          <footer class="muted small"><span data-role="note-status">Saved automatically</span><a href="#/notes">All notes ${icon('chevronRight', 12)}</a></footer>
        </aside>
      </div>`;
    this.indexEl = qs(host, '.lib-index');
    this.libEl = qs(host, '.lib');
    this.stack = qs(host, '[data-role=stack]');
    this.listEl = qs(host, '[data-role=list]');
    this.filterEl = qs<HTMLInputElement>(host, '[data-role=filter]');
    this.notesEl = qs(host, '[data-role=notes]');
    this.textarea = qs<HTMLTextAreaElement>(host, '[data-role=note]');
    this.previewEl = qs(host, '[data-role=preview]');
    if (lsGet(SIDE_KEY) === '1') this.libEl.classList.add('side-collapsed');

    this.saveNote = debounce((module: string, section: string, text: string) => {
      this.app.commit((s) => setNote(s, module, section, text));
      this.setStatus('Saved');
    }, 400);

    actions(this.libEl, {
      side: () => { this.libEl.classList.toggle('side-collapsed'); lsSet(SIDE_KEY, this.libEl.classList.contains('side-collapsed') ? '1' : '0'); },
      prev: () => this.step(-1),
      next: () => this.step(1),
      pin: () => this.togglePin(),
      notes: () => this.toggleNotes(),
      split: () => { if (this.module && this.section) this.app.navigate(`#/workspace?a=${encodeURIComponent(this.module + ':' + this.section)}`); },
      mode: (t) => this.setMode((t.dataset.mode as NotesMode) ?? 'write'),
      go: (t, ev) => { ev.preventDefault(); if (this.module && t.dataset.section) this.app.openSection(this.module, t.dataset.section); },
      pinrow: (t, ev) => { ev.preventDefault(); ev.stopPropagation(); if (this.module && t.dataset.section) { this.app.commit((s) => togglePin(s, this.module!, t.dataset.section!)); } },
    });
    qs<HTMLSelectElement>(host, '[data-role=module]').addEventListener('change', (e) => this.app.navigate(`#/m/${encodeURIComponent((e.target as HTMLSelectElement).value)}`));
    this.filterEl.addEventListener('input', () => this.renderList());
    this.filterEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { const first = this.listEl.querySelector<HTMLElement>('[data-section]'); if (first && this.module) this.app.openSection(this.module, first.dataset.section!); }
      if (e.key === 'Escape') { this.filterEl.value = ''; this.renderList(); }
    });
    this.textarea.addEventListener('input', () => {
      if (!this.module || !this.section) return;
      this.setStatus('Saving…');
      this.saveNote(this.module, this.section, this.textarea.value);
      if (this.notesMode !== 'write') this.previewEl.innerHTML = this.previewHtml(this.textarea.value);
    });
    this.textarea.addEventListener('blur', () => this.saveNote.flush());

    app.bus.on('frameSection', ({ rec, section }) => this.onFrameSection(rec, section));
    app.bus.on('state', () => { if (this.visible && this.module) { this.renderList(); this.renderBar(); } });
    this.applyNotesUi();
  }

  // ------------------------------------------------------------ show / hide
  show(route: Route): void {
    this.visible = true;
    this.host.hidden = false;
    const [modId, secId] = route.parts;
    if (!modId) { this.showIndex(); return; }
    const mod = this.app.mod(modId);
    if (!mod) {
      this.indexEl.hidden = false; this.libEl.hidden = true;
      this.indexEl.innerHTML = `<div class="empty big"><h1>Unknown module</h1><p>“${esc(modId)}” is not in the catalog.</p><a class="btn primary" href="#/m">Back to the library</a></div>`;
      return;
    }
    this.indexEl.hidden = true;
    this.libEl.hidden = false;
    let section = secId && mod.sections.some((s) => s.id === secId) ? secId : null;
    if (!section) section = this.lastSectionOf(mod) ?? mod.sections[0]?.id ?? null;
    const anchor = route.query.get('a');
    if (this.module && this.section && (this.module !== mod.id || this.section !== section)) this.saveNote.flush();
    const changedModule = this.module !== mod.id;
    this.module = mod.id;
    this.section = section;
    if (section && (!secId || secId !== section)) this.app.replaceHash(`#/m/${encodeURIComponent(mod.id)}/${encodeURIComponent(section)}`);

    const rec = this.frameFor(mod);
    for (const f of this.app.frames.frames) if (f.role === 'library') f.iframe.classList.toggle('active', f === rec);
    if (section && (rec.want !== section || rec.section !== section || anchor)) this.app.frames.goto(rec, section, anchor);
    this.updateLoading(rec);

    if (changedModule) { this.filterEl.value = ''; qs<HTMLSelectElement>(this.host, '[data-role=module]').value = mod.id; }
    this.renderList();
    this.renderBar();
    this.loadNote();
  }

  hide(): void {
    if (!this.visible) return;
    this.saveNote.flush();
    this.visible = false;
    this.host.hidden = true;
  }

  current(): FrameRec | undefined {
    return this.module ? this.app.frames.find(this.module, 'library') : undefined;
  }

  private frameFor(mod: CatalogModule): FrameRec {
    let rec = this.app.frames.find(mod.id, 'library');
    if (!rec) {
      // a hidden worker for this module already loaded the page: keep using it for exams, make a visible one here
      rec = this.app.frames.create(mod.id, 'library', this.stack, mod.title);
      void rec.readyP.then(() => this.updateLoading(rec!));
    }
    return rec;
  }

  private updateLoading(rec: FrameRec): void {
    const loading = this.stack.querySelector<HTMLElement>('[data-role=loading]');
    if (loading) loading.hidden = rec.ready || this.current() !== rec;
  }

  private lastSectionOf(mod: CatalogModule): string | null {
    let best: string | null = null, at = -1;
    for (const s of mod.sections) { const t = this.app.state.visits[sectionKey(mod.id, s.id)]; if (t !== undefined && t > at) { at = t; best = s.id; } }
    return best;
  }

  private onFrameSection(rec: FrameRec, section: string): void {
    if (rec.role !== 'library' || rec.module !== this.module || !this.visible) return;
    if (rec.want && rec.want !== section && !rec.ready) return;
    rec.want = section;
    if (section === this.section) return;
    this.saveNote.flush();
    this.section = section;
    this.app.replaceHash(`#/m/${encodeURIComponent(rec.module)}/${encodeURIComponent(section)}`);
    this.renderList();
    this.renderBar();
    this.loadNote();
  }

  // ------------------------------------------------------------ index
  private showIndex(): void {
    this.indexEl.hidden = false;
    this.libEl.hidden = true;
    const s = this.app.state, now = this.app.now();
    const stats = moduleStats(s, this.app.catalog, now);
    const pins = s.pins.map((p) => { const i = p.indexOf(':'); return { m: p.slice(0, i), sec: p.slice(i + 1) }; }).filter((p) => this.app.mod(p.m));
    this.indexEl.innerHTML = `<header class="page-head"><div><h1>Library</h1><p class="muted">${this.app.catalog.modules.length} modules · ${this.app.catalog.modules.reduce((a, m) => a + m.tools.length, 0)} interactive tools</p></div></header>
      ${pins.length ? `<section class="card"><header class="card-head"><h2>${icon('pin', 18)} Pinned</h2></header><div class="pin-list">${pins.map((p) => `<a class="pin-chip" href="#/m/${encodeURIComponent(p.m)}/${encodeURIComponent(p.sec)}"><strong>${esc(this.app.sectionTitle(p.m, p.sec))}</strong><span class="muted small">${esc(this.app.mod(p.m)!.title)}</span></a>`).join('')}</div></section>` : ''}
      <div class="lib-cards">${this.app.catalog.modules.map((m) => {
        const st = stats.find((x) => x.module === m.id)!;
        const read = st.totalSections ? st.visitedSections / st.totalSections : 0;
        const topics = m.sections.filter((x) => x.kind === 'topic');
        return `<a class="card lib-card mod-accent" href="#/m/${encodeURIComponent(m.id)}" style="${modStyle(m.id)}">
          <div class="lib-card-top"><span class="mod-badge">${icon(moduleLook(m.id).icon, 20)}</span>${ring(read, { size: 54, stroke: 6, color: 'var(--mod)', title: `${Math.round(read * 100)}% of sections visited` })}
            <div><h3>${esc(m.title)}</h3><span class="muted small">${m.year ? `Year ${m.year} · ` : ''}${plural(topics.length, 'topic')} · ${plural(m.tools.length, 'tool')} · ${plural(m.quizTopics.length, 'quiz topic')}</span></div></div>
          <ol class="lib-card-topics">${topics.slice(0, 5).map((t) => `<li class="${s.visits[sectionKey(m.id, t.id)] ? 'seen' : ''}">${esc(t.title)}</li>`).join('')}${topics.length > 5 ? `<li class="more">+ ${topics.length - 5} more</li>` : ''}</ol>
          <span class="muted small">${st.attempts ? `${pct(st.accuracy)} right over ${plural(st.attempts, 'answer')}` : 'Not practised yet'}</span>
        </a>`;
      }).join('')}</div>`;
  }

  // ------------------------------------------------------------ sidebar & bar
  renderList(): void {
    const mod = this.module ? this.app.mod(this.module) : undefined;
    if (!mod) return;
    const s = this.app.state;
    const f = this.filterEl.value.trim().toLowerCase();
    const toolsBy = new Map<string, number>();
    for (const t of mod.tools) toolsBy.set(t.section, (toolsBy.get(t.section) ?? 0) + 1);
    const row = (sec: CatalogModule['sections'][number]) => {
      const key = sectionKey(mod.id, sec.id);
      const seen = s.visits[key] !== undefined, pinned = s.pins.includes(key), note = !!s.notes[key];
      const tools = toolsBy.get(sec.id) ?? 0;
      const cur = sec.id === this.section;
      return `<div class="lib-row${cur ? ' current' : ''} kind-${sec.kind}">
        <a href="#/m/${encodeURIComponent(mod.id)}/${encodeURIComponent(sec.id)}" class="lib-row-link" data-action="go" data-section="${esc(sec.id)}"${cur ? ' aria-current="page"' : ''}>
        <span class="tick${seen ? ' on' : ''}" title="${seen ? 'Visited' : 'Not visited yet'}">${seen ? icon('check', 12) : ''}</span>
        <span class="lib-row-title">${esc(sec.title)}</span>
        <span class="lib-row-meta">${note ? `<span class="dot-note" title="Has notes">${icon('edit', 12)}</span>` : ''}${tools ? `<span class="tool-count" title="${plural(tools, 'interactive tool')}">${icon('tool', 11)}${tools}</span>` : ''}</span></a>
        <button class="pin-btn${pinned ? ' on' : ''}" data-action="pinrow" data-section="${esc(sec.id)}" aria-label="${pinned ? 'Unpin' : 'Pin'} ${esc(sec.title)}" title="${pinned ? 'Unpin' : 'Pin'}">${icon('pin', 13)}</button>
      </div>`;
    };
    const match = (sec: CatalogModule['sections'][number]) => !f || sec.title.toLowerCase().includes(f) || sec.id.toLowerCase().includes(f);
    const pinned = mod.sections.filter((x) => s.pins.includes(sectionKey(mod.id, x.id)) && match(x));
    const all = mod.sections.filter(match);
    this.listEl.innerHTML = (pinned.length ? `<div class="lib-group">Pinned</div>${pinned.map(row).join('')}` : '')
      + `<div class="lib-group">Sections</div>` + (all.length ? all.map(row).join('') : `<p class="empty-inline small">No section matches “${esc(f)}”.</p>`);
    const visited = mod.sections.filter((x) => s.visits[sectionKey(mod.id, x.id)] !== undefined).length;
    qs(this.host, '.lib-side').setAttribute('style', modStyle(mod.id));
    qs(this.host, '[data-role=progress]').innerHTML = `<div class="meter mod"><span style="width:${mod.sections.length ? Math.round((100 * visited) / mod.sections.length) : 0}%"></span></div><span class="muted small">${visited}/${mod.sections.length} sections visited</span>`;
  }

  private renderBar(): void {
    const mod = this.module ? this.app.mod(this.module) : undefined;
    if (!mod || !this.section) return;
    const title = this.app.sectionTitle(mod.id, this.section);
    qs(this.host, '[data-role=crumbs]').innerHTML = `<a href="#/m">Library</a>${icon('chevronRight', 14)}<a href="#/m/${encodeURIComponent(mod.id)}">${esc(mod.title)}</a>${icon('chevronRight', 14)}<strong>${esc(title)}</strong>`;
    const pinned = isPinned(this.app.state, mod.id, this.section);
    const pinBtn = qs(this.host, '[data-action=pin]');
    pinBtn.classList.toggle('on', pinned);
    pinBtn.setAttribute('aria-pressed', String(pinned));
    pinBtn.title = pinned ? 'Unpin section (p)' : 'Pin section (p)';
    qs(this.host, '[data-role=note-title]').textContent = title;
  }

  private step(d: number): void {
    const mod = this.module ? this.app.mod(this.module) : undefined;
    if (!mod || !this.section) return;
    const i = mod.sections.findIndex((s) => s.id === this.section);
    const n = mod.sections[i + d];
    if (n) this.app.openSection(mod.id, n.id);
  }

  private togglePin(): void {
    if (!this.module || !this.section) return;
    const m = this.module, s = this.section;
    this.app.commit((st) => togglePin(st, m, s));
    this.app.toast(isPinned(this.app.state, m, s) ? 'Pinned' : 'Unpinned', 'ok', 1400);
  }

  // ------------------------------------------------------------ notes
  private loadNote(): void {
    if (!this.module || !this.section) return;
    const text = this.app.state.notes[sectionKey(this.module, this.section)] ?? '';
    if (document.activeElement !== this.textarea || this.textarea.value !== text) this.textarea.value = text;
    this.previewEl.innerHTML = this.previewHtml(text);
    this.setStatus(text ? 'Saved automatically' : 'No notes yet');
  }

  private previewHtml(text: string): string {
    return text.trim() ? renderMarkdown(text) : `<p class="muted">Nothing to preview yet.</p>`;
  }

  private setStatus(t: string): void { qs(this.host, '[data-role=note-status]').textContent = t; }

  toggleNotes(open = !this.notesOpen): void {
    this.notesOpen = open;
    lsSet(NOTES_OPEN_KEY, open ? '1' : '0');
    this.applyNotesUi();
    if (open && this.notesMode !== 'preview') setTimeout(() => this.textarea.focus(), 50);
  }

  private setMode(m: NotesMode): void {
    this.notesMode = m;
    lsSet(NOTES_MODE_KEY, m);
    this.previewEl.innerHTML = this.previewHtml(this.textarea.value);
    this.applyNotesUi();
  }

  private applyNotesUi(): void {
    this.libEl.classList.toggle('notes-open', this.notesOpen);
    this.notesEl.dataset.mode = this.notesMode;
    const b = qs(this.host, '.lib-bar [data-action=notes]');
    b.classList.toggle('on', this.notesOpen);
    b.setAttribute('aria-pressed', String(this.notesOpen));
    for (const t of Array.from(this.notesEl.querySelectorAll<HTMLElement>('[data-mode]'))) t.setAttribute('aria-selected', String(t.dataset.mode === this.notesMode));
  }

  onKey(e: KeyboardEvent): void {
    if (e.key === '[') { e.preventDefault(); this.step(-1); }
    else if (e.key === ']') { e.preventDefault(); this.step(1); }
    else if (e.key === 'n') { e.preventDefault(); this.toggleNotes(); }
    else if (e.key === 'p') { e.preventDefault(); this.togglePin(); }
  }
}
