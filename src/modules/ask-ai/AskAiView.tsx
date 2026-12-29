import React, { useEffect, useRef, useState } from 'react';
import { Send, Bot, User, Sparkles, Copy, Check, AlertCircle, Loader2, Settings as SettingsIcon } from 'lucide-react';
import { useLanguage } from '../../stores/useLanguageStore';
import { useRobot } from '../../stores/useRobotStore';
import { useNavigation } from '../../stores/useNavigationStore';
import { useSettings } from '../../stores/useSettingsStore';
import { AIError, listModels, ProviderAccess, ProviderType, sendChat } from '../../services/aiProviders';

interface Message {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  timestamp: string;
  error?: boolean;
}

const MODEL_KEY = 'nova_chat_models';
const savedModels = (): Partial<Record<ProviderType, string>> => {
  try {
    return JSON.parse(localStorage.getItem(MODEL_KEY) ?? '{}');
  } catch {
    return {};
  }
};
const now = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export const AskAiView: React.FC = () => {
  const { t } = useLanguage();
  const { setRobotState, triggerRobotPulse } = useRobot();
  const { settings, updateSettings } = useSettings();
  const { navigateTo } = useNavigation();
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [models, setModels] = useState<string[]>([]);
  const [model, setModel] = useState('');
  const [setupError, setSetupError] = useState<string | null>(null);
  const [isCopied, setIsCopied] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  // Private mode promises that nothing leaves the computer.
  const provider: ProviderType = settings.privacyMode ? 'ollama' : settings.activeProvider;
  const access: ProviderAccess = {
    type: provider,
    apiKey: provider === 'ollama' ? '' : settings[`${provider}_api_key`].trim(),
    ollamaUrl: settings.localOllamaUrl,
  };

  const explain = (e: unknown): string => {
    const err = e instanceof AIError ? e : new AIError('other', String((e as Error)?.message ?? e));
    return t(`askAi.errors.${err.code}`) + (err.detail ? `\n${err.detail}` : '');
  };

  useEffect(() => {
    const abort = new AbortController();
    setModels([]);
    setModel('');
    setSetupError(null);
    listModels(access, abort.signal)
      .then((list) => {
        const saved = savedModels()[provider];
        setModels(list);
        setModel(saved && list.includes(saved) ? saved : list[0]);
      })
      .catch((e) => !abort.signal.aborted && setSetupError(explain(e)));
    return () => abort.abort();
  }, [provider, access.apiKey, access.ollamaUrl]);

  useEffect(() => () => abortRef.current?.abort(), []);
  useEffect(() => endRef.current?.scrollIntoView({ block: 'end' }), [messages, isLoading]);

  const chooseModel = (name: string) => {
    setModel(name);
    localStorage.setItem(MODEL_KEY, JSON.stringify({ ...savedModels(), [provider]: name }));
  };

  const handleSend = async () => {
    const text = inputText.trim();
    if (!text || isLoading || !model) return;
    const userMsg: Message = { id: Date.now().toString(), sender: 'user', text, timestamp: now() };
    // A failed question and its error message are not part of the conversation.
    const history = messages.filter((m, i) => !m.error && !messages[i + 1]?.error);
    setMessages((prev) => [...prev, userMsg]);
    setInputText('');
    setRobotState('THINKING');
    setIsLoading(true);
    const abort = new AbortController();
    abortRef.current = abort;
    const reply = (body: string, error = false) =>
      setMessages((prev) => [
        ...prev,
        { id: `${Date.now()}-a`, sender: 'assistant', text: body, timestamp: now(), error },
      ]);
    try {
      reply(
        await sendChat(
          access, model,
          [...history, userMsg].map((m) => ({ role: m.sender, content: m.text })),
          abort.signal,
        ),
      );
      triggerRobotPulse('SPEAKING', 1500);
    } catch (e) {
      if (abort.signal.aborted) {
        setRobotState('IDLE');
        return;
      }
      reply(explain(e), true);
      triggerRobotPulse('ERROR', 2000);
    } finally {
      if (!abort.signal.aborted) setIsLoading(false);
    }
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setIsCopied(id);
    setTimeout(() => setIsCopied(null), 2000);
  };

  return (
    <div className="flex-1 flex flex-col h-[calc(100vh-8.5rem)] px-6 py-2 select-text">
      {/* Top Header & Provider/Model Selector */}
      <div className="flex items-center justify-between pb-3 border-b border-nova-border/50">
        <div className="flex items-center gap-2">
          <Bot className="w-5 h-5 text-nova-cyan" />
          <h2 className="text-base font-bold text-white tracking-wide">{t('modules.ask_ai')}</h2>
        </div>

        <div className="flex items-center gap-3">
          <select
            value={provider}
            disabled={settings.privacyMode || isLoading}
            aria-label={t('askAi.provider')}
            onChange={(e) => updateSettings({ activeProvider: e.target.value as ProviderType })}
            className="max-w-52 bg-[#091530]/80 text-xs text-nova-cyan border border-nova-border/60 rounded-lg px-3 py-1.5 focus:outline-none focus:border-nova-cyan transition-all duration-200 disabled:opacity-50"
          >
            <option value="gemini">Gemini</option>
            <option value="openai">OpenAI</option>
            <option value="claude">Claude</option>
            <option value="ollama">Ollama</option>
          </select>
          <select
            value={model}
            disabled={!models.length || isLoading}
            aria-label={t('askAi.model')}
            onChange={(e) => chooseModel(e.target.value)}
            className="max-w-52 bg-[#091530]/80 text-xs text-nova-cyan border border-nova-border/60 rounded-lg px-3 py-1.5 focus:outline-none focus:border-nova-cyan transition-all duration-200 disabled:opacity-50"
          >
            {models.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        </div>
      </div>

      {setupError && (
        <div role="alert" className="mt-3 flex items-center gap-3 p-3 rounded-xl bg-amber-950/50 border border-amber-500/40 text-xs text-amber-100">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span className="flex-1 whitespace-pre-wrap">{setupError}</span>
          <button type="button" onClick={() => navigateTo('settings')} className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-amber-400/50 hover:bg-amber-900/50">
            <SettingsIcon className="w-3.5 h-3.5" /> {t('modules.settings')}
          </button>
        </div>
      )}

      {/* Messages Scroll Area */}
      <div className="flex-1 overflow-y-auto py-4 space-y-4 pr-2">
        {!messages.length && !setupError && <p className="text-sm text-slate-400">{t('askAi.greeting')}</p>}
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex items-start gap-3 ${m.sender === 'user' ? 'flex-row-reverse' : ''}`}
          >
            <div
              className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                m.sender === 'user'
                  ? 'bg-nova-blue text-white'
                  : 'bg-nova-cyan/20 text-nova-cyan border border-nova-cyan/40 shadow-glow-cyan-sm'
              }`}
            >
              {m.sender === 'user' ? <User className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
            </div>

            <div
              className={`max-w-[75%] p-4 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap transition-all duration-200 ${
                m.sender === 'user'
                  ? 'bg-gradient-to-r from-nova-blue to-blue-500 text-white rounded-tr-none shadow-glow-blue-sm'
                  : `glass-panel text-slate-200 rounded-tl-none border border-nova-border/80 ${m.error ? 'border-red-400/60 bg-red-950/20' : ''}`
              }`}
            >
              <div className="flex items-center justify-between gap-4 mb-1">
                <span className="text-[11px] font-semibold text-slate-400">
                  {m.sender === 'user' ? t('askAi.you') : 'NOVA AI'}
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-slate-400">{m.timestamp}</span>
                  {m.sender === 'assistant' && (
                    <button
                      onClick={() => handleCopy(m.id, m.text)}
                      className="text-slate-400 hover:text-nova-cyan transition-colors"
                      title="Copy"
                    >
                      {isCopied === m.id ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  )}
                </div>
              </div>
              <p className="font-mono text-xs text-slate-100">{m.text}</p>
            </div>
          </div>
        ))}
        {isLoading && <Loader2 className="w-5 h-5 text-nova-cyan animate-spin" data-testid="loading" />}
        <div ref={endRef} />
      </div>

      {/* Input Form */}
      <div className="pt-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="flex items-center gap-2.5 bg-[#091530]/80 p-2.5 rounded-xl border border-nova-border/60 backdrop-blur-sm focus-within:border-nova-border focus-within:shadow-glow-cyan-sm transition-all duration-200"
        >
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={t('askAi.placeholder')}
            disabled={isLoading}
            className="flex-1 bg-transparent text-sm text-slate-100 px-3 py-2 focus:outline-none placeholder-slate-500 disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={!inputText.trim() || isLoading || !model}
            className="p-2.5 rounded-lg bg-gradient-to-r from-nova-cyan to-blue-400 text-slate-950 font-bold hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition-all duration-200 shadow-glow-cyan-sm hover:shadow-[0_0_16px_rgba(0,229,255,0.4)] active:scale-95"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
