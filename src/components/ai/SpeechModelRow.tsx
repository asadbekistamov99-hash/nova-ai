import React from 'react';
import { Download, Ear, Loader2, Trash2 } from 'lucide-react';
import { desktop } from '../../services/desktop';
import { fetchSpeechModel, removeSpeechModel, SPEECH_MODEL, SpeechModel } from '../../services/localSpeech';
import { useKept } from '../../services/useAiTask';
import { useLanguage } from '../../stores/useLanguageStore';

/** Speech understood on this computer: the offer, the download and what it is at. Uzbek only. */
export const SpeechModelRow: React.FC = () => {
  const { t, language } = useLanguage();
  const [model] = useKept<SpeechModel>(SPEECH_MODEL, 'none');
  if (!desktop() || language !== 'uz') return null;
  const loading = typeof model === 'number';
  return (
    <div data-testid="speech-model" data-state={loading ? 'loading' : model} className="mt-2 flex items-center gap-2 rounded-lg border border-nova-border/50 bg-[#050b1a] px-3 py-2 text-xs">
      {loading ? <Loader2 className="w-4 h-4 shrink-0 animate-spin text-nova-cyan" /> : <Ear className={`w-4 h-4 shrink-0 ${model === 'ready' ? 'text-emerald-300' : 'text-nova-cyan'}`} />}
      <p role="status" className={`flex-1 ${model === 'failed' ? 'text-amber-300' : 'text-slate-300'}`}>
        {loading ? t('jarvis.speech.loading', { part: String(Math.round(model * 100)) }) : t(`jarvis.speech.${model}`)}
      </p>
      {(model === 'none' || model === 'failed') && (
        <button type="button" onClick={fetchSpeechModel} className="flex shrink-0 items-center gap-1.5 rounded-lg bg-nova-cyan px-3 py-1.5 text-xs font-bold text-slate-950">
          <Download className="w-3.5 h-3.5" />{t('jarvis.speech.get')}
        </button>
      )}
      {model === 'ready' && (
        <button type="button" aria-label={t('jarvis.speech.remove')} title={t('jarvis.speech.remove')} onClick={removeSpeechModel} className="text-slate-400 hover:text-rose-400"><Trash2 className="w-3.5 h-3.5" /></button>
      )}
    </div>
  );
};
