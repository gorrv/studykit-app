import { afterEach, describe, expect, it } from 'vitest';
import { defaultState } from '../src/core';
import { makeApp, type Harness } from './ui-helpers';

let h: Harness | null = null;
afterEach(() => { h?.app.palette.close(); h?.destroy(); h = null; });

const key = (el: Element | Document, k: string, o: KeyboardEventInit = {}) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o }));

describe('command palette', () => {
  it('opens with Ctrl+K, navigates with arrows, wraps, and runs the selection on Enter', () => {
    const s = defaultState();
    s.visits = { 'beta:topic2': 5 };
    h = makeApp({ state: s });
    h.app.start();
    key(document, 'k', { ctrlKey: true });
    const p = h.app.palette;
    expect(p.isOpen).toBe(true);
    const input = document.querySelector<HTMLInputElement>('.palette input')!;
    expect(document.activeElement).toBe(input);
    expect(p.items[0].group).toBe('Recent');
    expect(p.selected).toBe(0);
    key(input, 'ArrowDown');
    key(input, 'ArrowDown');
    expect(p.selected).toBe(2);
    expect(document.querySelector('.palette-item.sel')?.id).toBe('pi-2');
    expect(input.getAttribute('aria-activedescendant')).toBe('pi-2');
    key(input, 'ArrowUp'); key(input, 'ArrowUp'); key(input, 'ArrowUp');
    expect(p.selected).toBe(p.items.length - 1);
    key(input, 'ArrowDown');
    expect(p.selected).toBe(0);
    key(input, 'Enter');
    expect(p.isOpen).toBe(false);
    expect(location.hash).toBe('#/m/beta/topic2');
  });

  it('searches the catalog, Enter opens the section at the anchor, Shift+Enter opens the search page', async () => {
    h = makeApp();
    h.app.start();
    h.app.palette.open('');
    const input = document.querySelector<HTMLInputElement>('.palette input')!;
    input.value = 'derivat';
    input.dispatchEvent(new Event('input'));
    key(input, 'ArrowDown'); // flushes the debounced update
    key(input, 'ArrowUp');
    const p = h.app.palette;
    expect(p.items.length).toBeGreaterThan(0);
    expect(p.items[0].title).toBe('Brzozowski derivatives');
    expect(document.querySelector('.pi-snippet mark')).toBeTruthy();
    key(input, 'Enter');
    expect(location.hash).toBe('#/m/alpha/topic1?a=deriv');
    h.app.palette.open('euclid');
    const input2 = document.querySelector<HTMLInputElement>('.palette input')!;
    key(input2, 'Enter', { shiftKey: true });
    expect(location.hash).toBe('#/search?q=euclid');
    expect(h.root.querySelectorAll('a.result').length).toBeGreaterThan(0);
  });

  it('Escape closes, empty results show a message, commands are matched', () => {
    h = makeApp();
    h.app.start();
    h.app.palette.open('zzzzqqq');
    expect(document.querySelector('.palette-empty')).toBeTruthy();
    h.app.palette.close();
    h.app.palette.open('exam');
    expect(h.app.palette.items.some((i) => i.id === 'c-exam')).toBe(true);
    key(document.querySelector('.palette input')!, 'Escape');
    expect(h.app.palette.isOpen).toBe(false);
    expect(document.querySelector('.palette-back')).toBeNull();
  });
});
