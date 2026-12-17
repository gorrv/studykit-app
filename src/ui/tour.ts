// First-run tour: a few short, skippable steps that teach the core loop. Finishing or skipping it sets
// settings.onboarded so it does not come back; it can be replayed from Settings or the command palette.
import type { App } from './app';
import { updateSettings } from '../core';
import { el, esc } from './dom';
import { icon } from './icons';
import { illustration } from './illustrations';

export interface TourStep { art: string; title: string; body: string; }

export const TOUR_STEPS: TourStep[] = [
  { art: 'notes', title: 'Welcome to StudyKit',
    body: 'All your modules in one place, with your progress, notes and reviews kept together. This takes 30 seconds — or skip it.' },
  { art: 'search', title: 'Read and practise in the Library',
    body: 'Open a module, read the notes and play with the tools. Every answer in a module\'s <b>Practice</b> tab is saved, and visited sections get a tick.' },
  { art: 'review', title: 'Review what you are about to forget',
    body: 'Spaced repetition brings each topic back just before you would forget it: misses return tomorrow, and topics you know drift weeks apart. A few minutes in <b>Review</b> each day does the most good.' },
  { art: 'focus', title: 'Focus, then check your progress',
    body: 'Start a <b>Focus</b> session for 25 minutes of distraction-free study with a short break. <b>Statistics</b> shows your accuracy, habits and how many topics have stuck.' },
  { art: 'chart', title: 'Everything is a keystroke away',
    body: 'Press <kbd>⌘K</kbd> / <kbd>Ctrl K</kbd> to search or run any command, <kbd>g</kbd> then a letter to jump (<kbd>g</kbd> <kbd>r</kbd> review, <kbd>g</kbd> <kbd>f</kbd> focus), and <kbd>?</kbd> for the full list.' },
];

export class Tour {
  step = 0;
  isOpen = false;
  private back: HTMLElement | null = null;
  private prevFocus: HTMLElement | null = null;
  private onKey = (e: KeyboardEvent) => {
    if (!this.isOpen) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.finish(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); this.next(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); this.go(this.step - 1); }
  };

  constructor(private app: App) {}

  open(start = 0): void {
    if (this.isOpen) return;
    this.isOpen = true;
    this.step = Math.max(0, Math.min(TOUR_STEPS.length - 1, start));
    this.prevFocus = document.activeElement as HTMLElement | null;
    this.back = el(`<div class="modal-back tour-back" data-modal data-tour>
      <div class="modal tour" role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-body"></div></div>`);
    this.back.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const a = t.closest<HTMLElement>('[data-tour-action]')?.dataset.tourAction;
      if (a === 'skip' || a === 'done') this.finish();
      else if (a === 'next') this.next();
      else if (a === 'back') this.go(this.step - 1);
      else if (a === 'dot') this.go(Number(t.closest<HTMLElement>('[data-step]')?.dataset.step ?? 0));
    });
    document.addEventListener('keydown', this.onKey, true);
    document.body.appendChild(this.back);
    this.draw();
    requestAnimationFrame(() => this.back?.classList.add('in'));
  }

  next(): void {
    if (this.step >= TOUR_STEPS.length - 1) this.finish();
    else this.go(this.step + 1);
  }

  go(i: number): void {
    if (!this.isOpen) return;
    this.step = Math.max(0, Math.min(TOUR_STEPS.length - 1, i));
    this.draw();
  }

  private draw(): void {
    const box = this.back?.querySelector('.tour');
    if (!box) return;
    const s = TOUR_STEPS[this.step], last = this.step === TOUR_STEPS.length - 1;
    box.innerHTML = `<div class="tour-art">${illustration(s.art)}</div>
      <div class="tour-text"><span class="eyebrow">Step ${this.step + 1} of ${TOUR_STEPS.length}</span>
      <h2 id="tour-title">${esc(s.title)}</h2><p id="tour-body">${s.body}</p></div>
      <footer class="tour-foot">
        <div class="tour-dots" role="tablist" aria-label="Tour steps">${TOUR_STEPS.map((_, i) => `<button class="tour-dot${i === this.step ? ' on' : ''}" role="tab" aria-selected="${i === this.step}" aria-label="Step ${i + 1}" data-tour-action="dot" data-step="${i}"></button>`).join('')}</div>
        ${last ? '' : `<button class="btn ghost" data-tour-action="skip">Skip</button>`}
        ${this.step > 0 ? `<button class="btn" data-tour-action="back">${icon('arrowLeft', 14)} Back</button>` : ''}
        <button class="btn primary" data-tour-action="${last ? 'done' : 'next'}" data-tour-primary>${last ? `Get started ${icon('check', 14)}` : `Next ${icon('arrowRight', 14)}`}</button>
      </footer>`;
    box.querySelector<HTMLElement>('[data-tour-primary]')?.focus();
  }

  /** Close the tour (finished or skipped) and remember it. */
  finish(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    document.removeEventListener('keydown', this.onKey, true);
    const back = this.back;
    this.back = null;
    back?.removeAttribute('data-modal');
    back?.classList.add('out');
    setTimeout(() => back?.remove(), 150);
    if (!this.app.state.settings.onboarded) this.app.commit((st) => updateSettings(st, { onboarded: true }));
    this.prevFocus?.focus?.();
  }

  close(): void {
    // close without marking as seen (used on app teardown)
    if (!this.isOpen) return;
    this.isOpen = false;
    document.removeEventListener('keydown', this.onKey, true);
    this.back?.remove();
    this.back = null;
  }
}
