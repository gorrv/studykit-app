// Settings: theme, daily goal, default exam length, export / import of the whole state, reset.
import type { App } from '../app';
import type { Route } from '../router';
import type { AppState } from '../../core';
import { defaultState, exportState, importState, isTauri, updateSettings } from '../../core';
import { actions, esc, plural } from '../dom';
import { icon } from '../icons';
import { modal } from '../toast';
import { download } from './notes';

/** Replace the whole state (import / reset): theme applied everywhere, sessions dropped, saved at once. */
export function replaceAppState(app: App, next: AppState): void {
  app.exam?.dispose();
  app.exam = null;
  app.review = null;
  app.commit(next);
  app.applyTheme();
  app.frames.broadcastTheme(next.settings.theme);
  void app.autosave.flush(true);
}

export function exportFileName(now: number): string {
  const d = new Date(now);
  const p = (n: number) => String(n).padStart(2, '0');
  return `studykit-state-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.json`;
}

/** Read a File (or Blob) as text; FileReader fallback for environments without Blob.text(). */
export function readFileText(f: Blob): Promise<string> {
  if (typeof (f as Blob & { text?: unknown }).text === 'function') return f.text();
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result ?? ''));
    r.onerror = () => rej(r.error ?? new Error('read failed'));
    r.readAsText(f);
  });
}

/** Import a JSON string into the app. Returns true on success; toasts on failure. */
export function importInto(app: App, json: string): boolean {
  let next: AppState;
  try {
    next = importState(json);
  } catch (e) {
    app.toast(`Import failed: ${(e as Error).message || 'not a StudyKit state file'}`, 'error', 5000);
    return false;
  }
  replaceAppState(app, next);
  app.toast(`Imported ${plural(next.attempts.length, 'answer')}, ${plural(Object.keys(next.notes).length, 'note')} and ${plural(next.exams.length, 'exam')}`, 'ok');
  return true;
}

export function renderSettings(app: App, root: HTMLElement, _route: Route): () => void {
  const draw = () => {
    const s = app.state;
    const st = s.settings;
    root.innerHTML = `<header class="page-head"><div><h1>Settings</h1><p class="muted">Stored ${isTauri() ? 'in the app data folder (state.json)' : 'in this browser (localStorage)'}.</p></div></header>
    <div class="settings">
      <section class="card">
        <header class="card-head"><h2>Appearance</h2></header>
        <div class="setting">
          <div><strong>Theme</strong><p class="muted small">Applies to the app and every open module page. Shortcut <kbd>t</kbd>.</p></div>
          <div class="seg" role="radiogroup" aria-label="Theme">
            <button role="radio" data-action="theme" data-theme="dark" aria-checked="${st.theme === 'dark'}" aria-selected="${st.theme === 'dark'}">${icon('moon', 14)} Dark</button>
            <button role="radio" data-action="theme" data-theme="light" aria-checked="${st.theme === 'light'}" aria-selected="${st.theme === 'light'}">${icon('sun', 14)} Light</button>
          </div>
        </div>
      </section>
      <section class="card">
        <header class="card-head"><h2>Study</h2></header>
        <label class="setting">
          <div><strong>Daily goal</strong><p class="muted small">Questions per day. Drives the ring on the dashboard and the heatmap shades.</p></div>
          <input class="input num" type="number" min="1" max="500" step="1" value="${st.dailyGoal}" data-role="dailyGoal" aria-label="Daily goal">
        </label>
        <label class="setting">
          <div><strong>Default exam length</strong><p class="muted small">Minutes preselected in exam mode.</p></div>
          <input class="input num" type="number" min="1" max="300" step="1" value="${st.examMinutes}" data-role="examMinutes" aria-label="Default exam minutes">
        </label>
        <label class="setting">
          <div><strong>Focus session</strong><p class="muted small">Minutes of study per focus block (Pomodoro), shortcut <kbd>g</kbd> <kbd>f</kbd>.</p></div>
          <input class="input num" type="number" min="1" max="180" step="1" value="${st.focusMinutes}" data-role="focusMinutes" aria-label="Focus minutes">
        </label>
        <label class="setting">
          <div><strong>Break</strong><p class="muted small">Minutes of break after each focus block.</p></div>
          <input class="input num" type="number" min="1" max="60" step="1" value="${st.breakMinutes}" data-role="breakMinutes" aria-label="Break minutes">
        </label>
        <div class="setting">
          <div><strong>Welcome tour</strong><p class="muted small">A one-minute introduction to the study loop and the keyboard.</p></div>
          <button class="btn" data-action="tour">${icon('compass', 16)} Show the tour</button>
        </div>
      </section>
      <section class="card">
        <header class="card-head"><h2>Your data</h2><span class="muted small" data-role="summary">${plural(s.attempts.length, 'answer')} · ${plural(Object.keys(s.cards).length, 'review card')} · ${plural(Object.keys(s.notes).length, 'note')} · ${plural(s.exams.length, 'exam')}</span></header>
        <div class="setting">
          <div><strong>Export</strong><p class="muted small">Download everything (progress, review schedule, notes, pins, exams, settings) as JSON.</p></div>
          <button class="btn" data-action="export">${icon('download', 16)} Export JSON</button>
        </div>
        <div class="setting">
          <div><strong>Import</strong><p class="muted small">Replace the current data with an exported file.</p></div>
          <label class="btn file-btn">${icon('upload', 16)} Import JSON<input type="file" accept="application/json,.json" data-role="import" class="sr-only"></label>
        </div>
        <div class="setting danger-zone">
          <div><strong>Reset</strong><p class="muted small">Delete all progress, notes and exams. This cannot be undone — export first.</p></div>
          <button class="btn danger" data-action="reset">${icon('trash', 16)} Reset everything</button>
        </div>
      </section>
      <section class="card about">
        <header class="card-head"><h2>About</h2></header>
        <p class="muted small">StudyKit · ${app.catalog.modules.length} modules · catalog built ${esc(app.catalog.generatedAt ? new Date(app.catalog.generatedAt).toLocaleString() : 'unknown')}. Press <kbd>?</kbd> for keyboard shortcuts.</p>
      </section>
    </div>`;
  };
  draw();

  const off = actions(root, {
    tour: () => app.tour.open(),
    theme: (t) => { const th = t.dataset.theme === 'light' ? 'light' : 'dark'; if (th !== app.state.settings.theme) app.setTheme(th); draw(); },
    export: () => {
      download(exportFileName(app.now()), exportState(app.state), 'application/json');
      app.toast('Exported', 'ok', 1600);
    },
    reset: async () => {
      const ok = await modal({ title: 'Reset everything?', body: `<p>This deletes ${plural(app.state.attempts.length, 'answer')}, ${plural(Object.keys(app.state.notes).length, 'note')} and ${plural(app.state.exams.length, 'exam')}. Your theme is kept.</p>`, confirm: 'Reset', danger: true });
      if (!ok) return;
      const fresh = defaultState();
      fresh.settings.theme = app.state.settings.theme;
      fresh.settings.onboarded = true;
      replaceAppState(app, fresh);
      app.toast('All data reset', 'ok');
      draw();
    },
  });
  const onChange = async (e: Event) => {
    const t = e.target as HTMLInputElement;
    const role = t.dataset.role;
    if (role === 'dailyGoal' || role === 'examMinutes' || role === 'focusMinutes' || role === 'breakMinutes') {
      const max = { dailyGoal: 500, examMinutes: 300, focusMinutes: 180, breakMinutes: 60 }[role];
      const v = Math.round(Number(t.value));
      if (!Number.isFinite(v) || v < 1) { t.value = String(app.state.settings[role]); app.toast('Enter a whole number of at least 1', 'error'); return; }
      const val = Math.min(max, v);
      t.value = String(val);
      app.commit((s) => updateSettings(s, { [role]: val }));
      if (role === 'examMinutes' && app.exam && app.exam.phase === 'setup') app.exam.minutes = val;
      app.toast('Saved', 'ok', 1000);
    } else if (role === 'import') {
      const f = t.files?.[0];
      t.value = '';
      if (!f) return;
      let text: string;
      try { text = await readFileText(f); } catch (err) { app.toast(`Could not read the file: ${(err as Error).message}`, 'error'); return; }
      const ok = await modal({ title: 'Import this file?', body: `<p>“${esc(f.name)}” will replace all current data.</p>`, confirm: 'Import', danger: true });
      if (ok && importInto(app, text)) draw();
    }
  };
  root.addEventListener('change', onChange);
  const offState = app.bus.on('state', () => {
    const sum = root.querySelector('[data-role=summary]');
    const s = app.state;
    if (sum) sum.textContent = `${plural(s.attempts.length, 'answer')} · ${plural(Object.keys(s.cards).length, 'review card')} · ${plural(Object.keys(s.notes).length, 'note')} · ${plural(s.exams.length, 'exam')}`;
  });
  return () => { off(); offState(); root.removeEventListener('change', onChange); };
}
