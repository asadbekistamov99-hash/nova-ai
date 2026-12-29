import React, { useState } from 'react';
import { ImagePlus, Plus, Trash2, X } from 'lucide-react';
import { setState, updateQuestion, updateTest, useTests } from './store';
import { isPlayable, Option, Question, Test, uid } from './types';
import { Btn, ConfirmBtn, field, Panel, useTr } from './ui';

const blank = (correct = false): Option => ({ id: uid(), text: '', correct });

const EditableImages: React.FC<{ list?: string[]; onChange: (list: string[]) => void }> = ({ list = [], onChange }) => (
  <div className="flex flex-wrap gap-2">
    {list.map((src, i) => (
      <div key={i} className="relative">
        <img src={src} alt="" className="max-h-24 rounded bg-white" />
        <button type="button" aria-label="x" onClick={() => onChange(list.filter((_, k) => k !== i))} className="absolute -top-1.5 -right-1.5 p-0.5 rounded-full bg-red-600 text-white"><X className="w-3 h-3" /></button>
      </div>
    ))}
  </div>
);

export const Editor: React.FC<{ test: Test }> = ({ test }) => {
  const tr = useTr();
  const { editQuestionId } = useTests();
  const [query, setQuery] = useState('');
  const [onlyBroken, setOnlyBroken] = useState(false);
  const q = test.questions.find((x) => x.id === editQuestionId);
  const change = (fn: (x: Question) => Question) => q && updateQuestion(test.id, q.id, fn);
  const changeOption = (id: string, patch: Partial<Option>) =>
    change((x) => ({ ...x, options: x.options.map((o) => (o.id === id ? { ...o, ...patch } : o)) }));

  const needle = query.trim().toLowerCase();
  const shown = test.questions
    .map((x, i) => ({ x, i }))
    // The open question stays listed while it is being fixed.
    .filter(({ x }) => (!onlyBroken || !isPlayable(x) || x.id === editQuestionId) &&
      (!needle || x.text.toLowerCase().includes(needle) || x.options.some((o) => o.text.toLowerCase().includes(needle))));

  const addQuestion = () => {
    const fresh: Question = { id: uid(), kind: 'choice', text: '', options: [blank(true), blank(), blank(), blank()] };
    updateTest(test.id, (t) => ({ questions: [...t.questions, fresh] }));
    setState({ editQuestionId: fresh.id });
  };
  const removeQuestion = () => {
    if (!q) return;
    const i = test.questions.indexOf(q);
    const next = test.questions[i + 1] ?? test.questions[i - 1];
    updateTest(test.id, (t) => ({
      questions: t.questions.filter((x) => x.id !== q.id),
      mistakes: t.mistakes.filter((id) => id !== q.id),
      starred: t.starred.filter((id) => id !== q.id),
    }));
    setState({ editQuestionId: next?.id ?? null });
  };
  const setKind = (kind: Question['kind']) =>
    change((x) => ({ ...x, kind, options: kind === 'input' ? x.options.filter((o) => o.correct) : x.options }));
  const addImage = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => change((x) => ({ ...x, images: [...(x.images ?? []), String(reader.result)] }));
    reader.readAsDataURL(file);
  };

  return (
    <div className="flex-1 flex flex-col gap-3 py-3 min-h-0">
      <div className="flex items-center gap-3">
        <input value={test.title} aria-label={tr('preview.name')} data-testid="title" onChange={(e) => updateTest(test.id, () => ({ title: e.target.value }))} className={`${field} flex-1 font-semibold`} />
        <span className="text-[11px] text-slate-400">{tr('edit.saved')}</span>
      </div>
      <div className="flex-1 grid grid-cols-[230px_1fr] gap-3 min-h-0">
        <Panel className="!p-2 flex flex-col gap-2 min-h-0">
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tr('search')} className={`${field} !py-1 !text-xs`} />
          <label className="flex items-center gap-1.5 text-[11px] text-slate-300"><input type="checkbox" className="accent-nova-cyan" checked={onlyBroken} onChange={(e) => setOnlyBroken(e.target.checked)} />{tr('edit.onlyBroken')}</label>
          <div className="flex-1 overflow-y-auto space-y-0.5">
            {shown.map(({ x, i }) => (
              <button
                key={x.id} type="button" onClick={() => setState({ editQuestionId: x.id })}
                className={`w-full text-left truncate px-2 py-1.5 rounded text-xs ${x.id === editQuestionId ? 'bg-nova-cyan/20 text-white' : 'text-slate-300 hover:bg-white/5'} ${isPlayable(x) ? '' : 'border-l-2 border-amber-400'}`}
              >
                {i + 1}. {x.text}
              </button>
            ))}
          </div>
          <Btn tone="primary" onClick={addQuestion}><Plus className="w-3.5 h-3.5" />{tr('edit.add')}</Btn>
        </Panel>

        <Panel className="overflow-y-auto min-h-0">
          {!q ? <p className="text-xs text-slate-400">{tr('edit.select')}</p> : (
            <div className="space-y-3" key={q.id}>
              <div className="flex items-center gap-2">
                {(['choice', 'input'] as const).map((k) => (
                  <button key={k} type="button" aria-pressed={q.kind === k} onClick={() => setKind(k)} className={`px-2.5 py-1 text-xs rounded-lg border ${q.kind === k ? 'border-nova-cyan bg-nova-cyan/15 text-white' : 'border-nova-border text-slate-400'}`}>{tr(`edit.${k}`)}</button>
                ))}
                <div className="ml-auto"><ConfirmBtn question={tr('confirmDelete')} onConfirm={removeQuestion}><Trash2 className="w-3.5 h-3.5" />{tr('delete')}</ConfirmBtn></div>
              </div>
              <label className="flex flex-col gap-1 text-xs text-slate-300">{tr('edit.question')}
                <textarea rows={3} value={q.text} data-testid="qtext" onChange={(e) => change((x) => ({ ...x, text: e.target.value }))} className={field} />
              </label>
              <EditableImages list={q.images} onChange={(images) => change((x) => ({ ...x, images }))} />
              <label className="inline-flex items-center gap-1.5 text-xs text-nova-cyan cursor-pointer"><ImagePlus className="w-3.5 h-3.5" />{tr('edit.addImage')}
                <input type="file" accept="image/*" className="hidden" onChange={(e) => { addImage(e.target.files?.[0]); e.target.value = ''; }} />
              </label>

              <div className="space-y-1.5">
                <span className="text-xs text-slate-300">{tr(q.kind === 'input' ? 'edit.accepted' : 'edit.options')}</span>
                {q.options.map((o) => (
                  <div key={o.id}>
                    <div className="flex items-center gap-2">
                      {q.kind === 'choice' && <input type="checkbox" aria-label={o.text} className="accent-emerald-400 w-4 h-4" checked={o.correct} onChange={(e) => changeOption(o.id, { correct: e.target.checked })} />}
                      <textarea rows={Math.min(4, o.text.split('\n').length)} value={o.text} onChange={(e) => changeOption(o.id, { text: e.target.value })} className={`${field} flex-1 !py-1.5 resize-none ${o.correct ? '!border-emerald-500/60' : ''}`} data-testid="otext" />
                      <button type="button" aria-label={tr('delete')} onClick={() => change((x) => ({ ...x, options: x.options.filter((y) => y.id !== o.id) }))} className="p-1 text-slate-500 hover:text-red-300"><X className="w-4 h-4" /></button>
                    </div>
                    {!!o.images?.length && <div className="ml-6 mt-1"><EditableImages list={o.images} onChange={(images) => changeOption(o.id, { images })} /></div>}
                  </div>
                ))}
                <Btn onClick={() => change((x) => ({ ...x, options: [...x.options, blank(x.kind === 'input')] }))}><Plus className="w-3.5 h-3.5" />{tr('edit.addOption')}</Btn>
              </div>
              <label className="flex flex-col gap-1 text-xs text-slate-300">{tr('edit.explanation')}
                <textarea rows={2} value={q.explanation ?? ''} onChange={(e) => change((x) => ({ ...x, explanation: e.target.value }))} className={field} />
              </label>
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
};
