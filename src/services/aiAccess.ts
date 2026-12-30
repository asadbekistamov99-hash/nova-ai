import { AIError, listModels, ProviderAccess, ProviderType } from './aiProviders';
import { SettingsState } from '../stores/useSettingsStore';
import { t } from '../stores/useLanguageStore';

const MODEL_KEY = 'nova_chat_models';

const savedModels = (): Partial<Record<ProviderType, string>> => {
  try {
    return JSON.parse(localStorage.getItem(MODEL_KEY) ?? '{}');
  } catch {
    return {};
  }
};

export const saveModel = (provider: ProviderType, model: string) =>
  localStorage.setItem(MODEL_KEY, JSON.stringify({ ...savedModels(), [provider]: model }));

/** The model chosen in Ask AI if the provider still offers it, else its first one. */
export const pickModel = (provider: ProviderType, list: string[]): string => {
  const saved = savedModels()[provider];
  return saved && list.includes(saved) ? saved : list[0];
};

export const getAccess = (settings: SettingsState): ProviderAccess => {
  // Private mode promises that nothing leaves the computer.
  const type: ProviderType = settings.privacyMode ? 'ollama' : settings.activeProvider;
  return {
    type,
    apiKey: type === 'ollama' ? '' : settings[`${type}_api_key`].trim(),
    ollamaUrl: settings.localOllamaUrl,
    ...(type === 'experiential' ? { freeOnly: settings.experientialFreeOnly } : {}),
  };
};

/** Speech needs Gemini, OpenAI or Experiential Labs (not in its free plan): the active one of them, else whichever has a key. */
export const getSpeechAccess = (settings: SettingsState): ProviderAccess => {
  if (settings.privacyMode) throw new AIError('speechPrivate');
  const able = settings.experientialFreeOnly ? (['gemini', 'openai'] as const) : (['gemini', 'openai', 'experiential'] as const);
  const order = [...able].sort((a, b) => Number(b === settings.activeProvider) - Number(a === settings.activeProvider));
  const type = order.find((p) => settings[`${p}_api_key`].trim());
  if (!type) throw new AIError('noSpeech');
  return { type, apiKey: settings[`${type}_api_key`].trim(), ollamaUrl: '' };
};

const modelLists = new Map<string, string[]>();
export const resolveModel = async (access: ProviderAccess): Promise<string> => {
  const key = JSON.stringify(access);
  const list = modelLists.get(key) ?? (await listModels(access));
  // Local models come and go while the app is open, and what is free can change.
  if (access.type !== 'ollama' && !access.freeOnly) modelLists.set(key, list);
  return pickModel(access.type, list);
};

export const explainError = (e: unknown): string => {
  const err = e instanceof AIError ? e : new AIError('other', String((e as Error)?.message ?? e));
  return t(`askAi.errors.${err.code}`) + (err.detail ? `\n${err.detail}` : '');
};
