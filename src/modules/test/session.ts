import { Attempt, isPlayable, Mode, Question, Test, uid } from './types';

export interface RunItem {
  question: Question;
  /** Chosen option ids, or the typed text for input questions. */
  chosen: string[];
  typed: string;
  /** Practice: answer revealed. Cards: card rated. */
  checked: boolean;
  /** Cards only: the user's own rating. */
  known?: boolean;
}

export interface Session {
  testId: string;
  title: string;
  mode: Mode;
  items: RunItem[];
  index: number;
  startedAt: number;
  endsAt?: number;
  finishedAt?: number;
}

export type Source = 'all' | 'mistakes' | 'starred';

export interface RunOptions {
  mode: Mode;
  source: Source;
  from: number;
  to: number;
  count: number;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  /** 0 = no limit. */
  minutes: number;
}

export const shuffle = <T,>(list: T[]): T[] => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

/** Questions that the options select, before "count" is applied. */
export const pool = (test: Test, o: Pick<RunOptions, 'source' | 'from' | 'to'>): Question[] => {
  const ids = o.source === 'mistakes' ? test.mistakes : o.source === 'starred' ? test.starred : null;
  const base = ids ? test.questions.filter((q) => ids.includes(q.id)) : test.questions.slice(o.from - 1, o.to);
  return base.filter(isPlayable);
};

export const createSession = (test: Test, o: RunOptions): Session => {
  const all = pool(test, o);
  const picked = (o.shuffleQuestions ? shuffle(all) : all).slice(0, o.count || undefined);
  const now = Date.now();
  return {
    testId: test.id,
    title: test.title,
    mode: o.mode,
    index: 0,
    startedAt: now,
    endsAt: o.mode === 'exam' && o.minutes > 0 ? now + o.minutes * 60_000 : undefined,
    items: picked.map((q) => ({
      question: o.shuffleOptions ? { ...q, options: shuffle(q.options) } : q,
      chosen: [],
      typed: '',
      checked: false,
    })),
  };
};

const normalise = (s: string) =>
  s.trim().toLowerCase().replace(/[‘’ʻʼ`´]/g, "'").replace(/\s+/g, ' ').replace(/,(?=\d)/g, '.');

export const isMulti = (q: Question) => q.options.filter((o) => o.correct).length > 1;

export const isAnswered = (i: RunItem, mode: Mode) =>
  mode === 'cards' ? i.checked : i.question.kind === 'input' ? !!i.typed.trim() : i.chosen.length > 0;

export const isRight = (i: RunItem, mode: Mode): boolean => {
  if (mode === 'cards') return i.known === true;
  const right = i.question.options.filter((o) => o.correct);
  if (i.question.kind === 'input') return right.some((o) => normalise(o.text) === normalise(i.typed));
  return right.length === i.chosen.length && right.every((o) => i.chosen.includes(o.id));
};

/** Exams count every question; practice and cards count only the ones reached. */
export const counted = (s: Session): RunItem[] =>
  s.mode === 'exam' ? s.items : s.items.filter((i) => i.checked);

export const toAttempt = (s: Session): Attempt => {
  const items = counted(s);
  return {
    id: uid(),
    testId: s.testId,
    date: s.finishedAt ?? Date.now(),
    mode: s.mode,
    total: items.length,
    correct: items.filter((i) => isRight(i, s.mode)).length,
    durationMs: (s.finishedAt ?? Date.now()) - s.startedAt,
  };
};

/** A wrong answer adds the question to the mistakes list, a right one removes it. */
export const nextMistakes = (test: Test, s: Session): string[] => {
  const set = new Set(test.mistakes);
  counted(s).forEach((i) => (isRight(i, s.mode) ? set.delete(i.question.id) : set.add(i.question.id)));
  return test.questions.map((q) => q.id).filter((id) => set.has(id));
};

/** Assyst text format: "?" question, "+" correct, "-" wrong. */
export const toText = (questions: Question[]): string => {
  // A continuation line that starts with a marker would be read as a new item.
  const safe = (s: string) =>
    s.trim().replace(/\n+\s*(?=[?+\-–—−]|izoh\s*:)/gi, ' ').replace(/\n{2,}/g, '\n');
  return questions
    .map((q) =>
      [
        `?${safe(q.text)}`,
        ...q.options.map((o) => `${o.correct ? '+' : '-'}${safe(o.text)}`),
        ...(q.explanation ? [`Izoh: ${safe(q.explanation)}`] : []),
      ].join('\n'),
    )
    .join('\n\n');
};
