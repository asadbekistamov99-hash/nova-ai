import React from 'react';
import { BookOpen, GraduationCap, HelpCircle, Layers } from 'lucide-react';
import { AiErrorNote, chip, CopyIcon, inputStyle, RunButton } from '../../components/ai/AiParts';
import { DocumentPicker, PickedDocument } from '../../components/ai/DocumentPicker';
import { getAccess } from '../../services/aiAccess';
import { getSettings } from '../../stores/useSettingsStore';
import { MAX_CHARS } from '../../services/documentText';
import { languageName, PLAIN, quote, useAiTask, useKept } from '../../services/useAiTask';
import { useLanguage } from '../../stores/useLanguageStore';
import { getActiveModule, useNavigation } from '../../stores/useNavigationStore';
import { cardSchema, quizSchema, readQuestions } from './aiQuestions';
import { addTest, getState, load, setState, startRun } from '../test/store';

type Kind = 'quiz' | 'flashcards' | 'notes';

export const StudyView: React.FC = () => {
  const { t, language } = useLanguage();
  const { navigateTo } = useNavigation();
  const task = useAiTask('study');
  const [kind, setKind] = useKept<Kind>('study.kind', 'quiz');
  const [topic, setTopic] = useKept('study.topic', '');
  const [level, setLevel] = useKept('study.level', 'medium');
  const [count, setCount] = useKept('study.count', 20);
  const [doc, setDoc] = useKept<PickedDocument | null>('study.doc', null);
  const [notes, setNotes] = useKept('study.notes', '');

  const [saved, setSaved] = useKept('study.saved', '');

  const subject = topic.trim() || doc?.name.replace(/\.[^.]+$/, '') || '';
  const amount = Math.max(1, Math.min(100, Math.floor(count) || 1));

  const generate = async () => {
    setSaved('');
    const levelName = t(`test.prompt.${level}`);
    const material = doc ? `\n\n${t('test.prompt.bodySource')}\n${quote(doc.text.slice(0, MAX_CHARS))}` : '';
    if (kind === 'notes') {
      const text = await task.run(
        `Write study notes on "${subject}" in ${languageName(language)}, level: ${levelName}. ` +
          `Cover the key ideas, definitions and examples, then list what to memorise. ${PLAIN}${material}`,
      );
      if (text) setNotes(text);
      return;
    }
    const local = getAccess(getSettings()).type === 'ollama';
    const localPrompt = `Make ${amount} ${kind === 'quiz' ? 'different multiple-choice questions' : 'different flashcards'} on "${subject}" in ${languageName(language)}, level: ${levelName}. ` +
      (kind === 'quiz'
        ? 'Give the correct answer, three wrong answers that differ from it, and a one-sentence explanation. Check that the correct answer is really right.'
        : 'Put the term or question in "question" and a short answer in "correct".');
    const prompt =
      kind === 'quiz'
        ? t('test.prompt.body', { topic: subject, count: String(amount), options: '4', level: levelName })
        : `Make ${amount} flashcards on "${subject}" in ${languageName(language)}, level: ${levelName}. ` +
          'Use only this format, with no numbering, headings or comments. Each card is two lines, ' +
          'followed by an empty line:\n\n?Term or question\n+Short answer or definition';
    const text = await task.run(
      (local ? localPrompt : prompt) + material, undefined,
      local ? (kind === 'quiz' ? quizSchema : cardSchema)(amount) : undefined,
    );
    if (!text) return;
    const questions = readQuestions(text, kind === 'quiz' ? 2 : 1);
    if (!questions.length) {
      task.setError(`${t('aiTools.badQuiz')}\n${text.slice(0, 300)}`);
      return;
    }
    await load();
    const test = addTest(subject, questions);
    // Do not pull the user out of another module or a test in progress.
    if (getActiveModule() !== 'study_mode' || getState().screen === 'run') {
      setSaved(test.title);
      return;
    }
    setState({ activeId: test.id, screen: 'test' });
    if (kind === 'flashcards') {
      startRun(test, {
        mode: 'cards', source: 'all', from: 1, to: questions.length, count: 0,
        shuffleQuestions: false, shuffleOptions: false, minutes: 0,
      });
    }
    navigateTo('test_master');
  };

  return (
    <div className="flex-1 min-w-0 flex flex-col gap-3 h-[calc(100vh-8.5rem)] px-6 py-2">
      <div className="flex items-center gap-2 pb-3 border-b border-nova-border/50">
        <GraduationCap className="w-5 h-5 text-nova-cyan" />
        <h2 className="text-base font-bold text-white tracking-wide">{t('modules.study_mode')}</h2>
      </div>
      <div className="flex gap-1.5">
        {([['quiz', HelpCircle], ['flashcards', Layers], ['notes', BookOpen]] as Array<[Kind, typeof Layers]>).map(([k, Icon]) => (
          <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={`${chip(kind === k)} flex items-center gap-1.5`}>
            <Icon className="w-3.5 h-3.5" />{t(`aiTools.study.${k}`)}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex-1 min-w-56 flex flex-col gap-1 text-xs text-slate-300">{t('test.prompt.topic')}
          <input value={topic} data-testid="study-topic" onChange={(e) => setTopic(e.target.value)} placeholder={t('aiTools.study.topicHint')} className={inputStyle} />
        </label>
        {kind !== 'notes' && (
          <label className="w-28 flex flex-col gap-1 text-xs text-slate-300">{t('aiTools.study.count')}
            <input type="number" min={1} max={100} value={count} onChange={(e) => setCount(Number(e.target.value))} className={inputStyle} />
          </label>
        )}
        <label className="flex flex-col gap-1 text-xs text-slate-300">{t('test.prompt.level')}
          <select value={level} onChange={(e) => setLevel(e.target.value)} className={inputStyle}>
            {['easy', 'medium', 'hard'].map((l) => <option key={l} value={l}>{t(`test.prompt.${l}`)}</option>)}
          </select>
        </label>
        <RunButton busy={task.busy} disabled={!subject} onClick={generate}>{t('aiTools.study.make')}</RunButton>
      </div>
      <DocumentPicker value={doc} onChange={setDoc} />
      <AiErrorNote error={task.error} truncated={task.truncated} />
      {saved && <p role="status" className="text-xs text-emerald-300">{t('aiTools.study.saved', { title: saved })}</p>}
      {kind === 'notes' ? (
        <div className="flex-1 min-h-0 rounded-xl glass-panel p-4 bg-[#081533]/80 flex flex-col">
          <div className="flex justify-end"><CopyIcon text={notes} /></div>
          <div data-testid="output" className="flex-1 overflow-y-auto text-sm text-slate-200 whitespace-pre-wrap leading-relaxed select-text">{notes}</div>
        </div>
      ) : (
        <p className="text-xs text-slate-400">{t(`aiTools.study.${kind}Hint`)}</p>
      )}
    </div>
  );
};
