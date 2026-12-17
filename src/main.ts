// Boot: load the saved state and the module catalog, then start the app shell.
import type { Catalog } from './core';
import { loadState } from './core';
import { App } from './ui/app';
import { esc } from './ui/dom';
import { mountDemoBanner } from './ui/demo-banner';

declare global { interface Window { studykit?: App } }

export async function fetchCatalog(url = 'catalog.json'): Promise<Catalog> {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const c = (await res.json()) as Catalog;
  if (!c || !Array.isArray(c.modules)) throw new Error(`${url} is not a catalog`);
  return c;
}

export async function boot(root: HTMLElement): Promise<App> {
  const [state, catalog] = await Promise.all([loadState(), fetchCatalog()]);
  const app = new App({ root, catalog, state });
  app.start();
  mountDemoBanner(document.body, catalog);
  // Build the search index off the critical path (it is also built lazily on the first search).
  const warm = () => { try { app.searchIndex(); } catch (e) { console.warn('[search] index failed', e); } };
  const ric = (window as Window & { requestIdleCallback?: (cb: () => void) => void }).requestIdleCallback;
  if (ric) ric(warm); else setTimeout(warm, 300);
  window.studykit = app;
  return app;
}

const root = document.getElementById('app');
if (root) {
  boot(root).catch((e) => {
    console.error('[boot]', e);
    root.innerHTML = `<div class="boot-error"><h1>StudyKit could not start</h1><p>${esc((e as Error)?.message ?? e)}</p>
      <p class="muted">If <code>catalog.json</code> is missing, run <code>npm run sync</code> and reload.</p></div>`;
  });
}
