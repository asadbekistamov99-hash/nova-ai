import React, { useState } from 'react';
import { CheckCircle2, Loader2, Upload, X } from 'lucide-react';
import { DOCUMENT_ACCEPT, MAX_CHARS, readDocumentText } from '../../services/documentText';
import { useKept } from '../../services/useAiTask';
import { OCR_PROGRESS } from '../../modules/test/pdf';
import { useLanguage } from '../../stores/useLanguageStore';

export interface PickedDocument {
  name: string;
  text: string;
}

const CODES = ['scanned-pdf', 'doc-desktop-only', 'unsupported', 'no-text'];

export const DocumentPicker: React.FC<{ value: PickedDocument | null; onChange: (doc: PickedDocument | null) => void }> = ({
  value, onChange,
}) => {
  const { t } = useLanguage();
  const [progress] = useKept(OCR_PROGRESS, '');
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const open = async (file: File | undefined) => {
    if (!file || reading) return;
    setReading(true);
    setError(null);
    try {
      onChange({ name: file.name, text: await readDocumentText(file) });
    } catch (e) {
      const code = (e as Error)?.message;
      onChange(null);
      setError(`${file.name}: ${t(`test.errors.${CODES.includes(code) ? code : 'broken'}`)}`);
    }
    setReading(false);
  };
  return (
    <div>
      <label
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); open(e.dataTransfer.files[0]); }}
        className="p-3 rounded-xl border-2 border-dashed border-nova-border hover:border-nova-cyan/80 bg-[#060e22]/50 flex items-center gap-3 cursor-pointer transition-colors"
      >
        <span className="p-2 rounded-lg bg-nova-cyan/10 border border-nova-cyan/30 text-nova-cyan">
          {reading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Upload className="w-5 h-5" />}
        </span>
        <span className="flex-1 min-w-0">
          <span className="block text-xs font-semibold text-white truncate">{progress ? `${t('aiTools.ocr.working')} ${progress}` : value?.name ?? t('aiTools.pickFile')}</span>
          <span className="block text-[10px] text-slate-400">
            {value ? t('aiTools.chars', { n: value.text.length.toLocaleString() }) : 'PDF, DOCX, DOC, XLSX, PPTX, TXT, CSV, MD'}
          </span>
        </span>
        {value && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
        {value && (
          <button type="button" aria-label={t('test.delete')} onClick={(e) => { e.preventDefault(); onChange(null); }} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
        )}
        <input type="file" accept={DOCUMENT_ACCEPT} className="hidden" data-testid="document" onChange={(e) => { open(e.target.files?.[0]); e.target.value = ''; }} />
      </label>
      {error && <p role="alert" className="mt-1.5 text-xs text-red-300">{error}</p>}
      {value && value.text.length > MAX_CHARS && <p className="mt-1.5 text-xs text-amber-300">{t('aiTools.cut', { n: MAX_CHARS.toLocaleString() })}</p>}
    </div>
  );
};
