/** Direct API access to Gemini, OpenAI, Claude, the Experiential Labs gateway and a local Ollama server. */

export type ProviderType = 'gemini' | 'openai' | 'claude' | 'experiential' | 'ollama';

export interface AIMessage {
  role: 'user' | 'assistant';
  content: string;
  /** Pictures as data: URLs. */
  images?: string[];
}

export interface AIReply {
  text: string;
  /** The provider stopped at its length limit. */
  truncated: boolean;
}

export interface ProviderAccess {
  type: ProviderType;
  apiKey: string;
  ollamaUrl: string;
  /** Experiential Labs: only the models of its free plan. */
  freeOnly?: boolean;
}

export type AIErrorCode = 'noKey' | 'badKey' | 'authKey' | 'limit' | 'freeLimit' | 'noFree' | 'payment' | 'offline' | 'ollamaOffline' | 'noModels' | 'empty' | 'noSpeech' | 'speechPrivate' | 'noVision' | 'tooLong' | 'busyServer' | 'other';

/** The code has a translation under askAi.errors.*; detail is the provider's own wording. */
export class AIError extends Error {
  constructor(public code: AIErrorCode, public detail = '') {
    super(detail || code);
  }
}

const GEMINI = 'https://generativelanguage.googleapis.com/v1beta';
const OPENAI = 'https://api.openai.com/v1';
/** One key for the models of many makers, spoken to like OpenAI: docs.experientiallabs.ai */
const EXPERIENTIAL = 'https://api.experientiallabs.ai/v1';
const CLAUDE = 'https://api.anthropic.com/v1';

const splitDataUrl = (url: string) => {
  const m = /^data:([^;,]+)[^,]*,(.*)$/s.exec(url);
  return { type: m?.[1] ?? 'image/png', data: m?.[2] ?? '' };
};
const geminiFile = (url: string) => {
  const { type, data } = splitDataUrl(url);
  return { inline_data: { mime_type: type, data } };
};

const headers = ({ type, apiKey }: ProviderAccess): Record<string, string> => {
  switch (type) {
    case 'gemini':
      return { 'x-goog-api-key': apiKey };
    case 'openai':
    case 'experiential':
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

/** Joins Ollama's stream, which keeps slow computers from running into a timeout. */
const readStream = async (response: Response) => {
  let content = '';
  let last: any = null;
  try {
    for (const line of (await response.text()).split('\n')) {
      if (!line.trim()) continue;
      last = JSON.parse(line);
      if (last.error) throw new AIError('other', String(last.error));
      content += last.message?.content ?? '';
    }
  } catch (e) {
    throw e instanceof AIError ? e : new AIError('ollamaOffline');
  }
  return { ...last, message: { content } };
};

const request = async (access: ProviderAccess, url: string, body?: unknown, signal?: AbortSignal): Promise<any> => {
  if (access.type !== 'ollama' && !access.apiKey) throw new AIError('noKey');
  let response: Response;
  for (let attempt = 0; ; attempt += 1) {
    try {
      response = await fetch(url, {
        method: body ? 'POST' : 'GET',
        headers: { ...headers(access), ...(body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}) },
        body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
        signal,
      });
    } catch (e) {
      if (signal?.aborted) throw e;
      throw new AIError(access.type === 'ollama' ? 'ollamaOffline' : 'offline');
    }
    // Overloaded for a moment, which is common with free Gemini keys.
    if (![502, 503, 529].includes(response.status) || access.type === 'ollama' || attempt === 2) break;
    await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
  }
  if (response.ok && response.headers.get('content-type')?.includes('ndjson')) return readStream(response);
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = String(data?.error?.message ?? data?.error ?? `HTTP ${response.status}`);
    const badKey = response.status === 401 || response.status === 403 || /api key not valid/i.test(detail);
    // Google's newer keys begin with "AQ." and are refused for more reasons than a typing mistake.
    throw new AIError(badKey ? (access.type === 'gemini' && access.apiKey.startsWith('AQ.') ? 'authKey' : 'badKey') : data?.error?.code === 'free_limit_reached' || (response.status === 429 && access.freeOnly) ? 'freeLimit' : response.status === 402 ? 'payment' : response.status === 429 ? 'limit' : [502, 503, 529].includes(response.status) ? 'busyServer' : 'other', detail);
  }
  return data;
};

const ollama = (access: ProviderAccess) => access.ollamaUrl.replace(/\/+$/, '');

export interface FreePlan {
  models: string[];
  left: number;
  limit: number;
  /** The account goes on with paid credits once the free tokens are used up. */
  paysAfter: boolean;
}

/** The free models of an Experiential Labs key and what is left of them today. */
export const freePlan = async (access: ProviderAccess, signal?: AbortSignal): Promise<FreePlan> => {
  const data = await request(access, 'https://api.experientiallabs.ai/api/v1/credits', undefined, signal);
  const free = data?.data?.plan?.free_core;
  if (!free?.models?.length) throw new AIError('noFree');
  return {
    models: free.models.map((m: any) => String(m.slug)),
    left: Math.max(0, Number(free.today?.remaining_tokens) || 0),
    limit: Number(free.today?.limit_tokens) || 0,
    paysAfter: !!free.continue_on_credits,
  };
};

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
  } else if (access.type === 'experiential' && access.freeOnly) {
    // Clef only makes decisions, it does not chat.
    models = (await freePlan(access, signal)).models.filter((n) => !/^clef|decision/.test(n));
    preferred = /^gpt-.*luna/;
  } else if (access.type === 'experiential') {
    const data = await request(access, `${EXPERIENTIAL}/models`, undefined, signal);
    // Hundreds of models of every kind; in order of the alphabet, so that typing finds one.
    models = (data?.data ?? [])
      .filter((m: any) => m.supports_completions !== false && !m.emits_images)
      .map((m: any) => String(m.id))
      .filter((n: string) => !/audio|realtime|transcri|whisper|tts|speech|voice|image|video|embed|rerank|moderation|live|ocr|music|-base$/i.test(n))
      .sort((a: string, b: string) => a.localeCompare(b));
    preferred = [/^gpt-6-luna$/, /^gemini-.*flash/, /^gpt-.*mini/, /^claude-.*haiku/].find((p) => models.some((m) => p.test(m))) ?? null;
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

/** When each Gemini model may be asked again. */
const full = new Map<string, number>();
let others: { key: string; names: string[] } | null = null;
/** Google counts the free requests of every model by itself, so when one is used up the next can still answer. */
const withRoom = async <T,>(access: ProviderAccess, model: string, signal: AbortSignal | undefined, ask: (model: string) => Promise<T>): Promise<T> => {
  const rests = (name: string) => (full.get(`${access.apiKey} ${name}`) ?? 0) > Date.now();
  let first: unknown;
  const tried = new Set<string>();
  for (let name: string | undefined = model; name && tried.size < 4;) {
    if (!rests(name)) {
      tried.add(name);
      try {
        return await ask(name);
      } catch (e) {
        const limit = e instanceof AIError && e.code === 'limit';
        // What a stand-in cannot do says nothing about the model that was chosen.
        if (!limit && (!first || signal?.aborted)) throw e;
        first ??= e;
        full.set(`${access.apiKey} ${name}`, Date.now() + (limit && /per ?day/i.test((e as AIError).detail) ? 3600_000 : 60_000));
      }
    }
    if (others?.key !== access.apiKey) {
      const names = (await listModels(access, signal).catch(() => [] as string[])).filter((n) => /^gemini-[\d.a-z-]*flash/.test(n));
      others = { key: access.apiKey, names };
    }
    name = others.names.find((n) => !tried.has(n) && !rests(n));
  }
  if (first) throw first;
  return ask(model); // all of them rest: the service says so itself
};

export const sendChat = async (
  access: ProviderAccess, model: string, messages: AIMessage[], signal?: AbortSignal,
  /** JSON schema of the reply; only Ollama is held to it. */
  schema?: object,
): Promise<AIReply> => {
  let text: string | undefined;
  let truncated = false;
  if (access.type === 'gemini') {
    const data = await withRoom(access, model, signal, (name) => request(access, `${GEMINI}/models/${encodeURIComponent(name)}:generateContent`, {
      contents: messages.map((m) => ({ role: m.role === 'user' ? 'user' : 'model', parts: [...(m.images ?? []).map(geminiFile), { text: m.content }] })),
    }, signal));
    text = data?.candidates?.[0]?.content?.parts?.filter((p: any) => !p.thought).map((p: any) => p.text ?? '').join('');
    truncated = data?.candidates?.[0]?.finishReason === 'MAX_TOKENS';
  } else if (access.type === 'openai' || access.type === 'experiential') {
    const data = await request(access, `${access.type === 'openai' ? OPENAI : EXPERIENTIAL}/chat/completions`, {
      model,
      messages: messages.map((m) => ({
        role: m.role,
        content: m.images?.length
          ? [...m.images.map((url) => ({ type: 'image_url', image_url: { url } })), { type: 'text', text: m.content }]
          : m.content,
      })),
    }, signal);
    text = data?.choices?.[0]?.message?.content;
    truncated = data?.choices?.[0]?.finish_reason === 'length';
  } else if (access.type === 'claude') {
    const data = await request(access, `${CLAUDE}/messages`, {
      model,
      max_tokens: 16000,
      messages: messages.map((m) => ({
        role: m.role,
        content: m.images?.length
          ? [
              ...m.images.map((url) => {
                const { type, data: bytes } = splitDataUrl(url);
                return { type: 'image', source: { type: 'base64', media_type: type, data: bytes } };
              }),
              { type: 'text', text: m.content },
            ]
          : m.content,
      })),
    }, signal);
    text = data?.content?.filter((b: any) => b.type === 'text').map((b: any) => b.text).join('');
    truncated = data?.stop_reason === 'max_tokens';
  } else {
    // Ollama silently drops what does not fit its context, so size it to the
    // prompt (Uzbek and Russian take about one token per 2.5 characters).
    const input = Math.ceil(messages.reduce((n, m) => n + m.content.length + (m.images?.length ?? 0) * 4000, 0) / 2.5);
    const needed = input + Math.min(8192, Math.max(schema ? 8192 : 2048, input)); // the reply shares the context
    if (input > 32768) throw new AIError('tooLong');
    if (messages.some((m) => m.images?.length)) {
      const info = await request(access, `${ollama(access)}/api/show`, { model }, signal);
      if (Array.isArray(info?.capabilities) && !info.capabilities.includes('vision')) throw new AIError('noVision', model);
    }
    const data = await request(access, `${ollama(access)}/api/chat`, {
      model,
      stream: true,
      ...(schema ? { format: schema } : {}),
      options: { num_ctx: Math.max(4096, needed) },
      messages: messages.map((m) => ({
        role: m.role,
        content: m.content,
        ...(m.images?.length ? { images: m.images.map((url) => splitDataUrl(url).data) } : {}),
      })),
    }, signal);
    text = data?.message?.content?.replace(/^\s*<think>[\s\S]*?<\/think>\s*/, '');
    truncated = data?.done_reason === 'length';
  }
  if (!text?.trim()) throw new AIError('empty');
  // Small models repeat the marks that quote() puts around the material.
  return { text: text.trim().replace(/^<text>\s*|\s*<\/text>$/g, ''), truncated };
};

/** Speech to text for one WAV recording; not with Claude or Ollama. */
export const transcribe = async (access: ProviderAccess, model: string, wav: Blob, instruction: string): Promise<string> => {
  if (access.type === 'gemini') {
    const url = await new Promise<string>((ok, fail) => {
      const reader = new FileReader();
      reader.onload = () => ok(String(reader.result));
      reader.onerror = () => fail(reader.error);
      reader.readAsDataURL(wav);
    });
    try {
      return (await sendChat(access, model, [{ role: 'user', content: instruction, images: [url] }])).text.trim();
    } catch (e) {
      if (e instanceof AIError && e.code === 'empty') return '';
      throw e;
    }
  }
  if (access.type !== 'openai' && access.type !== 'experiential') throw new AIError('noSpeech');
  const base = access.type === 'openai' ? OPENAI : EXPERIENTIAL;
  const list = await request(access, `${base}/models`);
  const speech = (list?.data ?? [])
    .sort((a: any, b: any) => (b.created ?? 0) - (a.created ?? 0))
    .map((m: any) => String(m.id))
    .find((n: string) => (access.type === 'openai' ? /transcribe/ : /transcribe|whisper/).test(n) && !/diarize|realtime|live|mini/.test(n));
  if (!speech && access.type !== 'openai') throw new AIError('noSpeech');
  const form = new FormData();
  form.append('model', speech ?? 'whisper-1');
  form.append('file', wav, 'speech.wav');
  form.append('prompt', instruction);
  const data = await request(access, `${base}/audio/transcriptions`, form);
  return String(data?.text ?? '').trim();
};
