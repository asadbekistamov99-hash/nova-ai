import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Ban, BrainCircuit, Check, Loader2, Mic, MicOff, ScanSearch, Send, Square, Volume2, X } from 'lucide-react';
import { useLanguage } from '../../stores/useLanguageStore';
import { useSettings } from '../../stores/useSettingsStore';
import { useKept } from '../../services/useAiTask';
import { desktop, JarvisProfile } from '../../services/desktop';
import { explainError } from '../../services/aiAccess';
import { answerJarvis, askJarvis, clearJarvis, JARVIS_ASK, JARVIS_BUSY, JARVIS_LOG, JARVIS_NOTE, JarvisAsk, JarvisItem } from '../../services/jarvis';
import { EARS, EarState } from '../../services/ears';
import { stopNova, TALK, TalkState } from '../../services/talk';
import { Extras } from './Extras';
import { SpeechModelRow } from '../../components/ai/SpeechModelRow';
import { AiErrorNote, chip, inputStyle } from '../../components/ai/AiParts';
import { FreeUsage } from '../../components/FreeUsage';

const Step: React.FC<{ item: JarvisItem }> = ({ item }) => {
  const { t } = useLanguage();
  const [first, ...rest] = item.text.split('\n');
  const more = [rest.join('\n'), item.output].filter(Boolean).join('\n\n');
  const icon = {
    run: <Loader2 className="w-3.5 h-3.5 animate-spin text-nova-cyan" />, done: <Check className="w-3.5 h-3.5 text-emerald-400" />,
    failed: <X className="w-3.5 h-3.5 text-rose-400" />, denied: <Ban className="w-3.5 h-3.5 text-amber-300" />,
  }[item.state ?? 'run'];
  return (
    <details data-testid="jarvis-step" data-state={item.state} className="rounded-lg border border-nova-border/50 bg-[#050b1a] px-3 py-1.5 text-xs">
      <summary className="flex items-center gap-2 cursor-pointer list-none min-w-0">
        {icon}
        <span className="font-semibold text-slate-200 shrink-0">{t(`jarvis.tools.${item.tool}`)}</span>
        <span className="font-mono text-[11px] text-slate-400 truncate">{item.state === 'denied' ? t('jarvis.denied') : first}</span>
      </summary>
      {(more || first) && <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] text-slate-300 select-text">{`${first}\n${more}`.trim()}</pre>}
    </details>
  );
};

export const JarvisView: React.FC = () => {
  const { t } = useLanguage();
  const { settings, updateSettings } = useSettings();
  const [log] = useKept<JarvisItem[]>(JARVIS_LOG, []);
  const [busy] = useKept(JARVIS_BUSY, false);
  const [note] = useKept(JARVIS_NOTE, '');
  const [ears] = useKept<EarState>(EARS, 'off');
  const [talk] = useKept<TalkState>(TALK, 'off');
  const [ask] = useKept<JarvisAsk | null>(JARVIS_ASK, null);
  const [input, setInput] = useKept('jarvis.input', '');
  const [learning, setLearning] = useKept('jarvis.learning', false);
  const [profile, setProfile] = useKept<JarvisProfile | null>('jarvis.profile', null);
  const [learnError, setLearnError] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => void desktop()?.jarvis?.info().then((i) => i?.profile && setProfile(i.profile)), []);
  const down = () => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  };
  useEffect(down, [log, note, ask]);

  const learn = async () => {
    setLearning(true);
    setLearnError(null);
    try {
      const found = await desktop()?.jarvis.learn();
      if (found) setProfile(found);
    } catch (e) {
      setLearnError(explainError(e));
    } finally {
      setLearning(false);
    }
  };
  const send = (text = input) => {
    if (!text.trim() || busy) return;
    setInput('');
    askJarvis(text);
  };

  return (
    <div className="flex-1 flex flex-col h-[calc(100vh-8.5rem)] px-6 py-2 min-w-0">
      <div className="flex items-center justify-between gap-3 pb-3 border-b border-nova-border/50">
        <div className="flex items-center gap-2">
          <BrainCircuit className="w-5 h-5 text-nova-cyan" />
          <h2 className="text-base font-bold text-white tracking-wide">{t('jarvis.title')}</h2>
        </div>
        <div className="flex items-center gap-2" title={t('jarvis.modeHint')}>
          {log.length > 0 && <button type="button" onClick={clearJarvis} className="mr-1 text-xs text-slate-300 hover:text-nova-cyan">{t('jarvis.fresh')}</button>}
          <button type="button" aria-pressed={!settings.jarvisFree} className={chip(!settings.jarvisFree)} onClick={() => updateSettings({ jarvisFree: false })}>{t('jarvis.modeAsk')}</button>
          <button type="button" aria-pressed={settings.jarvisFree} className={chip(settings.jarvisFree)} onClick={() => updateSettings({ jarvisFree: true })}>{t('jarvis.modeFree')}</button>
        </div>
      </div>

      <div className="mt-2 flex items-center gap-2 text-xs">
        <p data-testid="nova-ears" data-state={talk === 'off' ? ears : talk} role="status" className={`flex flex-1 items-center gap-2 ${talk !== 'off' ? 'font-semibold text-nova-cyan' : ears === 'on' ? 'text-emerald-300' : 'text-slate-400'}`}>
          {ears === 'on' ? <Mic className={`w-4 h-4 ${talk === 'listening' ? 'animate-pulse' : ''}`} /> : <MicOff className="w-4 h-4" />}
          {t(talk === 'off' ? `jarvis.ears.${ears}` : `jarvis.talk.${talk}`)}
        </p>
        <button type="button" aria-pressed={settings.wakeWord} className={chip(settings.wakeWord)} title={t('jarvis.wakeHint')} onClick={() => updateSettings({ wakeWord: !settings.wakeWord })}>Hey Nova</button>
        <button type="button" aria-pressed={settings.novaSpeaks} className={`${chip(settings.novaSpeaks)} flex items-center gap-1`} title={t('jarvis.speaksHint')} onClick={() => updateSettings({ novaSpeaks: !settings.novaSpeaks })}><Volume2 className="w-3.5 h-3.5" />{t('jarvis.speaks')}</button>
      </div>
      <div className="mt-2 flex items-center gap-3 text-[11px] text-slate-400">
        <span data-testid="jarvis-known" className="flex-1">
          {learning ? t('jarvis.learning') : profile ? t('jarvis.learned', { files: String(profile.files), programs: String(profile.programs), date: new Date(profile.at).toLocaleDateString('ru-RU') }) : t('jarvis.notLearned')}
        </span>
        <button type="button" disabled={learning || busy} onClick={learn} title={t('jarvis.learnHint')} className={`${chip(false)} flex items-center gap-1.5 shrink-0`}>
          {learning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ScanSearch className="w-3.5 h-3.5" />}
          {t(profile ? 'jarvis.relearn' : 'jarvis.learn')}
        </button>
      </div>
      <SpeechModelRow />
      <Extras />
      <AiErrorNote error={learnError} />
      <div className="mt-1 empty:hidden"><FreeUsage refresh={busy} /></div>

      <div ref={list} className="flex-1 overflow-y-auto py-3 space-y-2 pr-2 min-h-0">
        {!log.length && (
          <div className="space-y-3">
            <p className="text-sm text-slate-300">{t('jarvis.intro')}</p>
            <p className="text-[11px] text-slate-400">{t('jarvis.modeHint')} {t('jarvis.learnHint')}</p>
            <div className="flex flex-col items-start gap-2">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" onClick={() => setInput(t(`jarvis.example${n}`))} className={`${chip(false)} text-left`}>{t(`jarvis.example${n}`)}</button>
              ))}
            </div>
          </div>
        )}
        {log.map((item) =>
          item.kind === 'step' ? <Step key={item.id} item={item} />
          : item.kind === 'error' ? <AiErrorNote key={item.id} error={item.text} />
          : (
            <p key={item.id} data-testid={`jarvis-${item.kind}`} className={`w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-xl px-3 py-2 text-sm select-text ${item.kind === 'user' ? 'ml-auto bg-nova-blue text-white' : 'bg-[#091530]/80 border border-nova-border/50 text-slate-100'}`}>{item.text}</p>
          ))}
        {ask && (
          <div role="alertdialog" aria-label={t(`jarvis.tools.${ask.tool}`)} className={`rounded-xl border p-3 text-xs ${ask.level === 'change' ? 'border-nova-cyan/50 bg-[#091530]' : 'border-amber-500/60 bg-amber-950/50'}`}>
            <p className="flex items-center gap-2 font-semibold text-white">{ask.level !== 'change' && <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />}{t(ask.tool === 'publish' ? 'jarvis.askPublish' : { change: 'jarvis.askChange', risky: 'jarvis.askRisky', screen: 'jarvis.askScreen', send: 'jarvis.askSend' }[ask.level])}</p>
            <p className="mt-2 text-slate-300">{t(`jarvis.tools.${ask.tool}`)}</p>
            {ask.detail && <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-black/40 p-2 font-mono text-[11px] text-slate-100 select-text">{ask.detail}</pre>}
            {ask.image && <img onLoad={down} src={ask.image} alt={t('jarvis.sendPicture')} className="mt-2 max-h-72 rounded-lg border border-nova-border" />}
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={() => answerJarvis(true)} className="px-4 py-1.5 rounded-lg bg-nova-cyan text-slate-950 font-bold">{t('jarvis.allow')}</button>
              <button type="button" onClick={() => answerJarvis(false)} className="px-4 py-1.5 rounded-lg border border-slate-500 text-slate-100">{t('jarvis.deny')}</button>
            </div>
          </div>
        )}
        {busy && note && <p role="status" className="flex items-center gap-2 text-xs text-slate-400"><Loader2 className="w-3.5 h-3.5 animate-spin" />{note}</p>}
      </div>

      <div className="flex items-end gap-2 pb-3">
        <textarea
          rows={2} value={input} placeholder={t('jarvis.placeholder')} aria-label={t('jarvis.placeholder')}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            send();
          }}
          className={`${inputStyle} flex-1 resize-none text-sm`}
        />
        {busy || talk !== 'off'
          ? <button type="button" aria-label={t('jarvis.stop')} title={`${t('jarvis.stop')} (Ctrl+Alt+J)`} onClick={stopNova} className="p-3 rounded-xl bg-rose-600 text-white"><Square className="w-4 h-4" /></button>
          : <button type="button" aria-label={t('jarvis.send')} disabled={!input.trim()} onClick={() => send()} className="p-3 rounded-xl bg-nova-cyan text-slate-950 disabled:opacity-40"><Send className="w-4 h-4" /></button>}
      </div>
    </div>
  );
};
