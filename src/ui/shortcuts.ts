// Global keyboard shortcuts. "g x" sequences navigate; "/" or Cmd/Ctrl+K opens search; "?" shows help.
import type { App } from './app';
import { isTyping } from './dom';

export const SHORTCUTS: { keys: string[]; what: string }[] = [
  { keys: ['⌘K', 'Ctrl K', '/'], what: 'Search everything' },
  { keys: ['g', 'h'], what: 'Home dashboard' },
  { keys: ['g', 'l'], what: 'Library' },
  { keys: ['g', 'r'], what: 'Review due topics' },
  { keys: ['g', 'f'], what: 'Focus session (Pomodoro timer)' },
  { keys: ['g', 'e'], what: 'Exam mode' },
  { keys: ['g', 'a'], what: 'Statistics' },
  { keys: ['g', 'w'], what: 'Split workspace' },
  { keys: ['g', 'n'], what: 'All notes' },
  { keys: ['g', 's'], what: 'Settings' },
  { keys: ['t'], what: 'Toggle dark / light theme' },
  { keys: ['[', ']'], what: 'Library: previous / next section' },
  { keys: ['n'], what: 'Library: toggle the notes drawer' },
  { keys: ['p'], what: 'Library: pin / unpin this section' },
  { keys: ['1–9', 'Enter'], what: 'Review & exam: pick a choice, submit / next' },
  { keys: ['Space'], what: 'Focus: pause / resume the timer' },
  { keys: ['?'], what: 'This help' },
  { keys: ['Esc'], what: 'Close dialogs and the palette' },
];

const GO: Record<string, string> = { h: '#/', l: '#/m', r: '#/review', e: '#/exam', w: '#/workspace', n: '#/notes', s: '#/settings', f: '#/focus', a: '#/stats' };

export function installShortcuts(app: App): () => void {
  let gAt = 0;
  const onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented) return;
    const mod = e.metaKey || e.ctrlKey;
    if (mod && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (app.palette.isOpen) app.palette.close(); else app.palette.open();
      return;
    }
    if (mod || e.altKey) return;
    if (isTyping(e) || document.querySelector('[data-modal]') || app.palette.isOpen) return;
    const now = Date.now();
    if (gAt && now - gAt < 1200) {
      gAt = 0;
      const dest = GO[e.key.toLowerCase()];
      if (dest) { e.preventDefault(); app.navigate(dest); }
      return;
    }
    switch (e.key) {
      case 'g': gAt = now; return;
      case '/': e.preventDefault(); app.palette.open(); return;
      case '?': e.preventDefault(); void app.showHelp(); return;
      case 't': app.setTheme(app.state.settings.theme === 'dark' ? 'light' : 'dark'); return;
      default:
        if (app.route.name === 'library') app.library.onKey(e);
    }
  };
  document.addEventListener('keydown', onKey);
  return () => document.removeEventListener('keydown', onKey);
}
