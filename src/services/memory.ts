import { putKept, readKept } from './useAiTask';

/** What Nova keeps for the user, on this computer: reminders, facts and routines. */
export type Every = 'once' | 'day' | 'weekdays' | 'week';
export const EVERY: Every[] = ['once', 'day', 'weekdays', 'week'];
export interface Reminder { id: number; text: string; at: number; every: Every }
export interface Fact { id: number; text: string }
export const STEP_KINDS = ['open', 'close', 'volume', 'dark', 'play', 'timer', 'say'] as const;
export interface RoutineStep { do: (typeof STEP_KINDS)[number]; value: string }
export interface Routine { id: number; name: string; steps: RoutineStep[] }
/** Reminders that rang and wait for an answer. */
export interface Rang { id: number; text: string; at: number }

export const REMINDERS = 'nova.reminders';
export const FACTS = 'nova.facts';
export const ROUTINES = 'nova.routines';
export const RANG = 'nova.rang';

const load = (key: string) => {
  try {
    const list = JSON.parse(localStorage.getItem(key) ?? '[]');
    if (Array.isArray(list)) putKept(key, list);
  } catch {
    // Begins empty.
  }
};
[REMINDERS, FACTS, ROUTINES].forEach(load);

const list = <T>(key: string) => readKept<T[]>(key, []);
const save = (key: string, value: unknown[]) => {
  putKept(key, value);
  localStorage.setItem(key, JSON.stringify(value));
};
const newId = (key: string) => Math.max(0, ...list<{ id: number }>(key).map((x) => x.id)) + 1;
const remove = (key: string, id: number) => {
  const left = list<{ id: number }>(key).filter((x) => x.id !== id);
  const found = left.length < list(key).length;
  if (found) save(key, left);
  return found;
};
const clean = (v: unknown, most: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, most);

// ---------------------------------------------------------------- reminders
/** "2027-01-02T08:00" by the clock of this computer, whatever zone is written behind it. */
export const localTime = (value: unknown): number | null => {
  const m = /^(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d)/.exec(String(value ?? '').trim());
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const date = new Date(y, mo - 1, d, h, mi);
  return date.getMonth() === mo - 1 && date.getDate() === d && h < 24 && mi < 60 ? date.getTime() : null;
};
export const writeTime = (at: number): string => {
  const d = new Date(at);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`;
};
/** The next time after now, at the same hour of the clock. */
export const nextTime = (at: number, every: Every, now: number): number | null => {
  if (every === 'once') return null;
  const d = new Date(at);
  do {
    d.setDate(d.getDate() + (every === 'week' ? 7 : 1));
  } while (d.getTime() <= now || (every === 'weekdays' && [0, 6].includes(d.getDay())));
  return d.getTime();
};

export const addReminder = (text: unknown, at: number, every: unknown = 'once', now = Date.now()): Reminder | 'text' | 'past' => {
  const words = clean(text, 300);
  const often = EVERY.includes(every as Every) ? (every as Every) : 'once';
  if (!words) return 'text';
  let time: number | null = at;
  if (often === 'weekdays' && [0, 6].includes(new Date(at).getDay())) time = nextTime(at, often, now);
  else if (at <= now) time = nextTime(at, often, now);
  if (time === null) return 'past';
  const reminder = { id: newId(REMINDERS), text: words, at: time, every: often };
  save(REMINDERS, [...list<Reminder>(REMINDERS), reminder].sort((a, b) => a.at - b.at));
  return reminder;
};
export const removeReminder = (id: number) => remove(REMINDERS, id);

/** Takes out what is due, and puts the repeated ones at their next time. */
export const takeDue = (now = Date.now()): Reminder[] => {
  const all = list<Reminder>(REMINDERS);
  const due = all.filter((r) => r.at <= now);
  if (due.length) {
    save(REMINDERS, all.flatMap((r) => {
      if (r.at > now) return [r];
      const at = nextTime(r.at, r.every, now);
      return at === null ? [] : [{ ...r, at }];
    }).sort((a, b) => a.at - b.at));
  }
  return due;
};

// -------------------------------------------------------------------- facts
export const addFact = (text: unknown): Fact | null => {
  const words = clean(text, 300);
  const all = list<Fact>(FACTS);
  if (!words) return null;
  const same = all.find((f) => f.text.toLowerCase() === words.toLowerCase());
  if (same) return same;
  const fact = { id: newId(FACTS), text: words };
  save(FACTS, [...all, fact].slice(-100));
  return fact;
};
export const removeFact = (id: number) => remove(FACTS, id);

// ----------------------------------------------------------------- routines
export const readSteps = (value: unknown): RoutineStep[] =>
  (Array.isArray(value) ? value : [])
    .map((s) => ({ do: String(s?.do ?? ''), value: clean(s?.value, 300) }) as RoutineStep)
    .filter((s) => STEP_KINDS.includes(s.do) && (s.value || s.do === 'dark'))
    .slice(0, 20);

/** Small letters without signs, so that "Dars rejimi!" and "dars rejimi" are the same. */
const bare = (s: string) => s.toLowerCase().replace(/[‘’ʻʼ`']/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export const saveRoutine = (name: unknown, steps: unknown, id?: number): Routine | null => {
  const title = clean(name, 40);
  const ready = readSteps(steps);
  if (!bare(title) || !ready.length) return null;
  const all = list<Routine>(ROUTINES);
  const old = all.find((r) => (id !== undefined ? r.id === id : bare(r.name) === bare(title)));
  const routine = { id: old?.id ?? newId(ROUTINES), name: title, steps: ready };
  save(ROUTINES, old ? all.map((r) => (r === old ? routine : r)) : [...all, routine]);
  return routine;
};
export const removeRoutine = (id: number) => remove(ROUTINES, id);

const VERBS = /^(?:(?:iltimos|please|пожалуйста|start|run|turn on|switch on|включи|запусти|открой)\s+)+|(?:\s+(?:ni|yoq|yoqing|yoqib ber|boshla|boshlang|ishga tushir|ishga tushiring|qosh|och|on|please|пожалуйста))+$/g;
/** The routine a sentence names and nothing more: "dars rejimini yoq", "включи режим учёбы". */
export const routineFor = (sentence: string): Routine | undefined => {
  const whole = bare(sentence);
  const core = whole.replace(VERBS, '').trim();
  return list<Routine>(ROUTINES).find((r) => {
    const name = bare(r.name);
    return [whole, core].some((s) => s === name || s === `${name}ni`);
  });
};
