import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Loader2, Mic, Square, Volume2, X } from 'lucide-react';
import type { NovaAct, NovaBar } from '../services/novaBar';
import { useLanguage } from '../stores/useLanguageStore';
import { api } from './api';
import { Bars } from './Notch';

const act = (a: NovaAct) => api.nova(a);
const LINGER_MS = 9000;

/** Nova's last state; its answer stays for a moment after the end. */
export const useNova = (): { nova: NovaBar | null; close: () => void; hold: (on: boolean) => void } => {
  const [nova, setNova] = useState<NovaBar | null>(null);
  const [held, hold] = useState(false);
  useEffect(() => api.onNova((n) => setNova((old) => (n.active || (old && (n.text || n.step)) ? n : null))), []);
  useEffect(() => {
    if (!nova || nova.active || held) return;
    const id = setTimeout(() => setNova(null), LINGER_MS);
    return () => clearTimeout(id);
  }, [nova, held]);
  return { nova, close: () => setNova(null), hold };
};

export const novaSize = (n: NovaBar) => (n.ask ? { width: 520, height: n.ask.image ? 420 : n.ask.detail.length > 120 || n.ask.level === 'screen' ? 260 : 190 } : n.text || n.step ? { width: 480, height: 138 } : { width: 340, height: n.you ? 76 : 52 });

export const NovaCard: React.FC<{ nova: NovaBar; onClose: () => void; onHold: (on: boolean) => void }> = ({ nova, onClose, onHold }) => {
  const { t } = useLanguage();
  const { ask } = nova;
  const text = useRef<HTMLDivElement>(null);
  useEffect(() => void text.current?.scrollTo(0, 0), [nova.text]);
  return (
    <div role="status" aria-label="Nova AI" data-testid="nova-card" data-state={nova.active ? nova.at : 'done'} onMouseEnter={() => onHold(true)} onMouseLeave={() => onHold(false)} className="h-full flex flex-col gap-1.5 px-4 py-2.5 text-xs">
      <div className="flex items-center gap-2 shrink-0">
        <span className="n-accent w-5 flex justify-center">
          {!nova.active ? <img src="./icon.png" alt="" className="w-4 h-4" /> : nova.at === 'listening' ? <Mic className="w-4 h-4 animate-pulse" /> : nova.at === 'speaking' || ask ? <Volume2 className="w-4 h-4" /> : <Loader2 className="w-4 h-4 animate-spin" />}
        </span>
        <span className="font-semibold flex-1 truncate">{ask && nova.at !== 'listening' ? t('notch.nova.asks') : nova.active && nova.at !== 'off' ? t(`notch.nova.${nova.at}`) : 'Nova AI'}</span>
        {nova.active && nova.at === 'listening' && <Bars playing />}
        {nova.active ? <button type="button" onClick={() => act({ stop: true })} title={t('jarvis.stop')} aria-label={t('jarvis.stop')} className="n-btn !p-1.5"><Square className="w-3 h-3 fill-current" /></button> : (
          <>
            <button type="button" onClick={() => { api.runInMain('@open:jarvis'); onClose(); }} title={t('notch.nova.open')} aria-label={t('notch.nova.open')} className="n-btn !p-1.5"><ArrowUpRight className="w-3 h-3" /></button>
            <button type="button" onClick={onClose} title={t('notch.nova.close')} aria-label={t('notch.nova.close')} className="n-btn !p-1.5"><X className="w-3 h-3" /></button>
          </>
        )}
      </div>
      {nova.you && <p className="n-dim truncate shrink-0" data-testid="nova-you">{nova.you}</p>}
      {ask ? (
        <div role="alertdialog" aria-label={t(`jarvis.tools.${ask.tool}`)} className="flex-1 min-h-0 flex flex-col gap-1.5">
          <p className={`font-semibold ${ask.level === 'change' ? '' : 'text-amber-300'}`}>{t(ask.tool === 'publish' ? 'jarvis.askPublish' : { change: 'jarvis.askChange', risky: 'jarvis.askRisky', screen: 'jarvis.askScreen', send: 'jarvis.askSend' }[ask.level])}</p>
          <div className="flex-1 min-h-0 overflow-auto n-card p-2 select-text">
            <p className="n-accent">{t(`jarvis.tools.${ask.tool}`)}</p>
            {ask.detail && <pre className="whitespace-pre-wrap break-words font-mono text-[11px]">{ask.detail}</pre>}
            {ask.image && <img src={ask.image} alt={t('jarvis.sendPicture')} className="mt-1 rounded-lg" />}
          </div>
          <div className="flex gap-2 shrink-0">
            <button type="button" onClick={() => act({ answer: true, id: ask.id })} className="n-btn n-main !px-4">{t('jarvis.allow')}</button>
            <button type="button" onClick={() => act({ answer: false, id: ask.id })} className="n-btn !px-4">{t('jarvis.deny')}</button>
          </div>
        </div>
      ) : nova.step ? <p className="truncate"><span className="n-accent">{t(`jarvis.tools.${nova.step.tool}`)}</span> {nova.step.detail}</p>
        : nova.text && <div ref={text} data-testid="nova-text" className={`flex-1 min-h-0 overflow-y-auto whitespace-pre-wrap break-words select-text text-[13px] leading-snug ${nova.failed ? 'text-amber-300' : ''}`}>{nova.text}</div>}
    </div>
  );
};
