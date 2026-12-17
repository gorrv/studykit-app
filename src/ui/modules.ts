// Module identity: a colour and an icon per module, so lists, charts and chips can be scanned at a glance.
// Known modules get hand-picked pairs; anything else gets a stable colour from its id.

export interface ModuleLook { color: string; icon: string; }

const KNOWN: Record<string, ModuleLook> = {
  'intro-to-ai': { color: '#a78bfa', icon: 'brain' },
  'foundations-of-computing': { color: '#60a5fa', icon: 'sigma' },
  'practical-programming': { color: '#34d399', icon: 'code' },
  'programming-language-design': { color: '#f472b6', icon: 'layers' },
  'operating-systems': { color: '#fbbf24', icon: 'cpu' },
  cryptography: { color: '#22d3ee', icon: 'lock' },
  'software-measurement-and-testing': { color: '#fb923c', icon: 'bug' },
  'compilers-and-formal-languages': { color: '#818cf8', icon: 'automaton' },
};

/** Fallback palette, readable on both themes. */
export const MODULE_PALETTE = ['#7c8cff', '#34d399', '#f472b6', '#fbbf24', '#22d3ee', '#fb923c', '#a78bfa', '#60a5fa', '#f87171', '#a3e635'];

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function moduleLook(id: string): ModuleLook {
  return KNOWN[id] ?? { color: MODULE_PALETTE[hashString(id) % MODULE_PALETTE.length], icon: 'book' };
}

/** Inline style that sets the module colour as `--mod` for CSS to use. */
export function modStyle(id: string): string {
  return `--mod:${moduleLook(id).color}`;
}
