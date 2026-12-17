// Module iframes: creation, readiness, the postMessage request/response protocol, theme broadcast.
// Every message from a frame is matched to its iframe by `event.source` (never trusted by content alone).
import type { ExamItem, ExamResult } from '../core';
import { makeId } from '../core';

export type FrameRole = 'library' | 'workspace' | 'worker';

export interface FrameRec {
  id: string;
  module: string;
  role: FrameRole;
  iframe: HTMLIFrameElement;
  ready: boolean;
  readyP: Promise<void>;
  section: string | null;
  title: string;
  /** Section most recently requested with goto (a 'ready' for another section is then not a real visit). */
  want?: string | null;
}

export interface BridgeMessage {
  source: 'studykit';
  type: string;
  module?: string;
  [k: string]: unknown;
}

export interface FrameHostOptions {
  /** URL of a module page, e.g. 'modules/<id>.html'. */
  urlFor(module: string): string;
  theme(): 'dark' | 'light';
  /** Called for every valid message from a known frame (after internal handling). */
  onMessage(rec: FrameRec, msg: BridgeMessage): void;
  /** Where hidden worker frames live. */
  park: HTMLElement;
  readyTimeoutMs?: number;
  requestTimeoutMs?: number;
}

interface Pending { resolve(v: any): void; reject(e: Error): void; timer: ReturnType<typeof setTimeout>; type: string; rec: FrameRec; }

export class FrameHost {
  readonly frames: FrameRec[] = [];
  private pending = new Map<string, Pending>();
  private owners = new Map<string, FrameRec>();
  private readyResolvers = new Map<FrameRec, () => void>();
  private listener = (ev: MessageEvent) => this.onWindowMessage(ev);

  constructor(private o: FrameHostOptions) {
    window.addEventListener('message', this.listener);
  }

  destroy(): void {
    window.removeEventListener('message', this.listener);
    for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(new Error('closed')); }
    this.pending.clear();
    for (const f of [...this.frames]) this.remove(f);
  }

  /** Create a module iframe inside `parent`. */
  create(module: string, role: FrameRole, parent: HTMLElement, title = module): FrameRec {
    const iframe = document.createElement('iframe');
    iframe.className = `module-frame role-${role}`;
    iframe.title = title;
    iframe.setAttribute('data-module', module);
    if (role === 'worker') { iframe.setAttribute('aria-hidden', 'true'); iframe.tabIndex = -1; }
    let resolveReady!: () => void;
    const rec: FrameRec = {
      id: makeId('f'), module, role, iframe, ready: false, section: null, title,
      readyP: new Promise<void>((res) => { resolveReady = res; }),
    };
    this.readyResolvers.set(rec, resolveReady);
    this.frames.push(rec);
    iframe.src = this.o.urlFor(module);
    parent.appendChild(iframe);
    return rec;
  }

  remove(rec: FrameRec): void {
    const i = this.frames.indexOf(rec);
    if (i >= 0) this.frames.splice(i, 1);
    rec.iframe.remove();
    this.readyResolvers.delete(rec);
    for (const [id, p] of this.pending) if (p.rec === rec) { clearTimeout(p.timer); p.reject(new Error('frame removed')); this.pending.delete(id); }
    for (const [id, r] of this.owners) if (r === rec) this.owners.delete(id);
  }

  find(module: string, role?: FrameRole): FrameRec | undefined {
    return this.frames.find((f) => f.module === module && (role ? f.role === role : true));
  }

  /** A frame able to answer exam requests for `module`: an existing library frame, or a hidden worker. */
  worker(module: string): FrameRec {
    return this.find(module, 'library') ?? this.find(module, 'worker') ?? this.create(module, 'worker', this.o.park, `${module} (question generator)`);
  }

  /** Resolve once the frame posted `ready` (rejects after a timeout). */
  whenReady(rec: FrameRec): Promise<void> {
    if (rec.ready) return Promise.resolve();
    const ms = this.o.readyTimeoutMs ?? 30_000;
    return new Promise<void>((res, rej) => {
      const t = setTimeout(() => rej(new Error(`${rec.module} did not load`)), ms);
      rec.readyP.then(() => { clearTimeout(t); res(); });
    });
  }

  post(rec: FrameRec, msg: Record<string, unknown>): void {
    try { rec.iframe.contentWindow?.postMessage({ ...msg, source: 'studykit-app' }, '*'); } catch (e) { console.warn('[frames] post failed', e); }
  }

  /** Post `goto` once ready. */
  goto(rec: FrameRec, section: string, anchor?: string | null): void {
    rec.want = section;
    const send = () => this.post(rec, anchor ? { type: 'goto', section, anchor } : { type: 'goto', section });
    if (rec.ready) send(); else void rec.readyP.then(send);
  }

  broadcastTheme(theme: 'dark' | 'light'): void {
    for (const f of this.frames) if (f.ready) this.post(f, { type: 'theme', theme });
  }

  async request<T>(rec: FrameRec, msg: Record<string, unknown>, replyType: string): Promise<T> {
    await this.whenReady(rec);
    const reqId = makeId('rq');
    const ms = this.o.requestTimeoutMs ?? 15_000;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(reqId); reject(new Error(`${rec.module}: no reply to ${String(msg.type)}`)); }, ms);
      this.pending.set(reqId, { resolve, reject, timer, type: replyType, rec });
      this.post(rec, { ...msg, reqId });
    });
  }

  /** Generate `n` questions in `module` (topics: quiz topic keys or 'all'). */
  async makeQuestions(module: string, topics: string[] | 'all', n: number): Promise<ExamItem[]> {
    const rec = this.worker(module);
    const reply = await this.request<{ items?: unknown }>(rec, { type: 'exam:make', topics, n }, 'exam:made');
    const items = (Array.isArray(reply.items) ? reply.items : []).filter(isExamItem).map((it) => ({ ...it, module }));
    for (const it of items) this.owners.set(it.id, rec);
    return items;
  }

  /** Mark answers; each answer goes to the frame that generated its question. */
  async check(answers: { id: string; given: string }[]): Promise<ExamResult[]> {
    const groups = new Map<FrameRec, { id: string; given: string }[]>();
    const orphans: ExamResult[] = [];
    for (const a of answers) {
      const rec = this.owners.get(a.id);
      if (!rec) { orphans.push({ id: a.id, ok: false, answer: '', explain: '', given: a.given }); continue; }
      let g = groups.get(rec);
      if (!g) groups.set(rec, (g = []));
      g.push(a);
    }
    const replies = await Promise.all([...groups].map(([rec, list]) =>
      this.request<{ results?: unknown }>(rec, { type: 'exam:check', answers: list }, 'exam:checked')
        .then((r) => (Array.isArray(r.results) ? r.results.filter(isExamResult) : []))));
    const out = new Map<string, ExamResult>();
    for (const list of replies) for (const r of list) out.set(r.id, r);
    for (const r of orphans) out.set(r.id, r);
    return answers.map((a) => out.get(a.id) ?? { id: a.id, ok: false, answer: '', explain: '', given: a.given });
  }

  private onWindowMessage(ev: MessageEvent): void {
    const rec = this.frames.find((f) => f.iframe.contentWindow !== null && f.iframe.contentWindow === ev.source);
    if (!rec) return;
    const d = ev.data as BridgeMessage;
    if (!d || typeof d !== 'object' || d.source !== 'studykit' || typeof d.type !== 'string') return;
    if (d.type === 'ready') {
      rec.ready = true;
      if (typeof d.section === 'string') rec.section = d.section;
      if (typeof d.title === 'string' && d.title) rec.title = d.title;
      this.post(rec, { type: 'theme', theme: this.o.theme() });
      this.readyResolvers.get(rec)?.();
    } else if (d.type === 'section' && typeof d.section === 'string') {
      rec.section = d.section;
    } else if ((d.type === 'exam:made' || d.type === 'exam:checked') && typeof d.reqId === 'string') {
      const p = this.pending.get(d.reqId);
      if (p && p.rec === rec && p.type === d.type) {
        clearTimeout(p.timer);
        this.pending.delete(d.reqId);
        p.resolve(d);
      }
      return;
    }
    try { this.o.onMessage(rec, d); } catch (e) { console.error('[frames] handler', e); }
  }
}

function isExamItem(x: any): x is ExamItem {
  return x && typeof x === 'object' && typeof x.id === 'string' && typeof x.prompt === 'string' && typeof x.topicKey === 'string';
}
function isExamResult(x: any): x is ExamResult {
  return x && typeof x === 'object' && typeof x.id === 'string' && typeof x.ok === 'boolean';
}
