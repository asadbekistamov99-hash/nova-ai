import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { useLanguage } from '../../stores/useLanguageStore';

/** Translations of this module: tr('run.next'). */
export const useTr = () => {
  const { t } = useLanguage();
  return (key: string, params?: Record<string, string | number>) =>
    t(`test.${key}`, params && Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])));
};

export const field =
  'bg-[#050c20] text-sm text-white border border-nova-border rounded-lg px-3 py-2 focus:outline-none focus:border-nova-cyan select-text';

type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { tone?: 'primary' | 'plain' | 'danger' | 'good' };
export const Btn: React.FC<BtnProps> = ({ tone = 'plain', className = '', ...rest }) => (
  <button
    type="button"
    {...rest}
    className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
      {
        primary: 'bg-gradient-to-r from-nova-blue to-nova-cyan text-white border-transparent shadow-glow-pill hover:opacity-95',
        plain: 'glass-panel text-slate-200 hover:border-nova-cyan/60',
        danger: 'bg-red-950/60 text-red-200 border-red-500/40 hover:border-red-400',
        good: 'bg-emerald-950/70 text-emerald-200 border-emerald-500/40 hover:border-emerald-400',
      }[tone]
    } ${className}`}
  />
);

export const Panel: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className = '', ...rest }) => (
  <div {...rest} className={`rounded-xl glass-panel p-4 bg-[#081533]/80 ${className}`} />
);

/** Asks for a second click instead of opening a dialog. */
export const ConfirmBtn: React.FC<{ onConfirm: () => void; question: string; tone?: BtnProps['tone']; children: React.ReactNode }> = ({
  onConfirm, question, tone = 'danger', children,
}) => {
  const [armed, setArmed] = useState(false);
  return (
    <Btn tone={armed ? 'danger' : tone} onBlur={() => setArmed(false)} onClick={() => (armed ? onConfirm() : setArmed(true))}>
      {armed ? question : children}
    </Btn>
  );
};

export const CopyBtn: React.FC<{ text: () => string; label: string; tone?: BtnProps['tone']; disabled?: boolean }> = ({
  text, label, tone, disabled,
}) => {
  const tr = useTr();
  const [copied, setCopied] = useState(false);
  return (
    <Btn
      tone={tone}
      disabled={disabled}
      onClick={async () => {
        await navigator.clipboard.writeText(text());
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      }}
    >
      {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
      {copied ? tr('copied') : label}
    </Btn>
  );
};

export const Images: React.FC<{ list?: string[]; small?: boolean }> = ({ list, small }) =>
  list?.length ? (
    <div className="flex flex-wrap gap-2 my-2">
      {list.map((src, i) => (
        <img key={i} src={src} alt="" className={`rounded bg-white object-contain ${small ? 'max-h-24' : 'max-h-64'} max-w-full`} />
      ))}
    </div>
  ) : null;

export const formatTime = (ms: number): string => {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  return `${h ? `${h}:` : ''}${mm}:${String(s % 60).padStart(2, '0')}`;
};
