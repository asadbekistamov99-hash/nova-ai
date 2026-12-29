import React, { useState } from 'react';
import { OcrLangSelect } from '../../components/ai/OcrLangSelect';
import { useKept } from '../../services/useAiTask';
import { OCR_PROGRESS } from './pdf';
import { AlertTriangle, ClipboardPaste, FileUp, Loader2, Plus, Search, Sparkles, X } from 'lucide-react';
import { ACCEPT } from './importFile';
import { parseText } from './parser';
import { addTest, setState, useTests } from './store';
import { isPlayable } from './types';
import { Btn, CopyBtn, field, Images, Panel, useTr } from './ui';

export const Library: React.FC<{ busy: boolean; onFiles: (files: File[]) => void }> = ({ busy, onFiles }) => {
  const tr = useTr();
  const { tests, attempts, importErrors, loaded } = useTests();
  const [query, setQuery] = useState('');
  const [progress] = useKept(OCR_PROGRESS, '');
  const shown = tests.filter((t) => t.title.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 my-3">
        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-gradient-to-r from-nova-blue to-nova-cyan text-white shadow-glow-pill cursor-pointer">
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileUp className="w-3.5 h-3.5" />}
          {busy ? `${tr('reading')} ${progress}` : tr('open')}
          <input
            type="file" multiple accept={ACCEPT} disabled={busy} className="hidden" data-testid="file"
            onChange={(e) => {
              onFiles(Array.from(e.target.files ?? []));
              e.target.value = '';
            }}
          />
        </label>
        <Btn onClick={() => setState({ screen: 'paste' })}><ClipboardPaste className="w-3.5 h-3.5" />{tr('paste')}</Btn>
        <Btn
          onClick={() => {
            const test = addTest(tr('defaultTitle'), []);
            setState({ activeId: test.id, editQuestionId: null, screen: 'edit' });
          }}
        >
          <Plus className="w-3.5 h-3.5" />{tr('create')}
        </Btn>
        <Btn onClick={() => setState({ screen: 'prompt' })}><Sparkles className="w-3.5 h-3.5" />{tr('aiPrompt')}</Btn>
        <OcrLangSelect />
        <div className="relative ml-auto">
          <Search className="absolute left-2.5 top-2 w-3.5 h-3.5 text-slate-400" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tr('search')} className={`${field} !py-1 !text-xs pl-8 w-48`} />
        </div>
      </div>

      {importErrors.map((e, i) => (
        <div key={i} role="alert" className="flex items-start gap-2 mb-2 p-2.5 rounded-xl bg-red-950/60 border border-red-500/40 text-xs text-red-100">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span className="flex-1"><b>{e.name}</b>: {tr(`errors.${e.code}`)}</span>
          <button type="button" aria-label="x" onClick={() => setState({ importErrors: importErrors.filter((_, k) => k !== i) })}><X className="w-3.5 h-3.5" /></button>
        </div>
      ))}

      {loaded && !shown.length ? (
        <div className="flex-1 min-h-40 rounded-xl border-2 border-dashed border-nova-border flex flex-col items-center justify-center text-center gap-2 p-6">
          <FileUp className="w-8 h-8 text-nova-cyan" />
          <p className="text-sm text-slate-200">{tests.length ? tr('nothingFound') : tr('empty')}</p>
          <p className="text-xs text-slate-400">{tr('formats')}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pb-3">
          {shown.map((t) => {
            const scores = attempts.filter((a) => a.testId === t.id).map((a) => Math.round((a.correct / a.total) * 100));
            return (
              <button
                key={t.id} type="button" onClick={() => setState({ activeId: t.id, screen: 'test' })}
                className="text-left p-3.5 rounded-xl glass-panel glass-panel-hover min-w-0"
              >
                <h4 className="text-sm font-semibold text-white truncate">{t.title}</h4>
                <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-slate-400">
                  <span>{tr('questions', { n: t.questions.length })}</span>
                  {t.mistakes.length > 0 && <span className="text-amber-300">{tr('mistakesN', { n: t.mistakes.length })}</span>}
                  {scores.length > 0 && <span className="text-emerald-300">{tr('best', { n: Math.max(...scores) })}</span>}
                </p>
              </button>
            );
          })}
        </div>
      )}
    </>
  );
};

export const PasteView: React.FC = () => {
  const tr = useTr();
  const [text, setText] = useKept('test.paste', '');
  const [failed, setFailed] = useState(false);
  return (
    <div className="flex-1 flex flex-col gap-3 py-3 min-h-0">
      <p className="text-xs text-slate-300">{tr('pasteView.hint')}</p>
      <textarea
        autoFocus value={text} data-testid="paste" onChange={(e) => { setText(e.target.value); setFailed(false); }}
        placeholder={"?2 + 2 = ?\n-3\n+4\n-5"} className={`${field} flex-1 min-h-32 font-mono resize-none`}
      />
      {failed && <p role="alert" className="text-xs text-red-300">{tr('errors.no-questions')}</p>}
      <div className="flex justify-end gap-2">
        <Btn onClick={() => setState({ screen: 'library' })}>{tr('cancel')}</Btn>
        <Btn
          tone="primary" disabled={!text.trim()}
          onClick={() => {
            const questions = parseText(text);
            if (!questions.length) setFailed(true);
            else {
              setText('');
              setState({ pending: [{ title: tr('defaultTitle'), questions, skippedImages: 0 }], screen: 'preview' });
            }
          }}
        >
          {tr('pasteView.recognise')}
        </Btn>
      </div>
    </div>
  );
};

export const PromptView: React.FC = () => {
  const tr = useTr();
  const [topic, setTopic] = useState('');
  const [count, setCount] = useState(20);
  const [options, setOptions] = useState(4);
  const [level, setLevel] = useState('medium');
  const [source, setSource] = useState('');
  const prompt =
    tr('prompt.body', { topic: topic.trim() || '...', count, options, level: tr(`prompt.${level}`) }) +
    (source.trim() ? `\n\n${tr('prompt.bodySource')}\n${source.trim()}` : '');
  const label = 'flex flex-col gap-1 text-xs text-slate-300';
  return (
    <div className="flex-1 flex flex-col gap-3 py-3">
      <p className="text-xs text-slate-300">{tr('prompt.hint')}</p>
      <div className="grid grid-cols-4 gap-3">
        <label className={`${label} col-span-4`}>{tr('prompt.topic')}<input value={topic} onChange={(e) => setTopic(e.target.value)} className={field} data-testid="topic" /></label>
        <label className={label}>{tr('prompt.count')}<input type="number" min={1} max={200} value={count} onChange={(e) => setCount(Number(e.target.value))} className={field} /></label>
        <label className={label}>{tr('prompt.options')}<input type="number" min={2} max={8} value={options} onChange={(e) => setOptions(Number(e.target.value))} className={field} /></label>
        <label className={`${label} col-span-2`}>{tr('prompt.level')}
          <select value={level} onChange={(e) => setLevel(e.target.value)} className={field}>
            {['easy', 'medium', 'hard'].map((l) => <option key={l} value={l}>{tr(`prompt.${l}`)}</option>)}
          </select>
        </label>
        <label className={`${label} col-span-4`}>{tr('prompt.source')}<textarea rows={3} value={source} onChange={(e) => setSource(e.target.value)} className={field} /></label>
      </div>
      <Panel className="text-xs text-slate-200 whitespace-pre-wrap font-mono select-text max-h-52 overflow-y-auto" data-testid="prompt">{prompt}</Panel>
      <div className="flex justify-end gap-2">
        <Btn onClick={() => setState({ screen: 'library' })}>{tr('back')}</Btn>
        <CopyBtn tone="primary" disabled={!topic.trim() && !source.trim()} text={() => prompt} label={tr('prompt.copy')} />
        <Btn onClick={() => setState({ screen: 'paste' })}><ClipboardPaste className="w-3.5 h-3.5" />{tr('prompt.pasteReply')}</Btn>
      </div>
    </div>
  );
};

export const PreviewView: React.FC = () => {
  const tr = useTr();
  const { pending } = useTests();
  const rename = (i: number, title: string) => setState({ pending: pending.map((p, k) => (k === i ? { ...p, title } : p)) });
  return (
    <div className="flex-1 flex flex-col gap-3 py-3">
      {pending.map((p, i) => {
        const broken = p.questions.filter((q) => !isPlayable(q)).length;
        return (
          <Panel key={i} className="space-y-3">
            <div className="flex items-end gap-3">
              <label className="flex-1 flex flex-col gap-1 text-xs text-slate-300">{tr('preview.name')}
                <input value={p.title} onChange={(e) => rename(i, e.target.value)} className={field} />
              </label>
              <span className="text-sm font-bold text-nova-cyan pb-2" data-testid="count">{tr('questions', { n: p.questions.length })}</span>
            </div>
            {broken > 0 && <p className="text-xs text-amber-300">{tr('preview.noAnswer', { n: broken })}</p>}
            {p.skippedImages > 0 && <p className="text-xs text-amber-300">{tr('preview.skippedImages', { n: p.skippedImages })}</p>}
            <p className="text-xs text-slate-400">{tr('preview.check')}</p>
            {p.questions.slice(0, 5).map((q, k) => (
              <div key={q.id} className="text-xs text-slate-200 select-text">
                <p className="font-semibold text-white whitespace-pre-wrap">{k + 1}. {q.text}</p>
                <Images list={q.images} small />
                <ul className="mt-1 ml-4 space-y-0.5">
                  {q.options.map((o) => (
                    <li key={o.id} className={o.correct ? 'text-emerald-300 font-semibold' : 'text-slate-400'}>
                      {o.correct ? '✓' : '○'} {o.text}<Images list={o.images} small />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </Panel>
        );
      })}
      <div className="flex justify-end gap-2">
        <Btn onClick={() => setState({ pending: [], screen: 'library' })}>{tr('cancel')}</Btn>
        <Btn
          tone="primary"
          onClick={() => {
            const saved = pending.map((p) => addTest(p.title.trim() || tr('defaultTitle'), p.questions));
            setState(saved.length === 1 ? { pending: [], activeId: saved[0].id, screen: 'test' } : { pending: [], screen: 'library' });
          }}
        >
          {tr('save')}
        </Btn>
      </div>
    </div>
  );
};
