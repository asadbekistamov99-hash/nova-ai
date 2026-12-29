import React from 'react';
import { Loader2, Mic, Square } from 'lucide-react';
import { AiErrorNote, chip, CopyIcon, inputStyle } from '../../components/ai/AiParts';
import { explainError } from '../../services/aiAccess';
import { desktop } from '../../services/desktop';
import { recordError, Recording, SpeechLang, speechToText, startRecording } from '../../services/recorder';
import { putKept, readKept, useKept } from '../../services/useAiTask';
import { t, useLanguage } from '../../stores/useLanguageStore';
import { setRobotState, triggerRobotPulse } from '../../stores/useRobotStore';

type Phase = 'idle' | 'starting' | 'recording' | 'writing';
/** Keeps one request under Gemini's 20 MB limit. */
const PART_MINUTES = 5;
let recording: Recording | null = null;
let queue: Promise<unknown> = Promise.resolve();
/** Recorded parts whose text has not arrived yet, oldest first. */
let waiting: Blob[] = [];

const report = (e: unknown) => {
  const key = recordError(e);
  putKept('voice.error', key ? t(key) : explainError(e));
  triggerRobotPulse('ERROR', 2000);
};

/** Turns the waiting parts into text; what fails stays for another try. */
const write = (lang: SpeechLang, polish: boolean) => {
  queue = queue.then(async () => {
    try {
      while (waiting.length) {
        const text = await speechToText(waiting[0], lang, polish ? 'polished' : 'plain');
        waiting = waiting.slice(1);
        const before = readKept<string>('voice.text', '');
        if (text) putKept('voice.text', before && !/\s$/.test(before) ? `${before} ${text}` : before + text);
        putKept('voice.error', text ? '' : t('aiTools.record.nothing'));
        if (!recording) triggerRobotPulse(text ? 'SUCCESS' : 'IDLE', 1200);
      }
    } catch (e) {
      report(e);
    }
    putKept('voice.failed', waiting.length > 0);
    if (!recording) putKept('voice.phase', 'idle');
  });
};

const start = async (lang: SpeechLang, polish: boolean) => {
  putKept('voice.error', '');
  putKept('voice.phase', 'starting');
  try {
    recording = await startRecording({
      splitMinutes: PART_MINUTES,
      onPart: (blob) => {
        waiting = [...waiting, blob];
        write(lang, polish);
      },
    });
    putKept('voice.phase', 'recording');
    setRobotState('LISTENING');
  } catch (e) {
    report(e);
    putKept('voice.phase', 'idle');
  }
};
const stop = async () => {
  const own = recording;
  recording = null;
  putKept('voice.phase', 'writing');
  setRobotState('THINKING');
  await own?.stop();
};
const retry = (lang: SpeechLang, polish: boolean) => {
  putKept('voice.error', '');
  putKept('voice.phase', 'writing');
  write(lang, polish);
};

export const VoiceTypingView: React.FC = () => {
  const { t: tr, language } = useLanguage();
  const [lang, setLang] = useKept<SpeechLang>('voice.lang', language);
  const [polish, setPolish] = useKept('voice.polish', true);
  const [phase] = useKept<Phase>('voice.phase', 'idle');
  const [error] = useKept('voice.error', '');
  const [text, setText] = useKept('voice.text', '');
  const [failed] = useKept('voice.failed', false);
  const isOn = phase === 'recording';

  return (
    <div className="flex-1 min-w-0 flex flex-col gap-3 h-[calc(100vh-8.5rem)] px-6 py-2">
      <div className="flex items-center gap-2 pb-3 border-b border-nova-border/50">
        <Mic className="w-5 h-5 text-nova-cyan" />
        <h2 className="flex-1 text-base font-bold text-white tracking-wide">{tr('modules.voice_typing')}</h2>
        <label className="flex items-center gap-1.5 text-xs text-slate-200">
          <input type="checkbox" className="accent-nova-cyan" checked={polish} onChange={(e) => setPolish(e.target.checked)} />{tr('aiTools.voice.polish')}
        </label>
        <select value={lang} aria-label={tr('aiTools.voice.lang')} disabled={phase !== 'idle'} onChange={(e) => setLang(e.target.value as SpeechLang)} className={inputStyle}>
          <option value="uz">O'zbek</option><option value="en">English</option><option value="ru">Русский</option><option value="auto">{tr('aiTools.auto')}</option>
        </select>
      </div>
      <div className="flex items-center gap-4">
        <button
          type="button" data-testid="record" disabled={phase === 'starting' || phase === 'writing'}
          aria-label={tr(isOn ? 'aiTools.voice.stop' : 'aiTools.voice.start')}
          onClick={() => (isOn ? stop() : start(lang, polish))}
          className={`w-14 h-14 rounded-full flex items-center justify-center text-white transition-all disabled:opacity-60 ${isOn ? 'bg-red-600 animate-pulse' : 'bg-gradient-to-r from-nova-blue to-nova-cyan shadow-glow-pill'}`}
        >
          {phase === 'writing' ? <Loader2 className="w-6 h-6 animate-spin" /> : isOn ? <Square className="w-5 h-5 fill-current" /> : <Mic className="w-6 h-6" />}
        </button>
        <div className="text-xs text-slate-300">
          <p className="text-sm text-white" data-testid="phase">{tr(`aiTools.voice.${phase}`)}</p>
          <p className="text-slate-400">{tr('aiTools.voice.privacy')}</p>
        </div>
      </div>
      <AiErrorNote error={error || null} />
      {failed && phase === 'idle' && (
        <div className="flex items-center gap-2 text-xs text-slate-300">
          <span>{tr('aiTools.voice.kept')}</span>
          <button type="button" data-testid="voice-retry" onClick={() => retry(lang, polish)} className={chip(true)}>{tr('aiTools.meet.retry')}</button>
        </div>
      )}
      <div className="flex-1 min-h-0 rounded-xl glass-panel p-3 bg-[#081533]/80 flex flex-col">
        <div className="flex items-center gap-2 mb-2">
          <span className="flex-1 text-xs font-semibold text-nova-cyan">{tr('aiTools.result')}</span>
          {desktop()?.platform === 'win32' && (
            <button type="button" disabled={!text} title={tr('aiTools.voice.insertHint')} onClick={async () => { if (!(await desktop()!.typeIntoLastWindow(text))) putKept('voice.error', tr('aiTools.voice.insertFailed')); }} className={chip(false)}>{tr('aiTools.voice.insert')}</button>
          )}
          <button type="button" disabled={!text} onClick={() => setText('')} className={chip(false)}>{tr('aiTools.voice.clear')}</button>
          <CopyIcon text={text} />
        </div>
        <textarea value={text} data-testid="voice-text" onChange={(e) => setText(e.target.value)} className="flex-1 bg-transparent text-sm text-slate-100 resize-none focus:outline-none leading-relaxed" />
      </div>
    </div>
  );
};
