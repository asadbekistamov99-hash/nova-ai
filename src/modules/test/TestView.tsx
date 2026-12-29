import React, { useEffect, useState } from 'react';
import { ArrowLeft, ListChecks } from 'lucide-react';
import { useRobot } from '../../stores/useRobotStore';
import { importFile, ImportResult } from './importFile';
import { Library, PasteView, PreviewView, PromptView } from './Library';
import { Editor } from './Editor';
import { ResultView, Runner } from './Runner';
import { load, Screen, setState, useTests } from './store';
import { TestPage } from './TestPage';
import { Btn, useTr } from './ui';

const KNOWN_ERRORS = ['no-questions', 'scanned-pdf', 'doc-desktop-only', 'unsupported'];

export const TestView: React.FC = () => {
  const tr = useTr();
  const { setRobotState, triggerRobotPulse } = useRobot();
  const { screen, tests, activeId, session, storageError, pending } = useTests();
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const test = tests.find((t) => t.id === activeId);

  useEffect(() => {
    load();
  }, []);

  const onFiles = async (files: File[]) => {
    if (!files.length || busy) return;
    setBusy(true);
    setRobotState('PROCESSING');
    const results: ImportResult[] = [];
    const errors: Array<{ name: string; code: string }> = [];
    for (const f of files) {
      try {
        results.push(await importFile(f));
      } catch (e) {
        const code = (e as Error)?.message;
        if (!KNOWN_ERRORS.includes(code)) console.error('Test import failed', f.name, e);
        errors.push({ name: f.name, code: KNOWN_ERRORS.includes(code) ? code : 'broken' });
      }
    }
    setBusy(false);
    triggerRobotPulse(results.length ? 'SUCCESS' : 'ERROR', 1800);
    setState({ importErrors: errors, pending: results, screen: results.length ? 'preview' : 'library' });
  };

  const back: Partial<Record<Screen, () => void>> = {
    paste: () => setState({ screen: 'library' }),
    prompt: () => setState({ screen: 'library' }),
    test: () => setState({ screen: 'library', activeId: null }),
    edit: () => setState({ screen: 'test' }),
  };

  const content = () => {
    if (screen === 'paste') return <PasteView />;
    if (screen === 'prompt') return <PromptView />;
    if (screen === 'preview' && pending.length) return <PreviewView />;
    if (screen === 'run' && session) return <Runner />;
    if (screen === 'result' && session) return <ResultView />;
    if (screen === 'edit' && test) return <Editor test={test} />;
    if (screen === 'test' && test) return <TestPage key={test.id} test={test} />;
    return <Library busy={busy} onFiles={onFiles} />;
  };

  return (
    <div
      className="relative flex-1 min-w-0 flex flex-col h-[calc(100vh-8.5rem)] px-6 py-2 overflow-y-auto"
      onDragOver={(e) => {
        if (screen !== 'library') return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (screen === 'library') onFiles(Array.from(e.dataTransfer.files));
      }}
    >
      <div className="flex items-center gap-2 pb-3 border-b border-nova-border/50">
        <ListChecks className="w-5 h-5 text-nova-cyan" />
        <h2 className="flex-1 text-base font-bold text-white tracking-wide">
          {tr('title')}{(screen === 'run' || screen === 'result') && session ? ` · ${session.title}` : ''}
        </h2>
        {back[screen] && <Btn data-testid="back" onClick={back[screen]}><ArrowLeft className="w-3.5 h-3.5" />{tr('back')}</Btn>}
      </div>
      {storageError && <p role="alert" className="mt-2 p-2 rounded-lg bg-red-950/60 border border-red-500/40 text-xs text-red-100">{tr('storageError')}</p>}
      {content()}
      {dragging && (
        <div className="pointer-events-none absolute inset-2 z-20 rounded-xl border-2 border-dashed border-nova-cyan bg-[#040814]/85 flex items-center justify-center text-nova-cyan font-semibold">
          {tr('drop')}
        </div>
      )}
    </div>
  );
};
