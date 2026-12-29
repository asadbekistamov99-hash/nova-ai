import React, { useState } from 'react';
import { AlertCircle, Check, Copy, Loader2, Sparkles } from 'lucide-react';
import { t } from '../../stores/useLanguageStore';
import { useNavigation } from '../../stores/useNavigationStore';

export const RunButton: React.FC<{ busy: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode }> = ({
  busy, disabled, onClick, children,
}) => (
  <button
    type="button" data-testid="ai-run" disabled={busy || disabled} onClick={onClick}
    className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-nova-cyan text-slate-950 text-xs font-bold shadow-glow-cyan-sm hover:opacity-95 disabled:opacity-40 disabled:cursor-not-allowed"
  >
    {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
    {children}
  </button>
);

export const AiErrorNote: React.FC<{ error: string | null; truncated?: boolean }> = ({ error, truncated }) => {
  const { navigateTo } = useNavigation();
  if (!error && truncated) return <p role="status" className="my-2 text-xs text-amber-300">{t('aiTools.truncated')}</p>;
  return error ? (
    <div role="alert" className="flex items-center gap-3 p-2.5 my-2 rounded-xl bg-amber-950/50 border border-amber-500/40 text-xs text-amber-100">
      <AlertCircle className="w-4 h-4 shrink-0" />
      <span className="flex-1 whitespace-pre-wrap select-text">{error}</span>
      <button type="button" onClick={() => navigateTo('settings')} className="px-2.5 py-1 rounded-lg border border-amber-400/50 hover:bg-amber-900/50">
        {t('modules.settings')}
      </button>
    </div>
  ) : null;
};

export const CopyIcon: React.FC<{ text: string }> = ({ text }) => {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button" title={t('test.copy')} disabled={!text}
      onClick={() => {
        navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      }}
      className="text-slate-400 hover:text-white transition-colors disabled:opacity-30"
    >
      {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
    </button>
  );
};

export const chip = (on: boolean) =>
  `px-2.5 py-1 text-xs rounded-lg border transition-all disabled:opacity-40 ${
    on ? 'bg-nova-cyan text-slate-950 font-bold border-nova-cyan' : 'glass-panel text-slate-300 border-nova-border hover:border-nova-cyan/50'
  }`;
export const inputStyle =
  'bg-[#050b1a] text-xs text-white border border-nova-border rounded-lg px-3 py-1.5 focus:outline-none focus:border-nova-cyan placeholder-slate-500';
