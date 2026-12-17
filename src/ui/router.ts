// Hash routes: #/  #/m  #/m/<module>/<section>?a=<anchor>  #/review?topic=  #/exam  #/search?q=  #/workspace  #/notes  #/settings  #/focus  #/stats?days=
export type RouteName = 'home' | 'library' | 'review' | 'exam' | 'search' | 'workspace' | 'notes' | 'settings' | 'focus' | 'stats' | 'notfound';

export interface Route {
  name: RouteName;
  parts: string[];               // path segments after the route name
  query: URLSearchParams;
  hash: string;                  // normalised '#/...'
}

export function parseRoute(hash: string): Route {
  let h = (hash || '').replace(/^#/, '');
  if (!h.startsWith('/')) h = '/' + h;
  const qi = h.indexOf('?');
  const path = qi >= 0 ? h.slice(0, qi) : h;
  const query = new URLSearchParams(qi >= 0 ? h.slice(qi + 1) : '');
  const segs = path.split('/').filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch { return s; } });
  const head = segs[0] ?? '';
  const map: Record<string, RouteName> = { '': 'home', m: 'library', library: 'library', review: 'review', exam: 'exam', search: 'search', workspace: 'workspace', notes: 'notes', settings: 'settings', focus: 'focus', stats: 'stats' };
  const name = map[head] ?? 'notfound';
  return { name, parts: segs.slice(1), query, hash: '#' + h };
}

export function libraryHash(module: string, section?: string | null, anchor?: string | null): string {
  let h = `#/m/${encodeURIComponent(module)}`;
  if (section) h += `/${encodeURIComponent(section)}`;
  if (anchor) h += `?a=${encodeURIComponent(anchor)}`;
  return h;
}
