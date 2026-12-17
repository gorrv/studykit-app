import { afterEach, describe, expect, it } from 'vitest';
import { DEMO_BANNER_KEY, mountDemoBanner, shouldShowDemoBanner } from '../src/ui/demo-banner';

afterEach(() => { document.body.innerHTML = ''; localStorage.clear(); });

describe('demo banner', () => {
  it('shows only for demo content in the browser build', () => {
    expect(shouldShowDemoBanner({ source: 'demo' }, false)).toBe(true);
    expect(shouldShowDemoBanner({ source: 'demo' }, true)).toBe(false);
    expect(shouldShowDemoBanner({ source: 'private' }, false)).toBe(false);
    expect(shouldShowDemoBanner({ source: 'custom' }, false)).toBe(false);
    expect(shouldShowDemoBanner({}, false)).toBe(false);          // older catalogs have no source
  });

  it('mounts, dismisses, and stays dismissed', () => {
    const b = mountDemoBanner(document.body, { source: 'demo' }, false)!;
    expect(b).toBeTruthy();
    expect(document.querySelector('.demo-banner')?.textContent).toContain('sample content');
    (b.querySelector('button') as HTMLButtonElement).click();
    expect(document.querySelector('.demo-banner')).toBeNull();
    expect(localStorage.getItem(DEMO_BANNER_KEY)).toBe('1');
    expect(mountDemoBanner(document.body, { source: 'demo' }, false)).toBeNull();
  });
});
