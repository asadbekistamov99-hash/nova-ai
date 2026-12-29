import { useState, useEffect } from 'react';

export const NOTCH_THEMES = ['nova', 'black', 'graphite', 'glass', 'sunset'] as const;
export type NotchTheme = (typeof NOTCH_THEMES)[number];

export interface SettingsState {
  privacyMode: boolean;
  activeProvider: 'openai' | 'gemini' | 'claude' | 'ollama';
  globalShortcut: string;
  autoStart: boolean;
  notchEnabled: boolean;
  notchAutoHide: boolean;
  notchHideFullscreen: boolean;
  notchTheme: NotchTheme;
  localOllamaUrl: string;
  gemini_api_key: string;
  openai_api_key: string;
  claude_api_key: string;
}

const DEFAULT_SETTINGS: SettingsState = {
  privacyMode: false,
  activeProvider: 'gemini',
  globalShortcut: 'Ctrl+Space',
  autoStart: false,
  notchEnabled: true,
  notchAutoHide: false,
  notchHideFullscreen: true,
  notchTheme: 'nova',
  localOllamaUrl: 'http://127.0.0.1:11434',
  gemini_api_key: '',
  openai_api_key: '',
  claude_api_key: '',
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
