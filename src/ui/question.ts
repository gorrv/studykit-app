// Rendering of one generated question (shared by Review and Exam).
import type { ExamItem, ExamResult } from '../core';
import { esc, sanitizeHtml, textOf } from './dom';
import { icon } from './icons';

const norm = (s: string) => textOf(s).toLowerCase().replace(/\s+/g, ' ').trim();

/** Which choice text is the correct one, judged from the result's answer string (best effort). */
export function correctChoice(item: ExamItem, result: ExamResult | undefined): string | null {
  if (!result || !item.choices) return null;
  const a = norm(result.answer);
  return item.choices.find((c) => norm(c) === a) ?? null;
}

export interface QuestionViewOpts {
  given: string;
  result?: ExamResult;
  /** Disable inputs (answered / time over). */
  locked?: boolean;
  autofocus?: boolean;
}

export function questionHtml(item: ExamItem, o: QuestionViewOpts): string {
  const locked = o.locked || !!o.result;
  const right = correctChoice(item, o.result);
  let input = '';
  if (item.kind === 'choice' && item.choices?.length) {
    input = `<div class="choices" role="radiogroup" aria-label="Choices">${item.choices.map((c, i) => {
      const chosen = o.given === c;
      let cls = chosen ? ' chosen' : '';
      if (o.result) { if (c === right) cls += ' right'; else if (chosen) cls += ' wrong'; }
      return `<button class="choice${cls}" role="radio" aria-checked="${chosen}" data-action="choose" data-choice="${esc(c)}"${locked ? ' disabled' : ''}>
        <kbd>${i + 1}</kbd><span class="choice-text">${sanitizeHtml(c)}</span>${o.result && c === right ? icon('check', 16) : o.result && chosen ? icon('x', 16) : ''}</button>`;
    }).join('')}</div>`;
  } else {
    const cls = o.result ? (o.result.ok ? ' right' : ' wrong') : '';
    input = `<div class="answer-row"><input class="input answer${cls}" type="text" data-role="answer" value="${esc(o.given)}" placeholder="${esc(item.placeholder || 'Your answer')}" aria-label="Your answer" autocomplete="off" spellcheck="false"${locked ? ' disabled' : ''}${o.autofocus && !locked ? ' autofocus' : ''}></div>`;
  }
  return `<div class="question" data-id="${esc(item.id)}">
    <div class="q-prompt">${sanitizeHtml(item.prompt)}</div>
    ${input}
  </div>`;
}

export function feedbackHtml(result: ExamResult, extra = ''): string {
  return `<div class="feedback ${result.ok ? 'ok' : 'bad'}" role="status">
    <div class="fb-head">${icon(result.ok ? 'check' : 'x', 18)}<strong>${result.ok ? 'Correct' : result.given.trim() ? 'Not quite' : 'Skipped'}</strong>${extra}</div>
    ${!result.ok && result.answer ? `<div class="fb-answer"><span class="muted">Answer</span> <span class="answer-text">${sanitizeHtml(result.answer)}</span></div>` : ''}
    ${result.explain ? `<div class="explain">${sanitizeHtml(result.explain)}</div>` : ''}
  </div>`;
}
