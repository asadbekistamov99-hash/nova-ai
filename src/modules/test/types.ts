export interface Option {
  id: string;
  text: string;
  correct: boolean;
  images?: string[];
}

export interface Question {
  id: string;
  /** 'choice' = one or several correct options; 'input' = the options are the accepted typed answers. */
  kind: 'choice' | 'input';
  text: string;
  images?: string[];
  options: Option[];
  explanation?: string;
}

export interface Test {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  questions: Question[];
  /** Question ids whose latest answer was wrong. */
  mistakes: string[];
  starred: string[];
}

export type Mode = 'practice' | 'exam' | 'cards';

export interface Attempt {
  id: string;
  testId: string;
  date: number;
  mode: Mode;
  total: number;
  correct: number;
  durationMs: number;
}

/** One line of a source document, with the formatting that applies to all of its text. */
export interface SourceLine {
  text: string;
  /** Formatting flags such as "hl", "c:FF0000", "b", "u", "i". */
  fmt?: string[];
  images?: string[];
}

export interface SourceDoc {
  lines: SourceLine[];
  /** Questions already recognised structurally (question tables in Word). */
  questions?: Question[];
  /** Pictures the app cannot show (WMF/EMF). */
  skippedImages?: number;
}

export const uid = (): string =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

/** A question can be scored only if a correct answer is known. */
export const isPlayable = (q: Question): boolean =>
  q.options.some((o) => o.correct) && (q.kind === 'input' || q.options.length >= 2);
