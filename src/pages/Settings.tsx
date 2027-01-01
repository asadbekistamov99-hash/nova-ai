import React, { useState, useEffect, useRef } from 'react';
import { Settings as SettingsIcon, Shield, Cpu, Mic, Globe, Keyboard, Info, Check, PanelTop } from 'lucide-react';
import { useLanguage } from '../stores/useLanguageStore';
import { FreeUsage } from '../components/FreeUsage';
import { useKept } from '../services/useAiTask';
import { NOTCH_THEMES, useSettings } from '../stores/useSettingsStore';

export const Settings: React.FC = () => {
  const { t } = useLanguage();
  const { settings, updateSettings } = useSettings();
  const [activeTab, setActiveTab] = useKept<'general' | 'notch' | 'models' | 'shortcuts' | 'privacy' | 'about'>('settings.tab', 'general');
  const [savedNotice, setSavedNotice] = useState(false);
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  const handleSave = () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    setSavedNotice(true);
    timeoutRef.current = setTimeout(() => setSavedNotice(false), 2000);
  };

  return (
    <div className="flex-1 flex flex-col h-[calc(100vh-8.5rem)] px-8 py-2 overflow-y-auto">
      {/* Title */}
      <div className="flex items-center justify-between pb-3 border-b border-nova-border/50">
        <div className="flex items-center gap-2">
          <SettingsIcon className="w-5 h-5 text-nova-cyan" />
          <h2 className="text-base font-bold text-white tracking-wide">{t('settings.title')}</h2>
        </div>

        {savedNotice && (
          <span className="flex items-center gap-1.5 text-xs text-emerald-300 bg-emerald-950/80 px-3 py-1.5 rounded-full border border-emerald-500/50 animate-pulse shadow-glow-cyan-sm" style={{ textShadow: '0 0 8px rgba(52, 211, 153, 0.3)' }}>
            <Check className="w-4 h-4 flex-shrink-0" /> {t('settings.saved')}
          </span>
        )}
      </div>

      {/* Tabs Header */}
      <div className="my-3 flex items-center gap-2 border-b border-nova-border/30 pb-2">
        {[
          { id: 'general', label: t('settings.tabs.general'), icon: SettingsIcon },
          { id: 'notch', label: t('settings.tabs.notch'), icon: PanelTop },
          { id: 'models', label: t('settings.tabs.models'), icon: Cpu },
          { id: 'shortcuts', label: t('settings.tabs.shortcuts'), icon: Keyboard },
          { id: 'privacy', label: t('settings.tabs.privacy'), icon: Shield },
          { id: 'about', label: t('settings.tabs.about'), icon: Info },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as any)}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-xl transition-all ${
              activeTab === tab.id
                ? 'bg-nova-cyan text-slate-950 font-bold shadow-glow-cyan-sm'
                : 'text-slate-400 hover:text-white hover:bg-slate-800/40'
            }`}
          >
            <tab.icon className="w-3.5 h-3.5" />
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* Tab Panels */}
      <div className="flex-1 rounded-2xl glass-panel p-5 bg-[#081533]/85 overflow-y-auto max-w-2xl">
        {activeTab === 'general' && (
          <div className="space-y-4">
            <div>
              <label className="text-xs font-semibold text-slate-200 block mb-1">
                {t('settings.autoStart')}
              </label>
              <div className="flex items-center gap-3">
                <input
                  type="checkbox"
                  checked={settings.autoStart}
                  onChange={(e) => updateSettings({ autoStart: e.target.checked })}
                  className="accent-nova-cyan"
                />
                <span className="text-xs text-slate-400">{t('settings.autoStartHint')}</span>
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-200 block mb-1">
                {t('settings.tray')}
              </label>
              <span className="text-xs text-slate-400 block mb-2">
                {t('settings.trayHint')}
              </span>
            </div>
          </div>
        )}

        {activeTab === 'notch' && (
          <div className="space-y-4">
            {([['notchEnabled', 'enabled'], ['notchAutoHide', 'autoHide'], ['notchCompact', 'compact'], ['notchHideFullscreen', 'hideFullscreen']] as const).map(([key, name]) => (
              <label key={key} className="flex items-start gap-3">
                <input type="checkbox" data-testid={key} checked={settings[key]} disabled={key !== 'notchEnabled' && !settings.notchEnabled} onChange={(e) => updateSettings({ [key]: e.target.checked })} className="accent-nova-cyan mt-0.5" />
                <span>
                  <span className="block text-xs font-semibold text-slate-200">{t(`notch.set.${name}`)}</span>
                  <span className="block text-xs text-slate-400">{t(`notch.set.${name}Hint`)}</span>
                </span>
              </label>
            ))}
            <div>
              <span className="text-xs font-semibold text-slate-200 block mb-1.5">{t('notch.set.theme')}</span>
              <div className="flex flex-wrap gap-2">
                {NOTCH_THEMES.map((id) => (
                  <button key={id} type="button" aria-pressed={settings.notchTheme === id} onClick={() => updateSettings({ notchTheme: id })} className={`px-3 py-1.5 text-xs rounded-lg border ${settings.notchTheme === id ? 'bg-nova-cyan text-slate-950 font-bold border-nova-cyan' : 'text-slate-300 border-nova-border'}`}>{t(`notch.themes.${id}`)}</button>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'models' && (
          <div className="space-y-4">
            <div>
              <label className="text-xs font-semibold text-slate-200 block mb-1">
                {t('settings.providerLabel')}
              </label>
              <select
                value={settings.activeProvider}
                onChange={(e) => updateSettings({ activeProvider: e.target.value as any })}
                className="w-full bg-[#050b1a] text-xs text-nova-cyan border border-nova-border rounded-xl px-3 py-2 focus:outline-none"
              >
                <option value="gemini">Google Gemini</option>
                <option value="openai">OpenAI</option>
                <option value="claude">Anthropic Claude</option>
                <option value="experiential">Experiential Labs</option>
                <option value="ollama">Ollama</option>
              </select>
            </div>

            {([
              ['gemini_api_key', 'Google Gemini', 'aistudio.google.com/apikey'],
              ['openai_api_key', 'OpenAI', 'platform.openai.com/api-keys'],
              ['claude_api_key', 'Anthropic Claude', 'console.anthropic.com'],
              ['experiential_api_key', 'Experiential Labs', 'platform.experientiallabs.ai'],
            ] as const).map(([key, name, url]) => (
              <div key={key}>
                <label htmlFor={key} className="text-xs font-semibold text-slate-200 block mb-1">{t('settings.keyOf', { name })}</label>
                <input
                  id={key}
                  type="password"
                  value={settings[key]}
                  onChange={(e) => updateSettings({ [key]: e.target.value.replace(/[^\x21-\x7e]/g, '') })} // spaces come along when copying
                  className="w-full bg-[#050b1a] text-xs text-white border border-nova-border rounded-xl px-3 py-2 focus:outline-none"
                />
                <p className="text-[10px] text-slate-400 mt-1 select-text">{t('settings.getKey', { url })}{key === 'gemini_api_key' && ` · ${t('settings.geminiKey')}`}</p>
                {key === 'experiential_api_key' && (
                  <div className="mt-2 space-y-2">
                    <label className="flex items-start gap-2 text-xs text-slate-200">
                      <input
                        type="checkbox"
                        checked={settings.experientialFreeOnly}
                        onChange={(e) => updateSettings({ experientialFreeOnly: e.target.checked })}
                        className="mt-0.5 accent-nova-cyan"
                      />
                      <span>{t('settings.freeOnly')}<span className="block text-[10px] text-slate-400">{t('settings.freeOnlyHint')}</span></span>
                    </label>
                    <FreeUsage />
                  </div>
                )}
              </div>
            ))}

            <div>
              <label className="text-xs font-semibold text-slate-200 block mb-1">
                {t('settings.ollamaUrl')}
              </label>
              <input
                type="text"
                value={settings.localOllamaUrl}
                onChange={(e) => updateSettings({ localOllamaUrl: e.target.value })}
                className="w-full bg-[#050b1a] text-xs text-white border border-nova-border rounded-xl px-3 py-2 focus:outline-none"
              />
            </div>

            <div className="p-3 rounded-xl bg-slate-900/60 border border-nova-border text-xs text-slate-300">
              <span className="font-semibold text-nova-cyan block mb-1">{t('settings.keysTitle')}</span>
              {t('settings.keysHint')}
            </div>
          </div>
        )}

        {activeTab === 'shortcuts' && (
          <div className="space-y-3">
            {[
              { label: t('settings.keyOpen'), key: 'Ctrl + Space' },
              { label: t('modules.screenshot_ai'), key: 'Ctrl + Shift + S' },
              { label: t('modules.clipboard'), key: 'Ctrl + Alt + V' },
              { label: t('modules.voice_typing'), key: 'Ctrl + Alt + M' },
              { label: t('notch.set.open'), key: 'Ctrl + Alt + N' },
              { label: t('notch.set.mic'), key: 'Ctrl + Alt + X' },
            ].map((sc) => (
              <div key={sc.label} className="flex items-center justify-between p-2.5 rounded-xl bg-[#050c20] border border-nova-border/50">
                <span className="text-xs text-slate-200">{sc.label}</span>
                <span className="text-xs font-mono font-bold text-nova-cyan bg-[#0a183d] px-2.5 py-1 rounded border border-nova-cyan/30">
                  {sc.key}
                </span>
              </div>
            ))}
          </div>
        )}

        {activeTab === 'privacy' && (
          <div className="space-y-4">
            <div className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-900/80 border border-nova-border">
              <input
                type="checkbox"
                checked={settings.privacyMode}
                onChange={(e) => updateSettings({ privacyMode: e.target.checked })}
                className="accent-nova-cyan mt-0.5"
              />
              <div>
                <h4 className="text-xs font-bold text-white mb-1">
                  {t('settings.privacyToggle')}
                </h4>
                <p className="text-xs text-slate-400 leading-relaxed">
                  {t('settings.privacyHint')}
                </p>
              </div>
            </div>

            <div className="text-xs text-slate-300 space-y-1.5 p-3 rounded-xl bg-[#050c20]">
              <span className="font-bold text-emerald-400 block mb-1">{t('settings.protections')}</span>
              <p>• {t('settings.protect1')}</p>
              <p>• {t('settings.protect2')}</p>
              <p>• {t('settings.protect3')}</p>
            </div>
          </div>
        )}

        {activeTab === 'about' && (
          <div className="space-y-3 text-xs text-slate-300">
            <div className="flex items-center gap-3 mb-2">
              <div className="w-10 h-10 rounded-full border-2 border-nova-cyan flex items-center justify-center shadow-glow-cyan-sm">
                <div className="w-4 h-4 rounded-full bg-nova-cyan"></div>
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">NOVA AI</h3>
                <span className="text-[11px] text-slate-400 font-mono">{t('settings.version')} {__APP_VERSION__}</span>
              </div>
            </div>
            <p>{t('settings.aboutText')}</p>
            <p className="text-slate-400">© 2026 NOVA AI</p>
          </div>
        )}

        <div className="mt-5 pt-3 border-t border-nova-border/50 flex justify-end">
          <button
            onClick={handleSave}
            className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-nova-blue to-nova-cyan text-white text-xs font-bold shadow-glow-pill hover:opacity-95 hover:shadow-[0_0_20px_rgba(0,136,255,0.4)] active:scale-95 transition-all duration-200"
          >
            {t('settings.save')}
          </button>
        </div>
      </div>
    </div>
  );
};
