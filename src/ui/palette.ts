// Cmd/Ctrl+K command palette: commands, recent and pinned sections, and full-text search over all modules.
import type { App } from './app';
import { search, type SearchResult } from '../core';
import { esc, el, debounce } from './dom';
import { icon } from './icons';

export interface PaletteItem {
  id: string;
  group: string;
  title: string;
  sub?: string;      // plain text
  snippet?: string;  // safe HTML (from core search)
  icon: string;
  run(): void;
}

export class Palette {
  isOpen = false;
  items: PaletteItem[] = [];
  selected = 0;
  private back: HTMLElement | null = null;
  private input: HTMLInputElement | null = null;
  private list: HTMLElement | null = null;
  private prevFocus: HTMLElement | null = null;

  constructor(private app: App) {}

  open(initial = ''): void {
    if (this.isOpen) { this.input?.focus(); return; }
    this.isOpen = true;
    this.prevFocus = document.activeElement as HTMLElement | null;
    this.back = el(`<div class="palette-back" data-palette>
      <div class="palette" role="dialog" aria-modal="true" aria-label="Search">
        <div class="palette-input">${icon('search', 18)}
          <input type="text" role="combobox" aria-expanded="true" aria-controls="palette-list" aria-autocomplete="list"
            placeholder="Search notes, tools and sections, or type a command…" spellcheck="false" autocomplete="off" aria-label="Search">
          <kbd>Esc</kbd></div>
        <div class="palette-list" id="palette-list" role="listbox"></div>
        <div class="palette-foot"><span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>Shift</kbd>+<kbd>Enter</kbd> all results</span></div>
      </div></div>`);
    this.input = this.back.querySelector('input')!;
    this.list = this.back.querySelector('.palette-list')!;
    this.input.value = initial;
    const update = debounce(() => this.update(), 60);
    this.input.addEventListener('input', () => update());
    this.input.addEventListener('keydown', (e) => this.onKey(e, update));
    this.back.addEventListener('mousedown', (e) => { if (e.target === this.back) this.close(); });
    this.list.addEventListener('click', (e) => {
      const row = (e.target as HTMLElement).closest<HTMLElement>('[data-idx]');
      if (row) this.activate(Number(row.dataset.idx));
    });
    this.list.addEventListener('mousemove', (e) => {
      const row = (e.target as HTMLElement).closest<HTMLElement>('[data-idx]');
      if (row && Number(row.dataset.idx) !== this.selected) this.select(Number(row.dataset.idx), false);
    });
    document.body.appendChild(this.back);
    requestAnimationFrame(() => this.back?.classList.add('in'));
    this.update();
    this.input.focus();
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.back?.remove();
    this.back = this.input = this.list = null;
    this.prevFocus?.focus?.();
  }

  private onKey(e: KeyboardEvent, update: { flush(): void }): void {
    if (e.key === 'ArrowDown' || (e.key === 'n' && e.ctrlKey)) { e.preventDefault(); update.flush(); this.select(this.selected + 1); }
    else if (e.key === 'ArrowUp' || (e.key === 'p' && e.ctrlKey)) { e.preventDefault(); update.flush(); this.select(this.selected - 1); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      update.flush();
      if (e.shiftKey && this.input?.value.trim()) { const q = this.input.value.trim(); this.close(); this.app.navigate(`#/search?q=${encodeURIComponent(q)}`); }
      else this.activate(this.selected);
    } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.close(); }
    else if (e.key === 'Tab') e.preventDefault();
  }

  select(i: number, scroll = true): void {
    if (!this.items.length) return;
    this.selected = (i + this.items.length) % this.items.length;
    for (const r of Array.from(this.list?.querySelectorAll<HTMLElement>('[data-idx]') ?? [])) {
      const on = Number(r.dataset.idx) === this.selected;
      r.classList.toggle('sel', on);
      r.setAttribute('aria-selected', String(on));
      if (on) {
        this.input?.setAttribute('aria-activedescendant', r.id);
        if (scroll) r.scrollIntoView?.({ block: 'nearest' });
      }
    }
  }

  activate(i: number): void {
    const it = this.items[i];
    if (!it) return;
    this.close();
    it.run();
  }

  /** Recompute items for the current query and render. */
  update(): void {
    const q = (this.input?.value ?? '').trim();
    this.items = this.compute(q);
    this.selected = 0;
    this.render(q);
  }

  compute(q: string): PaletteItem[] {
    const app = this.app;
    const out: PaletteItem[] = [];
    const ql = q.toLowerCase();
    const cmds: PaletteItem[] = [
      { id: 'c-home', group: 'Go to', title: 'Home dashboard', icon: 'home', run: () => app.navigate('#/') },
      { id: 'c-review', group: 'Go to', title: 'Start a review session', icon: 'review', run: () => app.navigate('#/review') },
      { id: 'c-exam', group: 'Go to', title: 'Exam mode', icon: 'exam', run: () => app.navigate('#/exam') },
      { id: 'c-lib', group: 'Go to', title: 'Library', icon: 'book', run: () => app.navigate('#/m') },
      { id: 'c-ws', group: 'Go to', title: 'Split workspace', icon: 'split', run: () => app.navigate('#/workspace') },
      { id: 'c-notes', group: 'Go to', title: 'All notes', icon: 'notes', run: () => app.navigate('#/notes') },
      { id: 'c-settings', group: 'Go to', title: 'Settings', icon: 'settings', run: () => app.navigate('#/settings') },
      { id: 'c-theme', group: 'Go to', title: `Switch to ${app.state.settings.theme === 'dark' ? 'light' : 'dark'} theme`, icon: app.state.settings.theme === 'dark' ? 'sun' : 'moon', run: () => app.setTheme(app.state.settings.theme === 'dark' ? 'light' : 'dark') },
    ];
    if (!q) {
      const pins = app.state.pins.slice(-5).reverse();
      for (const p of pins) {
        const i = p.indexOf(':'); const m = p.slice(0, i), s = p.slice(i + 1);
        const mod = app.mod(m); if (!mod) continue;
        out.push({ id: 'p-' + p, group: 'Pinned', title: app.sectionTitle(m, s), sub: mod.title, icon: 'pin', run: () => app.openSection(m, s) });
      }
      const recent = Object.entries(app.state.visits).sort((a, b) => b[1] - a[1]).slice(0, 5);
      for (const [k] of recent) {
        const i = k.indexOf(':'); const m = k.slice(0, i), s = k.slice(i + 1);
        const mod = app.mod(m); if (!mod || pins.includes(k)) continue;
        out.push({ id: 'r-' + k, group: 'Recent', title: app.sectionTitle(m, s), sub: mod.title, icon: 'clock', run: () => app.openSection(m, s) });
      }
      for (const m of app.catalog.modules) out.push({ id: 'm-' + m.id, group: 'Modules', title: m.title, sub: `${m.sections.length} sections · ${m.tools.length} tools`, icon: 'book', run: () => app.navigate(`#/m/${encodeURIComponent(m.id)}`) });
      out.push(...cmds);
      return out;
    }
    out.push(...cmds.filter((c) => c.title.toLowerCase().includes(ql)));
    for (const m of app.catalog.modules) if (m.title.toLowerCase().includes(ql)) out.push({ id: 'm-' + m.id, group: 'Modules', title: m.title, sub: `${m.sections.length} sections`, icon: 'book', run: () => app.navigate(`#/m/${encodeURIComponent(m.id)}`) });
    const results = search(app.searchIndex(), q, 30);
    const groups = new Map<string, SearchResult[]>();
    for (const r of results) { const g = groups.get(r.moduleTitle) ?? []; g.push(r); groups.set(r.moduleTitle, g); }
    for (const [title, rs] of groups) {
      for (const r of rs) {
        out.push({
          id: `s-${r.module}-${r.section}-${r.anchor ?? ''}-${r.tool ?? ''}-${out.length}`,
          group: title,
          title: r.title,
          sub: r.kind === 'section' ? 'Section' : r.kind === 'tool' ? `Tool · ${r.sectionTitle}` : r.sectionTitle,
          snippet: r.kind === 'text' ? r.snippet : undefined,
          icon: r.kind === 'tool' ? 'tool' : r.kind === 'section' ? 'book' : 'notes',
          run: () => app.openSection(r.module, r.section, r.anchor),
        });
      }
    }
    return out;
  }

  private render(q: string): void {
    if (!this.list) return;
    if (!this.items.length) {
      this.list.innerHTML = `<div class="palette-empty">No matches for “${esc(q)}”. Try fewer or shorter words — the last word matches prefixes.</div>`;
      this.input?.removeAttribute('aria-activedescendant');
      return;
    }
    let html = '', group = '';
    this.items.forEach((it, i) => {
      if (it.group !== group) { group = it.group; html += `<div class="palette-group" role="presentation">${esc(group)}</div>`; }
      html += `<div class="palette-item${i === this.selected ? ' sel' : ''}" role="option" id="pi-${i}" data-idx="${i}" aria-selected="${i === this.selected}">
        <span class="pi-icon">${icon(it.icon, 16)}</span>
        <span class="pi-text"><span class="pi-title">${esc(it.title)}</span>${it.sub ? `<span class="pi-sub">${esc(it.sub)}</span>` : ''}${it.snippet ? `<span class="pi-snippet">${it.snippet}</span>` : ''}</span>
        <span class="pi-enter">${icon('arrowRight', 14)}</span></div>`;
    });
    this.list.innerHTML = html;
    this.input?.setAttribute('aria-activedescendant', 'pi-0');
  }
}
