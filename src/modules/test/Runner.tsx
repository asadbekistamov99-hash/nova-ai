import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Star, Timer, X } from 'lucide-react';
import { counted, isAnswered, isMulti, isRight, RunItem } from './session';
import { finishRun, setState, toggleStar, updateSession, useTests } from './store';
import { Question } from './types';
import { Btn, ConfirmBtn, CopyBtn, field, formatTime, Images, Panel, useTr } from './ui';

const letter = (i: number) => String.fromCharCode(65 + i);

const Explain: React.FC<{ q: Question }> = ({ q }) => {
  const tr = useTr();
  return (
    <CopyBtn
      label={tr('run.askAi')}
      text={() => [tr('prompt.explain'), '', q.text, ...q.options.map((o, i) => `${letter(i)}) ${o.text}${o.correct ? ' ✓' : ''}`)].join('\n')}
    />
  );
};

const StarBtn: React.FC<{ testId: string; qid: string }> = ({ testId, qid }) => {
  const tr = useTr();
  const on = useTests().tests.find((t) => t.id === testId)?.starred.includes(qid);
  return (
    <button type="button" title={tr('run.star')} aria-label={tr('run.star')} aria-pressed={on} onClick={() => toggleStar(testId, qid)} className={on ? 'text-amber-300' : 'text-slate-500 hover:text-amber-200'}>
      <Star className={`w-4 h-4 ${on ? 'fill-current' : ''}`} />
    </button>
  );
};

const Clock: React.FC<{ startedAt: number; endsAt?: number }> = ({ startedAt, endsAt }) => {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => {
      setNow(Date.now());
      if (endsAt && Date.now() >= endsAt) finishRun();
    }, 500);
    return () => clearInterval(id);
  }, [endsAt]);
  const low = endsAt !== undefined && endsAt - now < 60_000;
  return (
    <span className={`flex items-center gap-1 font-mono text-xs ${low ? 'text-red-300' : 'text-slate-300'}`} data-testid="clock">
      <Timer className="w-3.5 h-3.5" />{formatTime(endsAt ? endsAt - now : now - startedAt)}
    </span>
  );
};

export const Runner: React.FC = () => {
  const tr = useTr();
  const s = useTests().session!;
  const item = s.items[s.index];
  const q = item.question;
  const { mode } = s;
  const last = s.index === s.items.length - 1;
  const multi = isMulti(q);
  const locked = mode === 'practice' && item.checked;
  const reveal = locked;
  const [flipped, setFlipped] = useState(false);
  useEffect(() => setFlipped(false), [s.index]);

  const patch = (p: Partial<RunItem>) =>
    updateSession((x) => ({ ...x, items: x.items.map((it, i) => (i === x.index ? { ...it, ...p } : it)) }));
  const go = (i: number) => i >= 0 && i < s.items.length && updateSession((x) => ({ ...x, index: i }));
  const choose = (id: string) => {
    if (locked) return;
    if (multi) patch({ chosen: item.chosen.includes(id) ? item.chosen.filter((x) => x !== id) : [...item.chosen, id] });
    else patch({ chosen: [id], checked: mode === 'practice' });
  };
  const needsCheck = mode === 'practice' && !item.checked && (multi || q.kind === 'input');
  const forward = () => {
    if (needsCheck && isAnswered(item, mode)) patch({ checked: true });
    else if (!last) go(s.index + 1);
    else if (mode === 'practice' && item.checked) finishRun();
  };
  const rate = (known: boolean) => {
    patch({ known, checked: true });
    if (last) finishRun();
    else go(s.index + 1);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.ctrlKey || e.altKey || e.metaKey || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)) return;
      if (e.key === 'ArrowRight') go(s.index + 1);
      else if (e.key === 'ArrowLeft') go(s.index - 1);
      else if (mode === 'cards') {
        if (e.key === ' ' || e.key === 'Enter') setFlipped(true);
        else if (flipped && e.key === '1') rate(true);
        else if (flipped && e.key === '2') rate(false);
        else return;
      } else if (e.key === 'Enter') forward();
      else if (/^[1-9]$/.test(e.key) && q.kind === 'choice' && q.options[Number(e.key) - 1]) choose(q.options[Number(e.key) - 1].id);
      else return;
      e.preventDefault(); // otherwise Enter also presses the focused button
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const answered = s.items.filter((i) => isAnswered(i, mode)).length;
  const right = isRight(item, mode);

  return (
    <div className="flex-1 flex flex-col gap-3 py-3 min-h-0">
      <div className="flex items-center gap-3">
        <span className="text-xs font-semibold text-white" data-testid="pos">{s.index + 1} / {s.items.length}</span>
        <div className="flex-1 h-1.5 rounded bg-slate-800 overflow-hidden"><div className="h-full bg-nova-cyan transition-all" style={{ width: `${(answered / s.items.length) * 100}%` }} /></div>
        <Clock startedAt={s.startedAt} endsAt={s.endsAt} />
        <ConfirmBtn tone="plain" question={tr('run.confirmFinish', { n: s.items.length - answered })} onConfirm={finishRun}>{tr('run.finish')}</ConfirmBtn>
      </div>

      {s.items.length <= 100 && (
        <div className="flex flex-wrap gap-1 max-h-16 overflow-y-auto">
          {s.items.map((it, i) => {
            const shown = mode !== 'exam' && it.checked;
            const color = shown ? (isRight(it, mode) ? 'bg-emerald-700 text-white' : 'bg-red-800 text-white') : isAnswered(it, mode) ? 'bg-nova-blue text-white' : 'bg-slate-800 text-slate-400';
            return <button key={i} type="button" onClick={() => go(i)} className={`w-6 h-6 text-[10px] rounded ${color} ${i === s.index ? 'ring-2 ring-nova-cyan' : ''}`}>{i + 1}</button>;
          })}
        </div>
      )}

      <Panel className="flex-1 overflow-y-auto min-h-0 select-text">
        <div className="flex items-start gap-3">
          <h4 className="flex-1 text-base font-semibold text-white whitespace-pre-wrap" data-testid="question">{q.text}</h4>
          <StarBtn testId={s.testId} qid={q.id} />
        </div>
        <Images list={q.images} />

        {mode === 'cards' ? (
          flipped ? (
            <div className="mt-4 p-4 rounded-xl bg-emerald-950/50 border border-emerald-500/40 text-sm text-emerald-100 space-y-1" data-testid="card-answer">
              {q.options.filter((o) => o.correct).map((o) => <div key={o.id} className="whitespace-pre-wrap">{o.text}<Images list={o.images} /></div>)}
              {q.explanation && <p className="pt-2 text-xs text-slate-300 whitespace-pre-wrap">{q.explanation}</p>}
            </div>
          ) : <Btn className="mt-4" data-testid="flip" onClick={() => setFlipped(true)}>{tr('run.show')}</Btn>
        ) : q.kind === 'input' ? (
          <form className="mt-4" onSubmit={(e) => { e.preventDefault(); forward(); }}>
            <input autoFocus key={q.id} value={item.typed} disabled={locked} placeholder={tr('run.typeAnswer')} onChange={(e) => patch({ typed: e.target.value })} className={`${field} w-full`} data-testid="typed" />
          </form>
        ) : (
          <div className="mt-4 space-y-2">
            {multi && <p className="text-[11px] text-nova-cyan">{tr('run.multi')}</p>}
            {q.options.map((o, i) => {
              const picked = item.chosen.includes(o.id);
              const look = reveal
                ? o.correct ? 'bg-emerald-950 border-emerald-400 text-emerald-100' : picked ? 'bg-red-950 border-red-400 text-red-100' : 'bg-[#0a1738] border-nova-border/40 text-slate-400'
                : picked ? 'bg-nova-cyan/20 border-nova-cyan text-white' : 'bg-[#0a1738] border-nova-border/40 text-slate-200 hover:border-nova-cyan/50';
              return (
                <button key={o.id} type="button" data-testid="option" data-correct={reveal ? o.correct : undefined} aria-pressed={picked} onClick={() => choose(o.id)} className={`w-full flex items-start gap-2 p-2.5 rounded-lg text-sm text-left border transition-all ${look}`}>
                  <span className="font-semibold">{letter(i)}.</span>
                  <span className="flex-1 whitespace-pre-wrap">{o.text}<Images list={o.images} /></span>
                  {reveal && o.correct && <Check className="w-4 h-4 text-emerald-300" />}
                  {reveal && picked && !o.correct && <X className="w-4 h-4 text-red-300" />}
                </button>
              );
            })}
          </div>
        )}

        {reveal && (
          <div className="mt-4 space-y-2 text-xs">
            <p className={`font-bold ${right ? 'text-emerald-300' : 'text-red-300'}`} data-testid="verdict">{tr(right ? 'run.right' : 'run.wrong')}</p>
            {q.kind === 'input' && !right && <p className="text-emerald-200">{q.options.map((o) => o.text).join(' / ')}</p>}
            {q.explanation && <p className="text-slate-300 whitespace-pre-wrap"><b>{tr('run.explanation')}:</b> {q.explanation}</p>}
            <Explain q={q} />
          </div>
        )}
      </Panel>

      <div className="flex items-center gap-2">
        <Btn disabled={!s.index} onClick={() => go(s.index - 1)}><ArrowLeft className="w-3.5 h-3.5" />{tr('run.prev')}</Btn>
        <span className="flex-1 text-center text-[10px] text-slate-500">{mode !== 'cards' && tr('run.keys')}</span>
        {mode === 'cards' && flipped ? (
          <>
            <Btn tone="danger" data-testid="dont-know" onClick={() => rate(false)}>{tr('run.dontKnow')}</Btn>
            <Btn tone="good" data-testid="know" onClick={() => rate(true)}>{tr('run.know')}</Btn>
          </>
        ) : needsCheck ? (
          <Btn tone="primary" data-testid="next" disabled={!isAnswered(item, mode)} onClick={forward}>{tr('run.check')}</Btn>
        ) : mode === 'practice' && last ? (
          <Btn tone="primary" data-testid="next" disabled={!item.checked} onClick={finishRun}>{tr('run.finish')}</Btn>
        ) : (
          <Btn tone="primary" data-testid="next" disabled={last} onClick={() => go(s.index + 1)}>{tr('run.next')}<ArrowRight className="w-3.5 h-3.5" /></Btn>
        )}
      </div>
    </div>
  );
};

export const ResultView: React.FC = () => {
  const tr = useTr();
  const s = useTests().session!;
  const items = counted(s);
  const correct = items.filter((i) => isRight(i, s.mode)).length;
  const [onlyWrong, setOnlyWrong] = useState(correct < items.length);
  const pct = Math.round((correct / items.length) * 100);
  return (
    <div className="flex flex-col gap-3 py-3">
      <Panel className="flex items-center gap-5">
        <span className={`text-4xl font-extrabold ${pct >= 86 ? 'text-emerald-300' : pct >= 56 ? 'text-nova-cyan' : 'text-red-300'}`} data-testid="score">{pct}%</span>
        <div className="flex-1 text-sm text-white">
          <p data-testid="score-text">{tr('result.score', { correct, total: items.length })}</p>
          <p className="text-xs text-slate-400">{tr('result.time', { time: formatTime((s.finishedAt ?? 0) - s.startedAt) })}</p>
        </div>
        <Btn tone="primary" data-testid="to-test" onClick={() => setState({ session: null, screen: 'test' })}>{tr('result.toTest')}</Btn>
      </Panel>
      <label className="flex items-center gap-1.5 text-xs text-slate-200"><input type="checkbox" className="accent-nova-cyan" checked={onlyWrong} onChange={(e) => setOnlyWrong(e.target.checked)} />{tr('result.onlyWrong')}</label>
      {items.map((it, i) => {
        const ok = isRight(it, s.mode);
        if (onlyWrong && ok) return null;
        return (
          <Panel key={it.question.id} data-testid="review-item" className={`select-text border-l-4 ${ok ? '!border-l-emerald-500' : '!border-l-red-500'}`}>
            <div className="flex items-start gap-3">
              <p className="flex-1 text-sm font-semibold text-white whitespace-pre-wrap">{i + 1}. {it.question.text}</p>
              <StarBtn testId={s.testId} qid={it.question.id} />
            </div>
            <Images list={it.question.images} small />
            <ul className="mt-2 space-y-1 text-xs">
              {it.question.options.map((o) => {
                const picked = it.chosen.includes(o.id);
                return <li key={o.id} className={o.correct ? 'text-emerald-300 font-semibold' : picked ? 'text-red-300' : 'text-slate-400'}>{o.correct ? '✓' : picked ? '✗' : '○'} {o.text}<Images list={o.images} small /></li>;
              })}
            </ul>
            {s.mode !== 'cards' && (it.question.kind === 'input' || !isAnswered(it, s.mode)) && (
              <p className="mt-2 text-xs text-slate-300">{tr('result.yours')}: {it.typed || tr('result.noAnswer')}</p>
            )}
            {it.question.explanation && <p className="mt-2 text-xs text-slate-300 whitespace-pre-wrap"><b>{tr('run.explanation')}:</b> {it.question.explanation}</p>}
            {!ok && <div className="mt-2"><Explain q={it.question} /></div>}
          </Panel>
        );
      })}
    </div>
  );
};
