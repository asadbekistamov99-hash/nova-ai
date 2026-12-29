/** Direct API access to Gemini, OpenAI, Claude and a local Ollama server. */

export type ProviderType = 'gemini' | 'openai' | 'claude' | 'ollama';

export interface AIMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ProviderAccess {
  type: ProviderType;
  apiKey: string;
  ollamaUrl: string;
}

export type AIErrorCode = 'noKey' | 'badKey' | 'limit' | 'offline' | 'ollamaOffline' | 'noModels' | 'empty' | 'other';

/** The code has a translation under askAi.errors.*; detail is the provider's own wording. */
export class AIError extends Error {
  constructor(public code: AIErrorCode, public detail = '') {
    super(detail || code);
  }
}

const GEMINI = 'https://generativelanguage.googleapis.com/v1beta';
const OPENAI = 'https://api.openai.com/v1';
const CLAUDE = 'https://api.anthropic.com/v1';

const headers = ({ type, apiKey }: ProviderAccess): Record<string, string> => {
  switch (type) {
    case 'gemini':
      return { 'x-goog-api-key': apiKey };
    case 'openai':
      return { Authorization: `Bearer ${apiKey}` };
    case 'claude':
      return {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        // Without this header the API refuses calls made from a browser window.
        'anthropic-dangerous-direct-browser-access': 'true',
      };
    default:
      return {};
  }
};

const request = async (access: ProviderAccess, url: string, body?: unknown, signal?: AbortSignal): Promise<any> => {
  if (access.type !== 'ollama' && !access.apiKey) throw new AIError('noKey');
  let response: Response;
  try {
    response = await fetch(url, {
      method: body ? 'POST' : 'GET',
      headers: { ...headers(access), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new AIError(access.type === 'ollama' ? 'ollamaOffline' : 'offline');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = String(data?.error?.message ?? data?.error ?? `HTTP ${response.status}`);
    const badKey = response.status === 401 || response.status === 403 || /api key not valid/i.test(detail);
    throw new AIError(badKey ? 'badKey' : response.status === 429 ? 'limit' : 'other', detail);
  }
  return data;
};

const ollama = (access: ProviderAccess) => access.ollamaUrl.replace(/\/+$/, '');

/**
 * Models the key can use, preferred one first. Asked from the provider,
 * because fixed lists go out of date and retired names fail.
 */
export const listModels = async (access: ProviderAccess, signal?: AbortSignal): Promise<string[]> => {
  let models: string[];
  let preferred: RegExp | null = null;
  if (access.type === 'gemini') {
    const data = await request(access, `${GEMINI}/models?pageSize=1000`, undefined, signal);
    models = (data?.models ?? [])
      .filter((m: any) => m.supportedGenerationMethods?.includes('generateContent'))
      .map((m: any) => String(m.name).replace(/^models\//, ''))
      .filter((n: string) => /^gemini-/.test(n) && !/image|tts|audio|live|embedding|robotics|computer-use/.test(n));
    preferred = /^gemini-flash-latest$/;
  } else if (access.type === 'openai') {
    const data = await request(access, `${OPENAI}/models`, undefined, signal);
    models = (data?.data ?? [])
      .sort((a: any, b: any) => (b.created ?? 0) - (a.created ?? 0))
      .map((m: any) => String(m.id))
      .filter((n: string) => /^(gpt-|o\d|chatgpt-)/.test(n) && !/audio|realtime|transcribe|tts|image|search|instruct|codex|deep-research/.test(n));
    preferred = /^gpt-(?!.*(pro|nano))/;
  } else if (access.type === 'claude') {
    const data = await request(access, `${CLAUDE}/models?limit=100`, undefined, signal);
    models = (data?.data ?? []).map((m: any) => String(m.id));
    preferred = /sonnet/;
  } else {
    const data = await request(access, `${ollama(access)}/api/tags`, undefined, signal);
    models = (data?.models ?? []).map((m: any) => String(m.name));
  }
  if (!models.length) throw new AIError('noModels');
  const first = preferred && models.find((m) => preferred!.test(m));
  return first ? [first, ...models.filter((m) => m !== first)] : models;
};

export const sendChat = async (
  access: ProviderAccess, model: string, messages: AIMessage[], signal?: AbortSignal,
): Promise<string> => {
  let text: string | undefined;
  if (access.type === 'gemini') {
    const data = await request(access, `${GEMINI}/models/${encodeURIComponent(model)}:generateContent`, {
      contents: messages.map((m) => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.content }] })),
    }, signal);
    text = data?.candidates?.[0]?.content?.parts?.filter((p: any) => !p.thought).map((p: any) => p.text ?? '').join('');
  } else if (access.type === 'openai') {
    const data = await request(access, `${OPENAI}/chat/completions`, { model, messages }, signal);
    text = data?.choices?.[0]?.message?.content;
  } else if (access.type === 'claude') {
    const data = await request(access, `${CLAUDE}/messages`, { model, max_tokens: 8192, messages }, signal);
    text = data?.content?.filter((b: any) => b.type === 'text').map((b: any) => b.text).join('');
  } else {
    const data = await request(access, `${ollama(access)}/api/chat`, { model, messages, stream: false }, signal);
    text = data?.message?.content;
  }
  if (!text?.trim()) throw new AIError('empty');
  return text;
};
