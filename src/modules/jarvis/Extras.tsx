import React, { useState } from 'react';
import { AlarmClock, AudioLines, BookHeart, Loader2, Pencil, Play, Plus, Rocket, Trash2, X } from 'lucide-react';
import { chip, inputStyle } from '../../components/ai/AiParts';
import { EARS, EarState, hasOwnVoice, setOwnVoice, stopHearing } from '../../services/ears';
import { askJarvis } from '../../services/jarvis';
import {
  addFact, addReminder, EVERY, Every, Fact, FACTS, localTime, Reminder, REMINDERS, removeFact, removeReminder, removeRoutine, Routine, ROUTINES, RoutineStep, saveRoutine, STEP_KINDS, writeTime,
} from '../../services/memory';
import { learnVoice, practise, TIMES } from '../../services/ownVoice';
import { useKept } from '../../services/useAiTask';
import { useLanguage } from '../../stores/useLanguageStore';

const row = 'flex items-center gap-2 rounded-lg border border-nova-border/50 bg-[#050b1a] px-3 py-1.5';
const Remove: React.FC<{ label: string; onClick: () => void }> = ({ label, onClick }) => (
  <button type="button" aria-label={label} title={label} onClick={onClick} className="text-slate-400 hover:text-rose-400"><Trash2 className="w-3.5 h-3.5" /></button>
);
const add = 'px-3 py-1.5 rounded-lg bg-nova-cyan text-slate-950 text-xs font-bold disabled:opacity-40 shrink-0';

const Reminders: React.FC = () => {
  const { t } = useLanguage();
  const [list] = useKept<Reminder[]>(REMINDERS, []);
  const [text, setText] = useState('');
  const [at, setAt] = useState(() => writeTime(Date.now() + 3600_000));
  const [every, setEvery] = useState<Every>('once');
  const [past, setPast] = useState(false);
  const save = () => {
    const time = localTime(at);
    const made = time === null ? 'past' : addReminder(text, time, every);
    setPast(made === 'past');
    if (typeof made === 'object') setText('');
  };
  return (
    <>
      <div className="flex gap-2">
        <input value={text} placeholder={t('jarvis.extras.what')} aria-label={t('jarvis.extras.what')} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} className={`${inputStyle} flex-1 min-w-0`} />
        <input type="datetime-local" value={at} aria-label={t('jarvis.extras.when')} onChange={(e) => setAt(e.target.value)} className={`${inputStyle} [color-scheme:dark]`} />
        <select value={every} aria-label={t('jarvis.extras.repeat')} onChange={(e) => setEvery(e.target.value as Every)} className={inputStyle}>
          {EVERY.map((k) => <option key={k} value={k}>{t(`jarvis.extras.every.${k}`)}</option>)}
        </select>
        <button type="button" disabled={!text.trim()} onClick={save} className={add}>{t('jarvis.extras.add')}</button>
      </div>
      {past && <p role="alert" className="text-amber-300">{t('jarvis.extras.past')}</p>}
      {list.map((r) => (
        <div key={r.id} className={row}>
          <span className="flex-1 min-w-0 truncate text-slate-100">{r.text}</span>
          <span className="text-slate-400">{new Date(r.at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}{r.every !== 'once' && ` · ${t(`jarvis.extras.every.${r.every}`)}`}</span>
          <Remove label={t('jarvis.extras.remove')} onClick={() => removeReminder(r.id)} />
        </div>
      ))}
      <p className="text-slate-400">{t('jarvis.extras.reminderHint')}</p>
    </>
  );
};

const Facts: React.FC = () => {
  const { t } = useLanguage();
  const [list] = useKept<Fact[]>(FACTS, []);
  const [text, setText] = useState('');
  const save = () => addFact(text) && setText('');
  return (
    <>
      <div className="flex gap-2">
        <input value={text} placeholder={t('jarvis.extras.fact')} aria-label={t('jarvis.extras.fact')} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} className={`${inputStyle} flex-1 min-w-0`} />
        <button type="button" disabled={!text.trim()} onClick={save} className={add}>{t('jarvis.extras.add')}</button>
      </div>
      {list.map((f) => (
        <div key={f.id} className={row}><span className="flex-1 min-w-0 break-words text-slate-100 select-text">{f.text}</span><Remove label={t('jarvis.extras.remove')} onClick={() => removeFact(f.id)} /></div>
      ))}
      <p className="text-slate-400">{t('jarvis.extras.factHint')}</p>
    </>
  );
};

interface Draft { id?: number; name: string; steps: RoutineStep[] }
const Routines: React.FC = () => {
  const { t } = useLanguage();
  const [list] = useKept<Routine[]>(ROUTINES, []);
  const [draft, setDraft] = useState<Draft | null>(null);
  const change = (i: number, p: Partial<RoutineStep>) => draft && setDraft({ ...draft, steps: draft.steps.map((s, n) => (n === i ? { ...s, ...p } : s)) });
  const samples: Draft[] = [
    { name: t('jarvis.extras.sampleStudy'), steps: [{ do: 'close', value: 'Discord' }, { do: 'volume', value: '20' }, { do: 'timer', value: `45 ${t('jarvis.extras.sampleBreak')}` }] },
    { name: t('jarvis.extras.sampleGame'), steps: [{ do: 'close', value: 'Chrome' }, { do: 'volume', value: '70' }, { do: 'open', value: '' }] },
  ];
  if (draft) {
    return (
      <>
        <input value={draft.name} placeholder={t('jarvis.extras.routineName')} aria-label={t('jarvis.extras.routineName')} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className={`${inputStyle} w-full`} />
        {draft.steps.map((s, i) => (
          <div key={i} className="flex items-center gap-2">
            <select value={s.do} aria-label={t('jarvis.extras.step')} onChange={(e) => change(i, { do: e.target.value as RoutineStep['do'], value: '' })} className={inputStyle}>
              {STEP_KINDS.map((k) => <option key={k} value={k}>{t(`jarvis.extras.steps.${k}`)}</option>)}
            </select>
            {s.do === 'dark' ? (
              <select value={s.value || 'on'} aria-label={t('jarvis.extras.steps.dark')} onChange={(e) => change(i, { value: e.target.value })} className={`${inputStyle} flex-1`}><option value="on">{t('jarvis.extras.darkOn')}</option><option value="off">{t('jarvis.extras.darkOff')}</option></select>
            ) : <input value={s.value} placeholder={t(`jarvis.extras.values.${s.do}`)} aria-label={t(`jarvis.extras.values.${s.do}`)} onChange={(e) => change(i, { value: e.target.value })} className={`${inputStyle} flex-1 min-w-0`} />}
            <Remove label={t('jarvis.extras.remove')} onClick={() => setDraft({ ...draft, steps: draft.steps.filter((_, n) => n !== i) })} />
          </div>
        ))}
        <div className="flex gap-2">
          <button type="button" onClick={() => setDraft({ ...draft, steps: [...draft.steps, { do: 'open', value: '' }] })} className={`${chip(false)} flex items-center gap-1`}><Plus className="w-3.5 h-3.5" />{t('jarvis.extras.step')}</button>
          <span className="flex-1" />
          <button type="button" onClick={() => setDraft(null)} className={chip(false)}>{t('jarvis.extras.cancel')}</button>
          <button type="button" disabled={!draft.name.trim() || !draft.steps.some((s) => s.value.trim() || s.do === 'dark')} onClick={() => saveRoutine(draft.name, draft.steps, draft.id) && setDraft(null)} className={add}>{t('jarvis.extras.save')}</button>
        </div>
      </>
    );
  }
  return (
    <>
      {list.map((r) => (
        <div key={r.id} className={row}>
          <span className="font-semibold text-slate-100">{r.name}</span>
          <span className="flex-1 min-w-0 truncate text-slate-400">{r.steps.map((s) => `${t(`jarvis.extras.steps.${s.do}`)} ${s.do === 'dark' ? '' : s.value}`.trim()).join(' · ')}</span>
          <button type="button" aria-label={`${t('jarvis.extras.run')}: ${r.name}`} title={t('jarvis.extras.run')} onClick={() => askJarvis(r.name)} className="text-nova-cyan"><Play className="w-3.5 h-3.5" /></button>
          <button type="button" aria-label={`${t('jarvis.extras.edit')}: ${r.name}`} title={t('jarvis.extras.edit')} onClick={() => setDraft(r)} className="text-slate-400 hover:text-white"><Pencil className="w-3.5 h-3.5" /></button>
          <Remove label={t('jarvis.extras.remove')} onClick={() => removeRoutine(r.id)} />
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        {[{ name: '', steps: [{ do: 'open', value: '' }] } as Draft, ...samples].map((d, i) => (
          <button key={i} type="button" onClick={() => setDraft(d)} className={`${chip(false)} flex items-center gap-1`}><Plus className="w-3.5 h-3.5" />{d.name || t('jarvis.extras.newRoutine')}</button>
        ))}
      </div>
      <p className="text-slate-400">{t('jarvis.extras.routineHint')}</p>
    </>
  );
};

/** Goes up when practising is left, so that it does not go on unseen. */
let run = 0;
const Voice: React.FC = () => {
  const { t } = useLanguage();
  const [ears] = useKept<EarState>(EARS, 'off');
  const [own, setOwn] = useState(hasOwnVoice);
  const [at, setAt] = useState<{ n: number; again: boolean } | 'learning' | null>(null);
  const [note, setNote] = useState('');
  React.useEffect(() => () => {
    run += 1;
    stopHearing();
  }, []);
  const start = async () => {
    run += 1;
    const mine = run;
    const phrases = { hey: [] as Float32Array[], stop: [] as Float32Array[] };
    setNote('');
    try {
      for (let n = 0, missed = 0; n < TIMES * 2; ) {
        setAt({ n, again: missed > 0 });
        const sound = await practise();
        if (mine !== run) return;
        if (sound) {
          (n < TIMES ? phrases.hey : phrases.stop).push(sound);
          n += 1;
          missed = 0;
        } else if ((missed += 1) > 3) throw new Error('mic');
      }
      setAt('learning');
      await new Promise((r) => setTimeout(r, 50)); // lets the screen say so first
      await learnVoice(phrases);
      if (mine !== run) return;
      setOwn(true);
      setNote(t('jarvis.extras.voiceDone'));
    } catch {
      setNote(t('jarvis.extras.voiceFailed'));
    }
    setAt(null);
  };
  return (
    <>
      {at === 'learning' ? <p role="status" className="flex items-center gap-2 text-nova-cyan"><Loader2 className="w-4 h-4 animate-spin" />{t('jarvis.extras.voiceLearning')}</p>
        : at ? (
          <div role="status" data-testid="practise" className="flex items-center gap-3 py-1">
            <AudioLines className="w-5 h-5 text-nova-cyan animate-pulse" />
            <span className="text-base font-bold text-white">{at.n < TIMES ? '"Hey Nova"' : '"Stop Nova"'}</span>
            <span className="text-slate-300">{(at.n % TIMES) + 1} / {TIMES}</span>
            {at.again && <span className="text-amber-300">{t('jarvis.extras.voiceAgain')}</span>}
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <button type="button" disabled={ears !== 'on'} onClick={start} className={add}>{t(own ? 'jarvis.extras.voiceRedo' : 'jarvis.extras.voiceStart')}</button>
            {own && <button type="button" onClick={() => { setOwnVoice(null); setOwn(false); setNote(''); }} className={chip(false)}>{t('jarvis.extras.voiceReset')}</button>}
            <span className={own ? 'text-emerald-300' : 'text-slate-400'}>{note || t(own ? 'jarvis.extras.voiceOwn' : ears === 'on' ? 'jarvis.extras.voiceGeneral' : 'jarvis.extras.voiceOff')}</span>
          </div>
        )}
      <p className="text-slate-400">{t('jarvis.extras.voiceHint')}</p>
    </>
  );
};

const TABS = { reminders: [AlarmClock, Reminders, REMINDERS], facts: [BookHeart, Facts, FACTS], routines: [Rocket, Routines, ROUTINES], voice: [AudioLines, Voice, ''] } as const;
type Tab = keyof typeof TABS;

/** Reminders, memory, routines and the user's voice, folded away until they are wanted. */
export const Extras: React.FC = () => {
  const { t } = useLanguage();
  const [open, setOpen] = useKept<Tab | null>('jarvis.extras', null);
  const counts = { reminders: useKept<unknown[]>(REMINDERS, [])[0].length, facts: useKept<unknown[]>(FACTS, [])[0].length, routines: useKept<unknown[]>(ROUTINES, [])[0].length, voice: 0 };
  const Body = open && TABS[open][1];
  return (
    <div className="mt-2 text-xs">
      <div className="flex flex-wrap gap-2">
        {(Object.keys(TABS) as Tab[]).map((k) => {
          const Icon = TABS[k][0];
          return <button key={k} type="button" aria-expanded={open === k} onClick={() => setOpen(open === k ? null : k)} className={`${chip(open === k)} flex items-center gap-1.5`}><Icon className="w-3.5 h-3.5" />{t(`jarvis.extras.tabs.${k}`)}{counts[k] > 0 && ` (${counts[k]})`}</button>;
        })}
      </div>
      {Body && (
        <section aria-label={t(`jarvis.extras.tabs.${open}`)} className="relative mt-2 max-h-64 overflow-y-auto space-y-2 rounded-xl border border-nova-border/60 bg-[#08132e]/80 p-3 pr-8">
          <button type="button" aria-label={t('jarvis.extras.close')} onClick={() => setOpen(null)} className="absolute right-2 top-2 text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
          <Body />
        </section>
      )}
    </div>
  );
};
