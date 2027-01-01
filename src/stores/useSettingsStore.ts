import { desktop } from '../services/desktop';
import { useState, useEffect } from 'react';

export const NOTCH_THEMES = ['nova', 'black', 'graphite', 'glass', 'sunset'] as const;
export type NotchTheme = (typeof NOTCH_THEMES)[number];

export const CLOCK_STYLES = ['bold', 'thin', 'neon', 'glass'] as const;
/** Row (top, middle, bottom) and column (left, centre, right). */
export const CLOCK_PLACES = ['tl', 'tc', 'tr', 'ml', 'mc', 'mr', 'bl', 'bc', 'br'] as const;

export interface SettingsState {
  privacyMode: boolean;
  activeProvider: 'openai' | 'gemini' | 'claude' | 'experiential' | 'ollama';
  globalShortcut: string;
  autoStart: boolean;
  notchEnabled: boolean;
  notchAutoHide: boolean;
  notchHideFullscreen: boolean;
  /** Small over other programs, so that browser tabs stay in sight. */
  notchCompact: boolean;
  notchTheme: NotchTheme;
  wallpaper: string;
  clockEnabled: boolean;
  clockStyle: (typeof CLOCK_STYLES)[number];
  clockPlace: (typeof CLOCK_PLACES)[number];
  /** Empty for the normal pointer. */
  cursorShape: string;
  cursorSize: number;
  localOllamaUrl: string;
  gemini_api_key: string;
  openai_api_key: string;
  claude_api_key: string;
  experiential_api_key: string;
  /** Never a paid model with that key. */
  experientialFreeOnly: boolean;
  /** Jarvis changes files without asking; what cannot be taken back is always asked. */
  jarvisFree: boolean;
  /** Listens for "Hey Nova" and "Stop Nova", on this computer only. */
  wakeWord: boolean;
  novaSpeaks: boolean;
}

const DEFAULT_SETTINGS: SettingsState = {
  privacyMode: false,
  activeProvider: 'gemini',
  globalShortcut: 'Ctrl+Space',
  autoStart: false,
  notchEnabled: true,
  notchAutoHide: false,
  notchHideFullscreen: true,
  notchCompact: true,
  notchTheme: 'nova',
  wallpaper: '',
  clockEnabled: false,
  clockStyle: 'bold',
  clockPlace: 'tr',
  cursorShape: '',
  cursorSize: 32,
  localOllamaUrl: 'http://127.0.0.1:11434',
  gemini_api_key: '',
  openai_api_key: '',
  claude_api_key: '',
  experiential_api_key: '',
  experientialFreeOnly: true,
  jarvisFree: false,
  wakeWord: true,
  novaSpeaks: true,
};

let currentSettings: SettingsState = { ...DEFAULT_SETTINGS };

// Load from localStorage if present
try {
  const saved = localStorage.getItem('nova_settings');
  if (saved) {
    currentSettings = { ...DEFAULT_SETTINGS, ...JSON.parse(saved) };
  }
} catch {
  // Use default
}

if (desktop()?.firstStart?.autoStart) {
  currentSettings = { ...currentSettings, autoStart: true };
  localStorage.setItem('nova_settings', JSON.stringify(currentSettings));
}

const listeners = new Set<(settings: SettingsState) => void>();

export const getSettings = () => currentSettings;

export const updateSettings = (partial: Partial<SettingsState>) => {
  currentSettings = { ...currentSettings, ...partial };
  localStorage.setItem('nova_settings', JSON.stringify(currentSettings));
  listeners.forEach((fn) => fn(currentSettings));
};

// The notch is a second window with its own copy of this store.
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => {
  if (e.key !== 'nova_settings' || !e.newValue) return;
  currentSettings = { ...DEFAULT_SETTINGS, ...JSON.parse(e.newValue) };
  listeners.forEach((fn) => fn(currentSettings));
});

export const useSettings = () => {
  const [settings, setSettings] = useState<SettingsState>(currentSettings);

  useEffect(() => {
    const listener = (newVal: SettingsState) => setSettings(newVal);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  return {
    settings,
    updateSettings,
  };
};
