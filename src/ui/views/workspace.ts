// Split workspace (#/workspace?a=<module>:<section>&b=<module>:<section>): two module panes side by side, each
// with its own module and section pickers, separated by a draggable splitter. Like the library it stays mounted
// for the app's lifetime (hidden when not shown), so the pane iframes are never reloaded on view switches.
import type { App } from '../app';
import type { Route } from '../router';
import type { CatalogModule } from '../../core';
import { esc, qs } from '../dom';
import type { FrameRec } from '../frames';
import { icon } from '../icons';

const SPLIT_KEY = 'studykit-ui-ws-split';
const PANES_KEY = 'studykit-ui-ws-panes';
/** Cached frames per pane (oldest evicted beyond this). */
export const WS_FRAMES_PER_PANE = 3;
export const SPLIT_MIN = 20;
export const SPLIT_MAX = 80;

type PaneId = 'a' | 'b';
interface PaneSel { module: string; section: string | null; }

function lsGet(k: string): string | null { try { return localStorage.getItem(k); } catch { return null; } }
function lsSet(k: string, v: string): void { try { localStorage.setItem(k, v); } catch { /* ignore */ } }

export function clampSplit(x: number): number {
  return Math.max(SPLIT_MIN, Math.min(SPLIT_MAX, Number.isFinite(x) ? x : 50));
}

/** Parse 'module:section' (section optional). */
export function parsePaneParam(v: string | null): PaneSel | null {
  if (!v) return null;
  const i = v.indexOf(':');
  const module = i < 0 ? v : v.slice(0, i);
  const section = i < 0 ? null : v.slice(i + 1) || null;
  return module ? { module, section } : null;
}

class Pane {
  sel: PaneSel | null = null;
  /** module id → frame, most recently used last. */
  readonly cache = new Map<string, FrameRec>();
  readonly el: HTMLElement;
  readonly box: HTMLElement;
  readonly modSel: HTMLSelectElement;
  readonly secSel: HTMLSelectElement;
  readonly loading: HTMLElement;

  constructor(readonly id: PaneId, private ws: WorkspaceView) {
    const app = ws.app;
    this.el = document.createElement('section');
    this.el.className = `ws-pane pane-${id}`;
    this.el.setAttribute('aria-label', id === 'a' ? 'Left pane' : 'Right pane');
    this.el.innerHTML = `<header class="ws-bar">
        <label class="sr-only" for="ws-mod-${id}">Module (${id === 'a' ? 'left' : 'right'})</label>
        <select class="select small" id="ws-mod-${id}" data-role="module">${app.catalog.modules.map((m) => `<option value="${esc(m.id)}">${esc(m.title)}</option>`).join('')}</select>
        <label class="sr-only" for="ws-sec-${id}">Section (${id === 'a' ? 'left' : 'right'})</label>
        <select class="select small" id="ws-sec-${id}" data-role="section"></select>
        <a class="icon-btn" data-role="open" title="Open in the library" aria-label="Open in the library">${icon('external', 16)}</a>
      </header>
      <div class="ws-frames frame-stack"><div class="frame-loading" data-role="loading"><div class="spinner"></div><span>Loading module…</span></div></div>`;
    this.box = qs(this.el, '.ws-frames');
    this.modSel = qs<HTMLSelectElement>(this.el, '[data-role=module]');
    this.secSel = qs<HTMLSelectElement>(this.el, '[data-role=section]');
    this.loading = qs(this.el, '[data-role=loading]');
    this.modSel.addEventListener('change', () => this.ws.setPane(this.id, { module: this.modSel.value, section: null }));
    this.secSel.addEventListener('change', () => { if (this.sel) this.ws.setPane(this.id, { module: this.sel.module, section: this.secSel.value }); });
  }

  /** Show `sel` (module + section) in this pane, creating / reusing a cached frame. */
  apply(sel: PaneSel, anchor?: string | null): void {
    const app = this.ws.app;
    const mod = app.mod(sel.module);
    if (!mod) return;
    const section = sel.section && mod.sections.some((s) => s.id === sel.section) ? sel.section : (mod.sections[0]?.id ?? null);
    this.sel = { module: mod.id, section };
    let rec = this.cache.get(mod.id);
    if (rec && !app.frames.frames.includes(rec)) { this.cache.delete(mod.id); rec = undefined; }
    if (!rec) {
      rec = app.frames.create(mod.id, 'workspace', this.box, `${mod.title} (${this.id === 'a' ? 'left' : 'right'} pane)`);
      const r = rec;
      void r.readyP.then(() => this.updateLoading());
      this.cache.set(mod.id, rec);
      while (this.cache.size > WS_FRAMES_PER_PANE) {
        const [oldMod, old] = this.cache.entries().next().value as [string, FrameRec];
        this.cache.delete(oldMod);
        app.frames.remove(old);
      }
    } else {
      this.cache.delete(mod.id); // move to most-recent
      this.cache.set(mod.id, rec);
    }
    for (const f of this.cache.values()) f.iframe.classList.toggle('active', f === rec);
    if (section && (rec.want !== section || rec.section !== section || anchor)) app.frames.goto(rec, section, anchor);
    this.renderPickers(mod);
    this.updateLoading();
  }

  current(): FrameRec | undefined { return this.sel ? this.cache.get(this.sel.module) : undefined; }

  /** A frame of this pane reported a section change. */
  onSection(rec: FrameRec, section: string): boolean {
    if (!this.sel || this.cache.get(this.sel.module) !== rec) return false;
    rec.want = section;
    if (this.sel.section === section) return false;
    this.sel = { module: rec.module, section };
    const mod = this.ws.app.mod(rec.module);
    if (mod) this.renderPickers(mod);
    return true;
  }

  owns(rec: FrameRec): boolean {
    for (const f of this.cache.values()) if (f === rec) return true;
    return false;
  }

  private renderPickers(mod: CatalogModule): void {
    this.modSel.value = mod.id;
    this.secSel.innerHTML = mod.sections.map((s) => `<option value="${esc(s.id)}">${esc(s.title)}</option>`).join('');
    if (this.sel?.section) this.secSel.value = this.sel.section;
    const open = qs<HTMLAnchorElement>(this.el, '[data-role=open]');
    open.href = `#/m/${encodeURIComponent(mod.id)}${this.sel?.section ? `/${encodeURIComponent(this.sel.section)}` : ''}`;
  }

  private updateLoading(): void {
    const rec = this.current();
    this.loading.hidden = !rec || rec.ready;
  }

  destroy(): void {
    for (const f of this.cache.values()) this.ws.app.frames.remove(f);
    this.cache.clear();
  }
}

export class WorkspaceView {
  visible = false;
  split: number;
  readonly panes: Record<PaneId, Pane>;
  private wsEl: HTMLElement;
  private splitter: HTMLElement;
  private offBus: () => void;

  constructor(readonly app: App, private host: HTMLElement) {
    this.split = clampSplit(Number(lsGet(SPLIT_KEY) ?? 50));
    host.innerHTML = `<div class="ws-empty page" hidden></div>
      <div class="ws" data-role="ws">
        <div class="ws-splitter" role="separator" aria-orientation="vertical" aria-label="Resize panes" tabindex="0"
          aria-valuemin="${SPLIT_MIN}" aria-valuemax="${SPLIT_MAX}" title="Drag to resize · double-click to reset"><span></span></div>
      </div>`;
    this.wsEl = qs(host, '[data-role=ws]');
    this.splitter = qs(host, '.ws-splitter');
    this.panes = { a: new Pane('a', this), b: new Pane('b', this) };
    this.wsEl.insertBefore(this.panes.a.el, this.splitter);
    this.wsEl.appendChild(this.panes.b.el);
    this.applySplit();
    this.installSplitter();
    this.offBus = app.bus.on('frameSection', ({ rec, section }) => {
      if (rec.role !== 'workspace') return;
      for (const p of [this.panes.a, this.panes.b]) {
        if (p.owns(rec) && p.onSection(rec, section)) { this.persist(); if (this.visible) this.syncHash(); }
      }
    });
  }

  show(route: Route): void {
    this.visible = true;
    this.host.hidden = false;
    const mods = this.app.catalog.modules;
    const empty = qs(this.host, '.ws-empty');
    if (!mods.length) {
      empty.hidden = false; this.wsEl.hidden = true;
      empty.innerHTML = `<div class="empty big">${icon('split', 40)}<h1>No modules</h1><p>Run <code>npm run sync</code> to build them.</p></div>`;
      return;
    }
    empty.hidden = true; this.wsEl.hidden = false;
    const saved = this.saved();
    const valid = (p: PaneSel | null | undefined): PaneSel | null => (p && this.app.mod(p.module) ? p : null);
    const a = valid(parsePaneParam(route.query.get('a'))) ?? valid(this.panes.a.sel) ?? valid(saved.a) ?? { module: mods[0].id, section: null };
    const bDefault = { module: (mods[1] ?? mods[0]).id, section: null };
    const b = valid(parsePaneParam(route.query.get('b'))) ?? valid(this.panes.b.sel) ?? valid(saved.b) ?? bDefault;
    this.panes.a.apply(a, route.query.get('aa'));
    this.panes.b.apply(b, route.query.get('ba'));
    this.persist();
    this.syncHash();
  }

  hide(): void {
    if (!this.visible) return;
    this.visible = false;
    this.host.hidden = true;
  }

  setPane(id: PaneId, sel: PaneSel): void {
    this.panes[id].apply(sel);
    this.persist();
    this.syncHash();
  }

  /** The hash describing the current panes. */
  hash(): string {
    const enc = (p: PaneSel | null) => (p ? encodeURIComponent(`${p.module}:${p.section ?? ''}`) : '');
    return `#/workspace?a=${enc(this.panes.a.sel)}&b=${enc(this.panes.b.sel)}`;
  }

  private syncHash(): void {
    if (this.visible) this.app.replaceHash(this.hash());
  }

  private saved(): { a?: PaneSel; b?: PaneSel } {
    try { const v = JSON.parse(lsGet(PANES_KEY) ?? '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
  }

  private persist(): void {
    lsSet(PANES_KEY, JSON.stringify({ a: this.panes.a.sel, b: this.panes.b.sel }));
  }

  setSplit(pct: number): void {
    this.split = clampSplit(pct);
    this.applySplit();
    lsSet(SPLIT_KEY, String(Math.round(this.split * 10) / 10));
  }

  private applySplit(): void {
    this.wsEl.style.setProperty('--ws-split', `${this.split}%`);
    this.wsEl.style.gridTemplateColumns = `minmax(0, ${this.split}fr) 10px minmax(0, ${100 - this.split}fr)`;
    this.splitter.setAttribute('aria-valuenow', String(Math.round(this.split)));
  }

  private installSplitter(): void {
    const s = this.splitter;
    let dragging = false;
    const move = (clientX: number) => {
      const r = this.wsEl.getBoundingClientRect();
      if (r.width > 0) this.setSplit(((clientX - r.left) / r.width) * 100);
    };
    const onMove = (e: PointerEvent | MouseEvent) => { if (dragging) { e.preventDefault(); move(e.clientX); } };
    const onUp = () => {
      if (!dragging) return;
      dragging = false;
      this.wsEl.classList.remove('dragging');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    const onDown = (e: PointerEvent | MouseEvent) => {
      if ((e as MouseEvent).button !== undefined && (e as MouseEvent).button !== 0) return;
      e.preventDefault();
      if (dragging) return;
      dragging = true;
      // iframes swallow pointer events while dragging over them: the .dragging class disables them
      this.wsEl.classList.add('dragging');
      const pe = typeof PointerEvent !== 'undefined' && e instanceof PointerEvent;
      window.addEventListener(pe ? 'pointermove' : 'mousemove', onMove as EventListener);
      window.addEventListener(pe ? 'pointerup' : 'mouseup', onUp);
    };
    if (typeof PointerEvent !== 'undefined') s.addEventListener('pointerdown', onDown);
    else s.addEventListener('mousedown', onDown);
    s.addEventListener('dblclick', () => this.setSplit(50));
    s.addEventListener('keydown', (e) => {
      const step = e.shiftKey ? 10 : 2;
      if (e.key === 'ArrowLeft') { e.preventDefault(); this.setSplit(this.split - step); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); this.setSplit(this.split + step); }
      else if (e.key === 'Home') { e.preventDefault(); this.setSplit(SPLIT_MIN); }
      else if (e.key === 'End') { e.preventDefault(); this.setSplit(SPLIT_MAX); }
      else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.setSplit(50); }
    });
  }

  destroy(): void {
    this.offBus();
    this.panes.a.destroy();
    this.panes.b.destroy();
  }
}
