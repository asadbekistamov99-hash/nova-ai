import React from 'react';
import { PenTool } from 'lucide-react';
import { AiErrorNote, chip, CopyIcon, inputStyle, RunButton } from '../../components/ai/AiParts';
import { quote, useAiTask, useKept } from '../../services/useAiTask';
import { useLanguage } from '../../stores/useLanguageStore';

const STYLES = {
  grammar: 'Correct only the spelling, grammar and punctuation; change nothing else.',
  professional: 'Rewrite it in a professional business style.',
  academic: 'Rewrite it in a formal academic style.',
  friendly: 'Rewrite it in a warm, friendly style.',
  short: 'Make it clearly shorter while keeping every important point.',
  detailed: 'Expand it with clearer wording and transitions, without adding new facts.',
  telegram: 'Rewrite it as a short, lively Telegram post with short paragraphs.',
  official: 'Rewrite it as an official letter to the head of an organisation, respectful and formal.',
} as const;

export const RewriteView: React.FC = () => {
  const { t } = useLanguage();
  const task = useAiTask('rewrite');
  const [text, setText] = useKept('rw.text', '');
  const [style, setStyle] = useKept<keyof typeof STYLES>('rw.style', 'professional');
  const [extra, setExtra] = useKept('rw.extra', '');

  const rewrite = () =>
    task.run(
      `${STYLES[style]}${extra.trim() ? ` Also follow this request from the author: ${extra.trim()}` : ''}\n` +
        'Keep the language of the text, unless the author asks for another, and do not invent facts, names or dates. ' +
        `Reply with the finished text alone.\n\n${quote(text)}`,
    );

  return (
    <div className="flex-1 min-w-0 flex flex-col h-[calc(100vh-8.5rem)] px-6 py-2">
      <div className="flex items-center gap-2 pb-3 border-b border-nova-border/50">
        <PenTool className="w-5 h-5 text-nova-cyan" />
        <h2 className="text-base font-bold text-white tracking-wide">{t('modules.rewrite')}</h2>
      </div>
      <div className="my-3 flex flex-wrap gap-1.5">
        {(Object.keys(STYLES) as Array<keyof typeof STYLES>).map((k) => (
          <button key={k} type="button" aria-pressed={style === k} onClick={() => setStyle(k)} className={chip(style === k)}>{t(`aiTools.styles.${k}`)}</button>
        ))}
      </div>
      <input value={extra} data-testid="extra" onChange={(e) => setExtra(e.target.value)} placeholder={t('aiTools.extra')} className={`${inputStyle} w-full mb-3 !py-2`} />
      <AiErrorNote error={task.error} truncated={task.truncated} />
      <div className="flex-1 grid grid-cols-2 gap-4 min-h-0">
        <div className="flex flex-col rounded-xl glass-panel p-3.5 min-h-0">
          <span className="text-xs font-semibold text-slate-400 mb-2">{t('aiTools.sourceText')}</span>
          <textarea value={text} data-testid="source" onChange={(e) => setText(e.target.value)} placeholder={t('aiTools.typeText')} className="flex-1 bg-transparent text-sm text-slate-100 resize-none focus:outline-none placeholder-slate-500 leading-relaxed" />
          <div className="pt-2 flex justify-end">
            <RunButton busy={task.busy} disabled={!text.trim()} onClick={rewrite}>{t('aiTools.rewrite')}</RunButton>
          </div>
        </div>
        <div className="flex flex-col rounded-xl glass-panel p-3.5 bg-[#081533]/80 min-h-0">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-nova-cyan">{t('aiTools.result')}</span>
            <CopyIcon text={task.output} />
          </div>
          <div data-testid="output" className="flex-1 overflow-y-auto text-sm text-slate-100 leading-relaxed whitespace-pre-wrap select-text">{task.output}</div>
        </div>
      </div>
    </div>
  );
};
