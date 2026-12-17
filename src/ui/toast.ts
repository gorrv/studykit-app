// Toasts and modal dialogs.
import { el, esc } from './dom';
import { icon } from './icons';

export type ToastKind = 'info' | 'ok' | 'error' | 'celebrate';

export function toastHost(root: HTMLElement): (text: string, kind?: ToastKind, ms?: number) => void {
  const host = el(`<div class="toasts" role="status" aria-live="polite"></div>`);
  root.appendChild(host);
  return (text, kind = 'info', ms = 3200) => {
    const t = el(`<div class="toast toast-${kind}">${icon(kind === 'ok' ? 'check' : kind === 'error' ? 'alert' : kind === 'celebrate' ? 'trophy' : 'sparkle', kind === 'celebrate' ? 20 : 16)}<span>${esc(text)}</span></div>`);
    host.appendChild(t);
    while (host.children.length > 4) host.firstElementChild?.remove();
    requestAnimationFrame(() => t.classList.add('in'));
    setTimeout(() => { t.classList.remove('in'); t.classList.add('out'); setTimeout(() => t.remove(), 250); }, ms);
  };
}

export interface ModalOptions {
  title: string;
  body: string;            // HTML (caller escapes)
  confirm?: string;        // confirm button label; omitted → only Close
  cancel?: string;
  danger?: boolean;
  wide?: boolean;
}

/** Open a modal dialog. Resolves true when confirmed, false when dismissed. */
export function modal(o: ModalOptions): Promise<boolean> {
  return new Promise((resolve) => {
    const prev = document.activeElement as HTMLElement | null;
    const back = el(`<div class="modal-back" data-modal>
      <div class="modal${o.wide ? ' wide' : ''}" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <header><h2 id="modal-title">${esc(o.title)}</h2><button class="icon-btn" data-close aria-label="Close">${icon('x', 18)}</button></header>
        <div class="modal-body">${o.body}</div>
        <footer>
          ${o.confirm ? `<button class="btn ghost" data-close>${esc(o.cancel ?? 'Cancel')}</button><button class="btn ${o.danger ? 'danger' : 'primary'}" data-ok>${esc(o.confirm)}</button>` : `<button class="btn primary" data-close>${esc(o.cancel ?? 'Close')}</button>`}
        </footer>
      </div></div>`);
    const done = (v: boolean) => {
      document.removeEventListener('keydown', onKey, true);
      back.classList.add('out');
      setTimeout(() => back.remove(), 150);
      prev?.focus?.();
      resolve(v);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); }
      else if (e.key === 'Tab') {
        const f = Array.from(back.querySelectorAll<HTMLElement>('button, [href], input, select, textarea')).filter((x) => !x.hasAttribute('disabled'));
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    back.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t === back || t.closest('[data-close]')) done(false);
      else if (t.closest('[data-ok]')) done(true);
    });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(back);
    requestAnimationFrame(() => back.classList.add('in'));
    (back.querySelector<HTMLElement>('[data-ok]') ?? back.querySelector<HTMLElement>('[data-close]'))?.focus();
  });
}
