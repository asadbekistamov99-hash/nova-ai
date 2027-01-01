import React from 'react';
import { AlarmClock } from 'lucide-react';
import { Rang, RANG } from '../services/memory';
import { answerRang } from '../services/reminders';
import { useKept } from '../services/useAiTask';
import { useLanguage } from '../stores/useLanguageStore';

/** Reminders that rang, over whatever module is open. */
export const RangCards: React.FC = () => {
  const { t } = useLanguage();
  const [rang] = useKept<Rang[]>(RANG, []);
  return (
    <div className="absolute right-4 top-14 z-50 w-80 space-y-2">
      {rang.slice(-4).map((r) => (
        <div key={r.id} role="alertdialog" aria-label={t('jarvis.extras.reminder')} className="rounded-xl border border-nova-cyan/60 bg-[#091530] p-3 text-sm shadow-xl">
          <p className="flex items-start gap-2 text-white">
            <AlarmClock className="w-4 h-4 mt-0.5 shrink-0 text-nova-cyan" />
            <span className="flex-1 break-words">{r.text}</span>
            <span className="text-xs text-slate-400">{new Date(r.at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}</span>
          </p>
          <div className="mt-2 flex gap-2 text-xs">
            <button type="button" onClick={() => answerRang(r)} className="px-3 py-1 rounded-lg bg-nova-cyan text-slate-950 font-bold">{t('jarvis.extras.ok')}</button>
            <button type="button" onClick={() => answerRang(r, true)} className="px-3 py-1 rounded-lg border border-slate-500 text-slate-100">{t('jarvis.extras.later')}</button>
          </div>
        </div>
      ))}
    </div>
  );
};
