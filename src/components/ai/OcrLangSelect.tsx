import React from 'react';
import { OCR_LANG_KEY, OCR_LANGS, OcrLangs } from '../../services/ocr';
import { useKept } from '../../services/useAiTask';
import { useLanguage } from '../../stores/useLanguageStore';
import { inputStyle } from './AiParts';

export const OcrLangSelect: React.FC = () => {
  const { t } = useLanguage();
  const [langs, setLangs] = useKept<OcrLangs>(OCR_LANG_KEY, 'uzb+eng');
  return (
    <label className="flex items-center gap-2 text-[11px] text-slate-400">
      {t('aiTools.ocr.lang')}
      <select value={langs} onChange={(e) => setLangs(e.target.value as OcrLangs)} className={`${inputStyle} !py-1`}>
        {(Object.keys(OCR_LANGS) as OcrLangs[]).map((l) => <option key={l} value={l}>{t(`aiTools.ocr.${l}`)}</option>)}
      </select>
    </label>
  );
};
