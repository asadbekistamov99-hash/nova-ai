import { useSyncExternalStore } from 'react';

export type ClipKind = 'text' | 'url' | 'email' | 'phone' | 'code' | 'secret';
export interface Clip {
  id: string;
  text: string;
  kind: ClipKind;
  time: number;
  pinned: boolean;
}

const KEY = 'nova_clips';
const MAX_ITEMS = 200;
const MAX_ITEM = 20_000;
const MAX_TOTAL = 1_500_000; // localStorage holds about 5 MB for the whole app

const luhn = (digits: string) =>
  [...digits].reverse().reduce((sum, d, i) => {
    const n = Number(d) * (i % 2 ? 2 : 1);
    return sum + (n > 9 ? n - 9 : n);
  }, 0) % 10 === 0;

export const classify = (raw: string): ClipKind => {
  const s = raw.trim();
  const digits = s.replace(/[\s-]/g, '');
  if (/^\d{16,19}$/.test(digits) && luhn(digits)) return 'secret'; // bank card
  if (/^https?:\/\/\S+$/i.test(s)) return 'url';
  if (/^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(s)) return 'email';
  if (/^\+?[\d\s()-]{7,20}$/.test(s) && digits.replace(/\D/g, '').length >= 7) return 'phone';
  // One word mixing letters, digits and symbols looks like a password or key.
  const plain = s.replace(/['‘’ʻ-]/g, ''); // O'zbekiston-2026 is an ordinary word
  const mixed = [/[a-z]/, /[A-Z]/, /\d/, /[^\w\s]/].filter((r) => r.test(plain)).length;
  if (/^\S{8,200}$/.test(s) && !/[\\/]/.test(s) && /\d/.test(s) && (mixed >= 4 || (mixed >= 3 && s.length >= 20))) return 'secret';
  if (/[{};]\s*$/m.test(s) && /[=(){}<>]/.test(s)) return 'code';
  return 'text';
};

const read = (): { clips: Clip[]; enabled: boolean } => {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? '');
    return { clips: Array.isArray(d.clips) ? d.clips : [], enabled: d.enabled !== false };
  } catch {
    return { clips: [], enabled: true };
  }
};

let state = read();
const listeners = new Set<() => void>();
const update = (next: Partial<typeof state>) => {
  state = { ...state, ...next };
  // Secrets stay in memory only.
  let total = 0;
  const kept = [...state.clips]
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.time - a.time)
    .filter((c) => c.kind !== 'secret' && (total += c.text.length) <= MAX_TOTAL)
    .sort((a, b) => b.time - a.time);
  try {
    localStorage.setItem(KEY, JSON.stringify({ clips: kept, enabled: state.enabled }));
  } catch {
    // Storage is full: the history still works until the app closes.
  }
  listeners.forEach((l) => l());
};

// The notch window shows the history that the main window records.
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => {
  if (e.key !== KEY) return;
  state = read();
  listeners.forEach((l) => l());
});

export const useClips = () =>
  useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, () => state);

export const addClip = (raw: string) => {
  const text = raw.slice(0, MAX_ITEM);
  if (!state.enabled || !text.trim()) return;
  const old = state.clips.find((c) => c.text === text);
  const clip: Clip = { id: `${Date.now()}${Math.random()}`, text, kind: classify(text), time: Date.now(), pinned: !!old?.pinned };
  const rest = state.clips.filter((c) => c !== old);
  let free = MAX_ITEMS - 1 - rest.filter((c) => c.pinned).length;
  update({ clips: [clip, ...rest.filter((c) => c.pinned || free-- > 0)] });
};
export const togglePin = (id: string) => update({ clips: state.clips.map((c) => (c.id === id ? { ...c, pinned: !c.pinned } : c)) });
export const removeClip = (id: string) => update({ clips: state.clips.filter((c) => c.id !== id) });
export const clearClips = () => update({ clips: state.clips.filter((c) => c.pinned) });
export const setClipsEnabled = (enabled: boolean) => update({ enabled });
