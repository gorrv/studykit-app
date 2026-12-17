// A small, dismissible "Demo — sample content" badge for the browser build when the catalog
// was synced from the bundled demo modules (catalog.source === 'demo'). Not shown in the
// desktop app, nor for private / custom content, nor once dismissed (remembered per browser).
import type { Catalog } from '../core';
import { isTauri } from '../core';
import { el } from './dom';

export const DEMO_BANNER_KEY = 'studykit-demo-banner-dismissed';

export function shouldShowDemoBanner(catalog: Pick<Catalog, 'source'>, tauri = isTauri()): boolean {
  if (tauri || catalog.source !== 'demo') return false;
  try { return localStorage.getItem(DEMO_BANNER_KEY) !== '1'; } catch { return true; }
}

/** Mount the badge into `parent` if it should show; returns it (or null). */
export function mountDemoBanner(parent: HTMLElement, catalog: Pick<Catalog, 'source'>, tauri = isTauri()): HTMLElement | null {
  if (!shouldShowDemoBanner(catalog, tauri)) return null;
  const b = el(`<div class="demo-banner" role="status">
    <span class="demo-dot" aria-hidden="true"></span>
    <span><strong>Demo</strong> — sample content. Progress is saved in this browser only.</span>
    <button type="button" class="demo-close" aria-label="Dismiss demo notice" title="Dismiss">×</button>
  </div>`);
  b.querySelector('button')!.addEventListener('click', () => {
    try { localStorage.setItem(DEMO_BANNER_KEY, '1'); } catch { /* private mode: dismiss for this page only */ }
    b.remove();
  });
  parent.append(b);
  return b;
}
