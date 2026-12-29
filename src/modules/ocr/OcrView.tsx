import React, { useEffect } from 'react';
import { Download, Loader2, ScanText, Upload } from 'lucide-react';
import { chip, CopyIcon } from '../../components/ai/AiParts';
import { OcrLangSelect } from '../../components/ai/OcrLangSelect';
import { OcrWord } from '../../services/desktop';
import { currentOcrLangs, ocrImage, wordsToText } from '../../services/ocr';
import { putKept, readKept, useKept } from '../../services/useAiTask';
import { t, useLanguage } from '../../stores/useLanguageStore';
import { useNavigation } from '../../stores/useNavigationStore';
import { setRobotState, triggerRobotPulse } from '../../stores/useRobotStore';
import { OCR_PROGRESS, readPdf } from '../test/pdf';
import { setState as setTests } from '../test/store';

const toUrl = (file: Blob) =>
  new Promise<string>((ok, fail) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => fail(new Error('broken'));
    r.readAsDataURL(file);
  });

/** Recognised words are kept, so switching text/table does not repeat the work. */
type Page = OcrWord[][] | string;
const render = (pages: Page[], table: boolean) =>
  pages.map((p) => (typeof p === 'string' ? p : wordsToText(p, table))).filter(Boolean).join('\n\n');

export const recogniseFiles = async (files: File[]) => {
  if (!files.length || readKept('ocr.busy', false)) return;
  putKept('ocr.busy', true);
  putKept('ocr.error', '');
  setRobotState('PROCESSING');
  const pages: Page[] = [];
  let error = '';
  for (const f of files) {
    try {
      if (/\.pdf$/i.test(f.name)) pages.push((await readPdf(new Uint8Array(await f.arrayBuffer()))).lines.map((l) => l.text).join('\n'));
      else {
        const url = await toUrl(f);
        putKept('ocr.preview', url);
        pages.push(await ocrImage(url, currentOcrLangs()));
      }
    } catch (e) {
      const code = (e as Error)?.message;
      error = `${f.name}: ${t(code === 'ocr-desktop-only' ? 'aiTools.desktopOnly' : `test.errors.${code === 'scanned-pdf' ? 'no-text' : 'broken'}`)}`;
    }
  }
  const text = render(pages, readKept('ocr.table', false));
  putKept('ocr.pages', pages);
  putKept('ocr.text', text);
  putKept('ocr.error', error || (text ? '' : t('test.errors.no-text')));
  putKept('ocr.busy', false);
  triggerRobotPulse(text ? 'SUCCESS' : 'ERROR', 1500);
};

export const OcrView: React.FC = () => {
  const { t: tr } = useLanguage();
  const { navigateTo } = useNavigation();
  const [busy] = useKept('ocr.busy', false);
  const [error] = useKept('ocr.error', '');
  const [progress] = useKept(OCR_PROGRESS, '');
  const [preview] = useKept('ocr.preview', '');
  const [pages] = useKept<Page[]>('ocr.pages', []);
  const [text, setText] = useKept('ocr.text', '');
  const [table, setTable] = useKept('ocr.table', false);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith('image/'));
      if (files.length) {
        e.preventDefault();
        recogniseFiles(files);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  const save = () => {
    const url = URL.createObjectURL(new Blob(['\uFEFF' + text.replace(/\n/g, '\r\n')], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ocr.txt';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  return (
    <div className="flex-1 min-w-0 flex flex-col gap-3 h-[calc(100vh-8.5rem)] px-6 py-2">
      <div className="flex items-center gap-2 pb-3 border-b border-nova-border/50">
        <ScanText className="w-5 h-5 text-nova-cyan" />
        <h2 className="flex-1 text-base font-bold text-white tracking-wide">{tr('modules.ocr')}</h2>
        <OcrLangSelect />
      </div>
      <label
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); recogniseFiles(Array.from(e.dataTransfer.files)); }}
        className="p-3 rounded-xl border-2 border-dashed border-nova-border hover:border-nova-cyan/80 bg-[#060e22]/50 flex items-center gap-3 cursor-pointer"
      >
        {busy ? <Loader2 className="w-6 h-6 text-nova-cyan animate-spin" /> : <Upload className="w-6 h-6 text-nova-cyan" />}
        <span className="flex-1">
          <span className="block text-xs font-semibold text-white">{busy ? `${tr('aiTools.ocr.working')} ${progress}` : tr('aiTools.ocr.pick')}</span>
          <span className="block text-[10px] text-slate-400">{tr('aiTools.ocr.hint')}</span>
        </span>
        {preview && <img src={preview} alt="" className="h-12 rounded bg-white" />}
        <input type="file" multiple accept="image/*,.pdf" disabled={busy} className="hidden" data-testid="ocr-file" onChange={(e) => { recogniseFiles(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
      </label>
      {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
      <div className="flex flex-wrap items-center gap-1.5">
        {[false, true].map((v) => (
          <button key={String(v)} type="button" aria-pressed={table === v} onClick={() => { setTable(v); if (pages.length) setText(render(pages, v)); }} className={chip(table === v)}>
            {tr(v ? 'aiTools.ocr.table' : 'aiTools.ocr.text')}
          </button>
        ))}
        <span className="flex-1" />
        <button type="button" disabled={!text} onClick={() => { putKept('tr.text', text); navigateTo('translate'); }} className={chip(false)}>{tr('modules.translate')}</button>
        <button type="button" disabled={!text} onClick={() => { putKept('test.paste', text); setTests({ screen: 'paste' }); navigateTo('test_master'); }} className={chip(false)}>{tr('aiTools.toTest')}</button>
        <button type="button" disabled={!text} onClick={save} className={`${chip(false)} flex items-center gap-1`}><Download className="w-3 h-3" />TXT</button>
        <CopyIcon text={text} />
      </div>
      <textarea value={text} data-testid="ocr-text" onChange={(e) => setText(e.target.value)} className="flex-1 rounded-xl glass-panel p-4 bg-[#081533]/80 text-sm text-slate-100 resize-none focus:outline-none leading-relaxed" />
    </div>
  );
};
