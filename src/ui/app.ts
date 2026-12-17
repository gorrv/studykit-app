// The application shell: state, persistence, frames, routing, nav rail, palette, shortcuts.
import type { AppState, Catalog, CatalogModule, SearchIndex } from '../core';
import { buildIndex, celebrations, createAutosave, createBus, recordAttempt, recordVisit, saveState, type Autosave, type Bus, type Celebration } from '../core';
import { actions, el, esc, qs } from './dom';
import { FrameHost, type BridgeMessage, type FrameRec } from './frames';
import { icon } from './icons';
import { parseRoute, type Route, type RouteName } from './router';
import { modal, toastHost, type ToastKind } from './toast';
import { Palette } from './palette';
import { installShortcuts, SHORTCUTS } from './shortcuts';
import { LibraryView } from './views/library';
import { renderHome } from './views/home';
import { renderReview, ReviewSession } from './views/review';
import { renderExam, ExamController } from './views/exam';
import { renderSearchPage } from './views/search';
import { WorkspaceView } from './views/workspace';
import { renderNotes } from './views/notes';
import { renderSettings } from './views/settings';
import { renderFocus } from './views/focus';
import { renderStats } from './views/stats';
import { FocusController } from './focus';
import { Tour } from './tour';

export interface UiEvents extends Record<string, unknown> {
  state: AppState;
  frameSection: { rec: FrameRec; section: string };
  attempt: { module: string; topicKey: string; ok: boolean };
  celebrate: Celebration;
}

export interface AppOptions {
  root: HTMLElement;
  catalog: Catalog;
  state: AppState;
  now?: () => number;
  save?: (s: AppState) => Promise<void>;
  autosaveMs?: number;
  /** Frame request timeouts (tests use small values). */
  readyTimeoutMs?: number;
  requestTimeoutMs?: number;
  /** Show the first-run tour when settings.onboarded is false (default true; tests turn it off). */
  tour?: boolean;
}

type Cleanup = void | (() => void);
export type ViewFn = (app: App, el: HTMLElement, route: Route) => Cleanup;

const NAV: { name: RouteName; hash: string; label: string; icon: string; key: string }[] = [
  { name: 'home', hash: '#/', label: 'Home', icon: 'home', key: 'g h' },
  { name: 'library', hash: '#/m', label: 'Library', icon: 'book', key: 'g l' },
  { name: 'review', hash: '#/review', label: 'Review', icon: 'review', key: 'g r' },
  { name: 'focus', hash: '#/focus', label: 'Focus', icon: 'timer', key: 'g f' },
  { name: 'exam', hash: '#/exam', label: 'Exam', icon: 'exam', key: 'g e' },
  { name: 'stats', hash: '#/stats', label: 'Stats', icon: 'chart', key: 'g a' },
  { name: 'workspace', hash: '#/workspace', label: 'Workspace', icon: 'split', key: 'g w' },
  { name: 'notes', hash: '#/notes', label: 'Notes', icon: 'notes', key: 'g n' },
  { name: 'search', hash: '#/search', label: 'Search', icon: 'search', key: '/' },
];

const VIEWS: Partial<Record<RouteName, ViewFn>> = {
  home: renderHome,
  review: renderReview,
  exam: renderExam,
  search: renderSearchPage,
  notes: renderNotes,
  settings: renderSettings,
  focus: renderFocus,
  stats: renderStats,
};

export class App {
  readonly root: HTMLElement;
  readonly catalog: Catalog;
  readonly bus: Bus<UiEvents> = createBus<UiEvents>();
  readonly frames: FrameHost;
  readonly autosave: Autosave;
  readonly now: () => number;
  readonly palette: Palette;
  readonly library: LibraryView;
  readonly workspace: WorkspaceView;
  readonly focusTimer: FocusController;
  readonly tour: Tour;
  readonly toast: (text: string, kind?: ToastKind, ms?: number) => void;
  route: Route = parseRoute('#/');
  review: ReviewSession | null = null;
  exam: ExamController | null = null;

  private _state: AppState;
  private _index: SearchIndex | null = null;
  private pageEl: HTMLElement;
  private mainEl: HTMLElement;
  private cleanup: Cleanup = undefined;
  private lastHash: string | null = null;
  private disposers: (() => void)[] = [];
  private showTour: boolean;
  private enterTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(o: AppOptions) {
    this.root = o.root;
    this.catalog = o.catalog;
    this._state = o.state;
    this.now = o.now ?? (() => Date.now());
    this.showTour = o.tour !== false;
    this.autosave = createAutosave(() => this._state, o.autosaveMs ?? 800, o.save ?? saveState);

    this.root.innerHTML = '';
    this.root.classList.add('app');
    const rail = el(`<nav class="rail" aria-label="Main">
      <a class="rail-logo" href="#/" aria-label="StudyKit home"><span class="logo-mark">S</span></a>
      <ul>${NAV.map((n) => `<li><a class="rail-item" href="${n.hash}" data-route="${n.name}" title="${esc(n.label)} (${esc(n.key)})" aria-label="${esc(n.label)}">${icon(n.icon, 20)}<span>${esc(n.label)}</span></a></li>`).join('')}</ul>
      <a class="focus-pill" href="#/focus" hidden aria-label="Focus timer"><span class="focus-pill-dot"></span><span class="focus-pill-time">0:00</span></a>
      <div class="rail-bottom">
        <button class="rail-item" data-action="theme" title="Toggle theme" aria-label="Toggle theme">${icon('moon', 20, 'when-dark')}${icon('sun', 20, 'when-light')}<span>Theme</span></button>
        <button class="rail-item" data-action="help" title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts">${icon('keyboard', 20)}<span>Keys</span></button>
        <a class="rail-item" href="#/settings" data-route="settings" title="Settings" aria-label="Settings">${icon('settings', 20)}<span>Settings</span></a>
      </div>
    </nav>`);
    this.mainEl = el(`<main class="main" id="main"></main>`);
    this.pageEl = el(`<div class="page" tabindex="-1"></div>`);
    const libEl = el(`<div class="library-host" hidden></div>`);
    const wsEl = el(`<div class="workspace-host" hidden></div>`);
    const park = el(`<div class="frame-park" aria-hidden="true"></div>`);
    this.mainEl.append(this.pageEl, libEl, wsEl);
    this.root.append(rail, this.mainEl, park);
    this.toast = toastHost(this.root);
    this.disposers.push(actions(rail, {
      theme: () => this.setTheme(this._state.settings.theme === 'dark' ? 'light' : 'dark'),
      help: () => void this.showHelp(),
    }));

    this.applyTheme();
    this.frames = new FrameHost({
      urlFor: (m) => this.mod(m)?.file ?? `modules/${m}.html`,
      theme: () => this._state.settings.theme,
      onMessage: (rec, msg) => this.onFrameMessage(rec, msg),
      park,
      readyTimeoutMs: o.readyTimeoutMs,
      requestTimeoutMs: o.requestTimeoutMs,
    });
    this.library = new LibraryView(this, libEl);
    this.workspace = new WorkspaceView(this, wsEl);
    this.palette = new Palette(this);
    this.focusTimer = new FocusController(this);
    this.tour = new Tour(this);
    this.disposers.push(installShortcuts(this));
    const onOpenPalette = (e: Event) => {
      const t = (e.target as HTMLElement | null)?.closest?.('[data-open-palette]');
      if (t && this.root.contains(t)) { e.preventDefault(); this.palette.open(); }
    };
    this.root.addEventListener('click', onOpenPalette);
    this.disposers.push(() => this.root.removeEventListener('click', onOpenPalette));

    const onHash = () => this.render();
    window.addEventListener('hashchange', onHash);
    window.addEventListener('popstate', onHash);
    this.disposers.push(() => { window.removeEventListener('hashchange', onHash); window.removeEventListener('popstate', onHash); });
  }

  // ------------------------------------------------------------ state
  get state(): AppState { return this._state; }

  /** Replace the state (or apply a reducer), schedule a save, notify listeners. */
  commit(next: AppState | ((s: AppState) => AppState)): void {
    const prev = this._state;
    this._state = typeof next === 'function' ? next(this._state) : next;
    this.autosave.schedule();
    this.bus.emit('state', this._state);
    this.checkCelebrations(prev, this._state);
  }

  /** Daily goal reached / streak milestone — only for answers given just now (not for imports). */
  private checkCelebrations(prev: AppState, next: AppState): void {
    if (next.attempts === prev.attempts || next.attempts.length - prev.attempts.length > 500) return;
    const now = this.now();
    const newest = next.attempts[next.attempts.length - 1];
    if (!newest || newest === prev.attempts[prev.attempts.length - 1] || now - newest.at > 120_000) return;
    for (const c of celebrations(prev, next, now)) {
      this.bus.emit('celebrate', c);
      if (c.kind === 'goal') this.toast(`Daily goal reached — ${c.goal} questions today. Nice work!`, 'celebrate', 4500);
      else this.toast(`${c.days}-day streak! Keep it going tomorrow.`, 'celebrate', 4500);
    }
  }

  mod(id: string): CatalogModule | undefined {
    return this.catalog.modules.find((m) => m.id === id);
  }

  sectionTitle(module: string, section: string): string {
    return this.mod(module)?.sections.find((s) => s.id === section)?.title ?? section;
  }

  topicLabel(module: string, topicKey: string): string {
    return this.mod(module)?.quizTopics.find((t) => t.key === topicKey)?.label ?? topicKey;
  }

  searchIndex(): SearchIndex {
    return (this._index ??= buildIndex(this.catalog));
  }

  // ------------------------------------------------------------ theme
  applyTheme(): void {
    document.documentElement.setAttribute('data-theme', this._state.settings.theme);
    document.documentElement.style.colorScheme = this._state.settings.theme;
  }

  setTheme(theme: 'dark' | 'light'): void {
    this.commit((s) => ({ ...s, settings: { ...s.settings, theme } }));
    this.applyTheme();
    this.frames.broadcastTheme(theme);
  }

  // ------------------------------------------------------------ frames
  private onFrameMessage(rec: FrameRec, msg: BridgeMessage): void {
    const now = this.now();
    if (rec.role !== 'worker' && (msg.type === 'ready' || msg.type === 'section') && typeof msg.section === 'string' && msg.section) {
      // A 'ready' for another section than the one we asked for (goto pending) is not a real visit.
      const want = rec.want;
      if (msg.type === 'ready' && want && want !== msg.section) return;
      this.commit((s) => recordVisit(s, rec.module, msg.section as string, now));
      this.bus.emit('frameSection', { rec, section: msg.section });
    } else if (msg.type === 'quiz' && typeof msg.topicKey === 'string' && msg.topicKey) {
      const str = (v: unknown) => (typeof v === 'string' ? v : v === undefined || v === null ? undefined : String(v));
      const ok = msg.ok === true;
      this.commit((s) => recordAttempt(s, {
        at: now, module: rec.module, topicKey: msg.topicKey as string, ok,
        prompt: str(msg.prompt), given: str(msg.given), answer: str(msg.answer), explain: str(msg.explain), source: 'practice',
      }, { srs: true }));
      this.bus.emit('attempt', { module: rec.module, topicKey: msg.topicKey, ok });
      this.toast(`${ok ? 'Right' : 'Logged a miss'} · ${typeof msg.label === 'string' && msg.label ? msg.label : this.topicLabel(rec.module, msg.topicKey)}`, ok ? 'ok' : 'info', 1800);
    }
  }

  // ------------------------------------------------------------ routing
  navigate(hash: string): void {
    if (location.hash !== hash) history.pushState(null, '', hash);
    this.render(true);
  }

  /** Update the URL without re-rendering (e.g. the module changed section itself). */
  replaceHash(hash: string): void {
    if (location.hash !== hash) history.replaceState(null, '', hash);
    this.lastHash = location.hash;
    this.route = parseRoute(location.hash);
  }

  render(force = false): void {
    const hash = location.hash || '#/';
    if (!force && hash === this.lastHash) return;
    this.lastHash = hash;
    const route = parseRoute(hash);
    const prev = this.route;
    this.route = route;
    for (const a of Array.from(this.root.querySelectorAll<HTMLElement>('.rail [data-route]'))) {
      const on = a.dataset.route === route.name;
      a.classList.toggle('active', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    }
    if (route.name === 'library' || route.name === 'workspace') {
      this.teardownPage();
      this.pageEl.hidden = true;
      this.pageEl.innerHTML = '';
      if (route.name === 'library') { this.workspace.hide(); this.library.show(route); }
      else { this.library.hide(); this.workspace.show(route); }
      this.mainEl.dataset.view = route.name;
      return;
    }
    this.library.hide();
    this.workspace.hide();
    this.pageEl.hidden = false;
    // re-rendering the same view with a different query (e.g. search) still remounts: views are cheap
    this.teardownPage();
    this.mainEl.dataset.view = route.name;
    const view = VIEWS[route.name];
    this.pageEl.className = `page view-${route.name}${prev.name !== route.name ? ' enter' : ''}`;
    if (prev.name !== route.name) {
      clearTimeout(this.enterTimer);
      this.enterTimer = setTimeout(() => this.pageEl.classList.remove('enter'), 600);
    }
    if (!view) {
      this.pageEl.innerHTML = `<div class="empty big"><h1>Nothing here</h1><p>That page does not exist.</p><a class="btn primary" href="#/">Go home</a></div>`;
      return;
    }
    try {
      this.cleanup = view(this, this.pageEl, route);
    } catch (e) {
      console.error(e);
      this.pageEl.innerHTML = `<div class="empty big"><h1>Something went wrong</h1><p>${esc(String((e as Error)?.message ?? e))}</p></div>`;
    }
    if (prev.name !== route.name) this.pageEl.scrollTop = 0;
  }

  private teardownPage(): void {
    const c = this.cleanup;
    this.cleanup = undefined;
    if (typeof c === 'function') { try { c(); } catch (e) { console.error(e); } }
  }

  /** Open a section in the library, optionally scrolling to an anchor. */
  openSection(module: string, section: string, anchor?: string | null): void {
    let h = `#/m/${encodeURIComponent(module)}/${encodeURIComponent(section)}`;
    if (anchor) h += `?a=${encodeURIComponent(anchor)}`;
    this.navigate(h);
  }

  showHelp(): Promise<boolean> {
    const rows = SHORTCUTS.map((s) => `<tr><td>${s.keys.map((k) => `<kbd>${esc(k)}</kbd>`).join(' ')}</td><td>${esc(s.what)}</td></tr>`).join('');
    return modal({ title: 'Keyboard shortcuts', body: `<table class="keys">${rows}</table><p class="muted small">Shortcuts work when focus is in the app, not inside a module page — click the app chrome or press Esc first.</p>` });
  }

  start(): void {
    this.render(true);
    if (this.showTour && !this._state.settings.onboarded) this.tour.open();
  }

  destroy(): void {
    this.teardownPage();
    this.exam?.dispose();
    this.palette.close();
    this.tour.close();
    clearTimeout(this.enterTimer);
    this.focusTimer.destroy();
    this.library.hide();
    this.workspace.destroy();
    for (const d of this.disposers) d();
    this.frames.destroy();
    this.autosave.cancel();
    this.bus.clear();
    this.root.innerHTML = '';
  }

  /** The page element (for tests). */
  get page(): HTMLElement { return this.pageEl; }
  get main(): HTMLElement { return qs(this.root, '.main'); }
}
