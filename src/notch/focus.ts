import { useSyncExternalStore } from 'react';

export interface Timer { total: number; /** When it ends; 0 while paused or off. */ end: number; /** Seconds left while paused. */ left: number }
export interface Task { id: string; text: string; done: boolean; /** Reminder time, 0 for none. */ at: number }
interface State { timer: Timer | null; tasks: Task[]; note: string }

const KEY = 'nova_focus';
const read = (): State => {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? '');
    return { timer: d.timer ?? null, tasks: Array.isArray(d.tasks) ? d.tasks : [], note: String(d.note ?? '') };
  } catch {
    return { timer: null, tasks: [], note: '' };
  }
};
let state = read();
const listeners = new Set<() => void>();
export const setFocus = (p: Partial<State>) => {
  state = { ...state, ...p };
  localStorage.setItem(KEY, JSON.stringify(state));
  listeners.forEach((l) => l());
};
export const getFocus = () => state;
export const useFocus = () =>
  useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, getFocus);

export const secondsLeft = (t: Timer, now: number) => (t.end ? Math.max(0, Math.ceil((t.end - now) / 1000)) : t.left);
export const clock = (s: number) => {
  const h = Math.floor(s / 3600);
  const rest = `${String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  return h ? `${h}:${rest}` : rest;
};

/** "15:30 Dars" or "Dars 15:30" → a reminder at the next 15:30. */
export const parseTask = (raw: string, now = new Date()): { text: string; at: number } => {
  const m = /(?:^|\s)([01]?\d|2[0-3]):([0-5]\d)(?=\s|$)/.exec(raw);
  if (!m) return { text: raw.trim(), at: 0 };
  const at = new Date(now);
  at.setHours(Number(m[1]), Number(m[2]), 0, 0);
  if (at.getTime() <= now.getTime()) at.setDate(at.getDate() + 1);
  return { text: raw.replace(m[0], ' ').replace(/\s+/g, ' ').trim() || m[0].trim(), at: at.getTime() };
};
