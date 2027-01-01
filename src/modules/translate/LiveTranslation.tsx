import React from 'react';
import { Captions as Icon, Square } from 'lucide-react';
import { AiErrorNote, chip, CopyIcon, inputStyle } from '../../components/ai/AiParts';
import { CAPTIONS, CAPTIONS_ERROR, CAPTIONS_LOG, CAPTIONS_TO, startCaptions, stopCaptions } from '../../services/captions';
import { desktop } from '../../services/desktop';
import { useKept } from '../../services/useAiTask';
import { Language, useLanguage } from '../../stores/useLanguageStore';

/** Switch for the subtitles over a video or a call. */
export const LiveTranslation: React.FC = () => {
  const { t } = useLanguage();
  const [on] = useKept(CAPTIONS, false);
  const [error] = useKept<string | null>(CAPTIONS_ERROR, null);
  const [log] = useKept<string[]>(CAPTIONS_LOG, []);
  const [to, setTo] = useKept<Language>(CAPTIONS_TO, 'uz');
  return (
    <div className="mt-3 rounded-xl border border-nova-border/60 bg-[#08132e]/60 p-2 text-xs">
      <div className="flex items-center gap-2">
        <Icon className={`w-4 h-4 shrink-0 ${on ? 'text-emerald-300' : 'text-nova-cyan'}`} />
        <span className="font-semibold text-white shrink-0">{t('captions.title')}</span>
        <span className="flex-1 min-w-0 truncate text-slate-400" title={t('captions.hint')}>{on && log.length ? log[log.length - 1] : t('captions.hint')}</span>
        {log.length > 0 && <CopyIcon text={log.join('\n')} />}
        <select value={to} disabled={on} aria-label={t('captions.to')} onChange={(e) => setTo(e.target.value as Language)} className={inputStyle}>
          <option value="uz">O'zbek</option><option value="en">English</option><option value="ru">Русский</option>
        </select>
        <button type="button" disabled={!desktop()} onClick={() => (on ? stopCaptions() : startCaptions())} className={`${chip(!on)} flex items-center gap-1 shrink-0`}>{on && <Square className="w-3 h-3" />}{t(on ? 'captions.stop' : 'captions.start')}</button>
      </div>
      <AiErrorNote error={error} />
    </div>
  );
};
