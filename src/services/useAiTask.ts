import { useSyncExternalStore } from 'react';
import { setRobotState, triggerRobotPulse } from '../stores/useRobotStore';
import { getSettings } from '../stores/useSettingsStore';
import { explainError, getAccess, resolveModel } from './aiAccess';
import { sendChat } from './aiProviders';

interface Task {
  busy: boolean;
  output: string;
  error: string | null;
  /** The reply was cut at the provider's length limit. */
  truncated: boolean;
}

// Module-level, so a running request and its result survive switching modules.
const values = new Map<string, unknown>();
const listeners = new Set<() => void>();
export const putKept = (key: string, value: unknown) => {
  values.set(key, value);
  listeners.forEach((l) => l());
};
/** Current value outside React. */
export const readKept = <T>(key: string, initial: T): T => (values.has(key) ? (values.get(key) as T) : initial);
export const watchKept = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** useState that keeps its value while the module is closed. */
export const useKept = <T>(key: string, initial: T): [T, (value: T) => void] => {
  const value = useSyncExternalStore(watchKept, () => (values.has(key) ? (values.get(key) as T) : initial));
  return [value, (v) => putKept(key, v)];
};

const IDLE: Task = { busy: false, output: '', error: null, truncated: false };

export const useAiTask = (name: string) => {
  const key = `task:${name}`;
  const [task] = useKept<Task>(key, IDLE);
  const patch = (p: Partial<Task>) => putKept(key, { ...((values.get(key) as Task) ?? IDLE), ...p });

  /** Sends one prompt; resolves with the reply, or null after an error. */
  const run = async (prompt: string, images?: string[], schema?: object): Promise<string | null> => {
    if ((values.get(key) as Task)?.busy) return null;
    patch({ busy: true, error: null });
    setRobotState('THINKING');
    try {
      const access = getAccess(getSettings());
      const { text, truncated } = await sendChat(access, await resolveModel(access), [{ role: 'user', content: prompt, images }], undefined, schema);
      patch({ busy: false, output: text, truncated });
      triggerRobotPulse('SUCCESS', 1500);
      return text;
    } catch (e) {
      patch({ busy: false, error: explainError(e) });
      triggerRobotPulse('ERROR', 2000);
      return null;
    }
  };
  return { ...task, run, setOutput: (output: string) => patch({ output, error: null, truncated: false }), setError: (error: string | null) => patch({ error }) };
};

const LANGUAGE_NAMES = { uz: 'Uzbek (Latin script)', en: 'English', ru: 'Russian' } as const;
export const languageName = (lang: keyof typeof LANGUAGE_NAMES) => LANGUAGE_NAMES[lang];

export const PLAIN = 'Use plain text: no Markdown symbols such as ** or #. Start list items with "- ".';
/** Marks where the user's material begins and ends, so text inside it is not taken for the task. */
export const quote = (text: string) => `<text>\n${text}\n</text>`;
