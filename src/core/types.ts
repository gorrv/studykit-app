// Shared types for the StudyKit app. See ARCHITECTURE.md (the contract).

export type SectionKind = 'topic' | 'cram' | 'practice' | 'start';

export interface CatalogSection { id: string; title: string; kind: SectionKind; }
export interface CatalogTool { id: string; section: string; title: string; }
export interface CatalogQuizTopic { key: string; label: string; count: number; }
export interface CatalogSearchChunk { section: string; heading: string; anchor: string | null; text: string; }

export interface CatalogModule {
  id: string;
  title: string;
  year: number | null;
  file: string; // 'modules/<id>.html'
  sections: CatalogSection[];
  tools: CatalogTool[];
  quizTopics: CatalogQuizTopic[];
  search: CatalogSearchChunk[];
}

export interface Catalog {
  generatedAt: string;
  /** Where sync took the modules from; absent in catalogs written before this field existed. */
  source?: 'demo' | 'private' | 'custom';
  modules: CatalogModule[];
}

export interface ExamItem {
  id: string; module: string; topicKey: string; label: string; prompt: string;
  kind: 'choice' | 'text'; choices?: string[]; placeholder?: string;
}
export interface ExamResult { id: string; ok: boolean; answer: string; explain: string; given: string; }

export interface Attempt {
  at: number;
  module: string;
  topicKey: string;
  ok: boolean;
  prompt?: string;
  given?: string;
  answer?: string;
  explain?: string;
  source: 'practice' | 'review' | 'exam';
}

export interface SrsCard {
  key: string;      // `${module}:${topicKey}`
  ease: number;
  interval: number; // days
  reps: number;
  lapses: number;
  due: number;      // epoch ms
  last: number | null;
}

export interface ExamRecord {
  id: string;
  at: number;
  minutes: number;
  modules: string[];
  total: number;
  right: number;
  byTopic: Record<string, { right: number; total: number }>;
}

export interface Settings {
  theme: 'dark' | 'light';
  dailyGoal: number;
  examMinutes: number;
  /** First-run tour finished or dismissed. */
  onboarded: boolean;
  /** Focus (Pomodoro) session length and break length, minutes. */
  focusMinutes: number;
  breakMinutes: number;
}

/** A finished (or stopped) focus session. */
export interface FocusSession {
  id: string;
  at: number;        // start, epoch ms
  planned: number;   // planned focus minutes
  seconds: number;   // focused seconds actually spent (pauses excluded)
  answered: number;  // questions answered during the session
  right: number;
  completed: boolean; // ran to the end rather than being stopped early
}

export interface AppState {
  version: 1;
  attempts: Attempt[];
  cards: Record<string, SrsCard>;
  visits: Record<string, number>;  // `${module}:${section}` -> last epoch ms
  notes: Record<string, string>;   // `${module}:${section}` -> markdown
  pins: string[];                  // `${module}:${section}`
  exams: ExamRecord[];
  sessions: FocusSession[];
  settings: Settings;
}

export interface SearchResult {
  module: string;
  section: string;
  anchor: string | null;
  title: string;        // plain text: chunk heading, tool title or section title
  sectionTitle: string; // plain text
  moduleTitle: string;  // plain text
  snippet: string;      // HTML: escaped text with <mark> around matched terms
  score: number;
  kind: 'section' | 'tool' | 'text';
  tool?: string;        // tool id when kind === 'tool'
}

/** Key helpers (shared convention `${module}:${x}`). */
export const cardKey = (module: string, topicKey: string): string => `${module}:${topicKey}`;
export const sectionKey = (module: string, section: string): string => `${module}:${section}`;
export function splitKey(key: string): { module: string; rest: string } {
  const i = key.indexOf(':');
  return i < 0 ? { module: key, rest: '' } : { module: key.slice(0, i), rest: key.slice(i + 1) };
}
