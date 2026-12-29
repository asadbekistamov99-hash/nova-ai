import { useSyncExternalStore } from 'react';
import { nextMistakes, RunOptions, createSession, Session, toAttempt } from './session';
import { Attempt, Question, Test, uid } from './types';
import { ImportResult } from './importFile';

export type Screen = 'library' | 'paste' | 'prompt' | 'preview' | 'test' | 'edit' | 'run' | 'result';

interface State {
  loaded: boolean;
  /** The database could not be opened or written; data lives only until the app closes. */
  storageError: boolean;
  tests: Test[];
  attempts: Attempt[];
  screen: Screen;
  activeId: string | null;
  editQuestionId: string | null;
  pending: ImportResult[];
  importErrors: Array<{ name: string; code: string }>;
  session: Session | null;
}

// Kept outside React so that a running test survives switching to another module.
let state: State = {
  loaded: false, storageError: false, tests: [], attempts: [], screen: 'library',
  activeId: null, editQuestionId: null, pending: [], importErrors: [], session: null,
};
const listeners = new Set<() => void>();
export const getState = () => state;
export const setState = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};
export const useTests = () =>
  useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, getState);

// ------------------------------------------------------------------ storage
let db: IDBDatabase | null = null;
const done = <T,>(r: IDBRequest<T>) =>
  new Promise<T>((ok, fail) => {
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });

let loading: Promise<void> | null = null;
export const load = () =>
  (loading ??= (async () => {
    try {
      const open = indexedDB.open('nova_tests', 1);
      open.onupgradeneeded = () => {
        open.result.createObjectStore('tests', { keyPath: 'id' });
        open.result.createObjectStore('attempts', { keyPath: 'id' });
      };
      db = await done(open);
      const tx = db.transaction(['tests', 'attempts']);
      const [tests, attempts] = await Promise.all([
        done<Test[]>(tx.objectStore('tests').getAll()),
        done<Attempt[]>(tx.objectStore('attempts').getAll()),
      ]);
      setState({
        loaded: true,
        tests: [...state.tests, ...tests].sort((a, b) => b.createdAt - a.createdAt),
        attempts: [...state.attempts, ...attempts].sort((a, b) => b.date - a.date),
      });
    } catch {
      setState({ loaded: true, storageError: true });
    }
  })());

const write = (store: 'tests' | 'attempts', run: (s: IDBObjectStore) => void) => {
  if (!db) return;
  const tx = db.transaction(store, 'readwrite');
  tx.onabort = () => setState({ storageError: true });
  run(tx.objectStore(store));
};

const timers = new Map<string, ReturnType<typeof setTimeout>>();
/** Typing in the editor changes a test many times a second, so writes are grouped. */
const saveLater = (id: string) => {
  clearTimeout(timers.get(id));
  timers.set(
    id,
    setTimeout(() => {
      timers.delete(id);
      const test = state.tests.find((t) => t.id === id);
      if (test) write('tests', (s) => s.put(test));
    }, 300),
  );
};

// ------------------------------------------------------------------ actions
export const addTest = (title: string, questions: Question[]): Test => {
  const now = Date.now();
  const test: Test = { id: uid(), title, questions, createdAt: now, updatedAt: now, mistakes: [], starred: [] };
  setState({ tests: [test, ...state.tests] });
  write('tests', (s) => s.put(test));
  return test;
};

export const updateTest = (id: string, change: (t: Test) => Partial<Test>) => {
  setState({
    tests: state.tests.map((t) => (t.id === id ? { ...t, ...change(t), updatedAt: Date.now() } : t)),
  });
  saveLater(id);
};

export const updateQuestion = (testId: string, qid: string, change: (q: Question) => Question) =>
  updateTest(testId, (t) => ({ questions: t.questions.map((q) => (q.id === qid ? change(q) : q)) }));

export const deleteTest = (id: string) => {
  clearTimeout(timers.get(id));
  const gone = state.attempts.filter((a) => a.testId === id);
  setState({
    tests: state.tests.filter((t) => t.id !== id),
    attempts: state.attempts.filter((a) => a.testId !== id),
    screen: 'library',
    activeId: null,
  });
  write('tests', (s) => s.delete(id));
  write('attempts', (s) => gone.forEach((a) => s.delete(a.id)));
};

export const toggleStar = (testId: string, qid: string) =>
  updateTest(testId, (t) => ({
    starred: t.starred.includes(qid) ? t.starred.filter((x) => x !== qid) : [...t.starred, qid],
  }));

export const startRun = (test: Test, options: RunOptions) => {
  const session = createSession(test, options);
  if (session.items.length) setState({ session, activeId: test.id, screen: 'run' });
};

export const updateSession = (change: (s: Session) => Session) => {
  if (state.session) setState({ session: change(state.session) });
};

export const finishRun = () => {
  const s = state.session;
  if (!s || s.finishedAt) return;
  const session = { ...s, finishedAt: Math.min(Date.now(), s.endsAt ?? Infinity) };
  const attempt = toAttempt(session);
  if (!attempt.total) {
    setState({ session: null, screen: 'test' });
    return;
  }
  setState({ session, screen: 'result', attempts: [attempt, ...state.attempts] });
  write('attempts', (st) => st.put(attempt));
  updateTest(s.testId, (t) => ({ mistakes: nextMistakes(t, session) }));
};
