import React, { useState } from 'react';
import { Download, GraduationCap, Layers, Pencil, Play, RotateCcw, Timer, Trash2 } from 'lucide-react';
import { useLanguage } from '../../stores/useLanguageStore';
import { pool, RunOptions, Source, toText } from './session';
import { deleteTest, setState, startRun, useTests } from './store';
import { isPlayable, Mode, Test } from './types';
import { Btn, ConfirmBtn, field, formatTime, Panel, useTr } from './ui';

const download = (name: string, data: string, type: string) => {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name.replace(/[\\/:*?"<>|]+/g, '_');
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
};

export const TestPage: React.FC<{ test: Test }> = ({ test }) => {
  const tr = useTr();
  const { language } = useLanguage();
  const { attempts } = useTests();
  const total = test.questions.length;
  const [o, setO] = useState<RunOptions>({
    mode: 'practice', source: 'all', from: 1, to: total, count: 0,
    shuffleQuestions: false, shuffleOptions: true, minutes: 30,
  });
  const set = (patch: Partial<RunOptions>) => setO({ ...o, ...patch });
  const available = pool(test, o).length;
  const n = o.count > 0 ? Math.min(o.count, available) : available;
  const broken = test.questions.filter((q) => !isPlayable(q));
  const history = attempts.filter((a) => a.testId === test.id);
  const label = 'flex flex-col gap-1 text-xs text-slate-300';
  const number = (key: 'from' | 'to' | 'count' | 'minutes', min: number, max: number) => (
    <input
      type="number" min={min} max={max} value={o[key]} data-testid={key} className={`${field} w-full`}
      onChange={(e) => set({ [key]: Math.max(min, Math.min(max, Math.floor(Number(e.target.value)) || min)) })}
    />
  );
  const chip = (on: boolean) =>
    `rounded-xl border transition-all disabled:opacity-40 ${on ? 'bg-nova-cyan/15 border-nova-cyan text-white' : 'glass-panel text-slate-300 hover:border-nova-cyan/50'}`;

  return (
    <div className="flex flex-col gap-3 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex-1 min-w-0">
          <h3 className="text-base font-bold text-white truncate">{test.title}</h3>
          <span className="text-xs text-slate-400">{tr('questions', { n: total })}</span>
        </div>
        <Btn onClick={() => setState({ screen: 'edit', editQuestionId: test.questions[0]?.id ?? null })}><Pencil className="w-3.5 h-3.5" />{tr('setup.edit')}</Btn>
        <Btn title={tr('setup.exportTextHint')} disabled={!total} onClick={() => download(`${test.title}.qst`, toText(test.questions), 'text/plain')}><Download className="w-3.5 h-3.5" />QST</Btn>
        <Btn title={tr('setup.exportTextHint')} disabled={!total} onClick={() => download(`${test.title}.txt`, '\uFEFF' + toText(test.questions).replace(/\n/g, '\r\n'), 'text/plain')}><Download className="w-3.5 h-3.5" />TXT</Btn>
        <Btn title={tr('setup.exportJsonHint')} disabled={!total} onClick={() => download(`${test.title}.json`, JSON.stringify({ title: test.title, questions: test.questions }, null, 1), 'application/json')}><Download className="w-3.5 h-3.5" />JSON</Btn>
        <ConfirmBtn question={tr('confirmDelete')} onConfirm={() => deleteTest(test.id)}><Trash2 className="w-3.5 h-3.5" />{tr('delete')}</ConfirmBtn>
      </div>

      {broken.length > 0 && (
        <div className="flex items-center gap-3 p-2.5 rounded-xl bg-amber-950/50 border border-amber-500/40 text-xs text-amber-100">
          <span className="flex-1">{tr('setup.unplayable', { n: broken.length })}</span>
          <Btn onClick={() => setState({ screen: 'edit', editQuestionId: broken[0].id })}>{tr('setup.fix')}</Btn>
        </div>
      )}

      <Panel className="space-y-3">
        <div className="grid grid-cols-3 gap-2">
          {([['practice', GraduationCap], ['exam', Timer], ['cards', Layers]] as Array<[Mode, typeof Timer]>).map(([m, Icon]) => (
            <button key={m} type="button" data-testid={`mode-${m}`} aria-pressed={o.mode === m} onClick={() => set({ mode: m })} className={`${chip(o.mode === m)} p-3 text-left`}>
              <span className="flex items-center gap-1.5 text-sm font-semibold"><Icon className="w-4 h-4 text-nova-cyan" />{tr(`setup.${m}`)}</span>
              <span className="text-[11px] text-slate-400">{tr(`setup.${m}Hint`)}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          {([['all', total], ['mistakes', test.mistakes.length], ['starred', test.starred.length]] as Array<[Source, number]>).map(([s, k]) => (
            <button key={s} type="button" disabled={s !== 'all' && !k} aria-pressed={o.source === s} onClick={() => set({ source: s })} className={`${chip(o.source === s)} px-3 py-1.5 text-xs`}>
              {tr(`setup.${s}`)} ({k})
            </button>
          ))}
        </div>

        <div className="grid grid-cols-4 gap-3 items-end">
          {o.source === 'all' && (
            <>
              <label className={label}>{tr('setup.from')}{number('from', 1, Math.max(1, total))}</label>
              <label className={label}>{tr('setup.to')}{number('to', 1, Math.max(1, total))}</label>
            </>
          )}
          <label className={label}>{tr('setup.count')}{number('count', 0, Math.max(1, total))}</label>
          {o.mode === 'exam' && <label className={label}>{tr('setup.minutes')}{number('minutes', 0, 600)}</label>}
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-200">
          <label className="flex items-center gap-1.5"><input type="checkbox" className="accent-nova-cyan" checked={o.shuffleQuestions} onChange={(e) => set({ shuffleQuestions: e.target.checked })} />{tr('setup.shuffleQ')}</label>
          <label className="flex items-center gap-1.5"><input type="checkbox" className="accent-nova-cyan" checked={o.shuffleOptions} onChange={(e) => set({ shuffleOptions: e.target.checked })} />{tr('setup.shuffleO')}</label>
          <div className="ml-auto flex gap-2">
            {test.mistakes.length > 0 && (
              <Btn data-testid="review" onClick={() => startRun(test, { ...o, mode: 'practice', source: 'mistakes', count: 0 })}>
                <RotateCcw className="w-3.5 h-3.5" />{tr('setup.reviewMistakes', { n: test.mistakes.length })}
              </Btn>
            )}
            <Btn tone="primary" data-testid="start" disabled={!n} onClick={() => startRun(test, o)}><Play className="w-3.5 h-3.5" />{tr('setup.start', { n })}</Btn>
          </div>
        </div>
      </Panel>

      <Panel>
        <h4 className="text-xs font-semibold text-nova-cyan mb-2">{tr('setup.history')}</h4>
        {!history.length && <p className="text-xs text-slate-400">{tr('setup.noHistory')}</p>}
        <div className="space-y-1.5">
          {history.slice(0, 20).map((a) => {
            const pct = Math.round((a.correct / a.total) * 100);
            return (
              <div key={a.id} className="flex items-center gap-3 text-xs text-slate-300">
                <span className="w-32 shrink-0">{new Date(a.date).toLocaleString(language, { dateStyle: 'short', timeStyle: 'short' })}</span>
                <span className="w-24 shrink-0">{tr(`setup.${a.mode}`)}</span>
                <div className="flex-1 h-1.5 rounded bg-slate-800 overflow-hidden"><div className="h-full bg-nova-cyan" style={{ width: `${pct}%` }} /></div>
                <span className="w-24 text-right shrink-0">{a.correct}/{a.total} ({pct}%)</span>
                <span className="w-14 text-right shrink-0 text-slate-400">{formatTime(a.durationMs)}</span>
              </div>
            );
          })}
        </div>
      </Panel>
    </div>
  );
};
