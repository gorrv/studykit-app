import { afterEach, describe, expect, it } from 'vitest';
import { defaultState } from '../src/core';
import { TOUR_STEPS } from '../src/ui/tour';
import { makeApp, type Harness } from './ui-helpers';

let h: Harness | null = null;
afterEach(() => { h?.destroy(); h = null; });

const click = (sel: string) => (document.querySelector(sel) as HTMLElement).click();
const key = (k: string) => document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));

describe('first-run tour', () => {
  it('opens on a fresh state, steps forward and back, and is remembered when finished', () => {
    h = makeApp({ tour: true });
    h.app.start();
    expect(h.app.tour.isOpen).toBe(true);
    expect(document.querySelector('.tour h2')?.textContent).toBe(TOUR_STEPS[0].title);
    expect(document.activeElement?.getAttribute('data-tour-action')).toBe('next');
    click('[data-tour-action=next]');
    expect(document.querySelector('.tour h2')?.textContent).toBe(TOUR_STEPS[1].title);
    key('ArrowRight');
    expect(h.app.tour.step).toBe(2);
    click('[data-tour-action=back]');
    expect(h.app.tour.step).toBe(1);
    click(`[data-tour-action=dot][data-step="${TOUR_STEPS.length - 1}"]`);
    expect(document.querySelector('[data-tour-action=skip]')).toBeNull();
    click('[data-tour-action=done]');
    expect(h.app.tour.isOpen).toBe(false);
    expect(h.app.state.settings.onboarded).toBe(true);
    expect(document.querySelector('[data-modal]')).toBeNull();
  });

  it('Escape skips it; shortcuts are blocked while it is open', () => {
    h = makeApp({ tour: true });
    h.app.start();
    key('g'); key('l');
    expect(location.hash).toBe('#/');
    key('Escape');
    expect(h.app.tour.isOpen).toBe(false);
    expect(h.app.state.settings.onboarded).toBe(true);
  });

  it('does not open for onboarded users, and can be replayed from Settings and the palette', () => {
    const s = defaultState();
    s.settings.onboarded = true;
    h = makeApp({ state: s, tour: true });
    h.app.start();
    expect(h.app.tour.isOpen).toBe(false);
    h.app.navigate('#/settings');
    (h.app.page.querySelector('[data-action=tour]') as HTMLElement).click();
    expect(h.app.tour.isOpen).toBe(true);
    click('[data-tour-action=skip]');
    h.app.palette.open('tour');
    const item = h.app.palette.items.find((i) => i.id === 'a-tour');
    expect(item).toBeTruthy();
    h.app.palette.activate(h.app.palette.items.indexOf(item!));
    expect(h.app.tour.isOpen).toBe(true);
  });
});
