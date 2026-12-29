import { desktop, OcrWord } from './desktop';
import { readKept } from './useAiTask';

export const OCR_LANGS = {
  'uzb+eng': ['uzb', 'eng'],
  uzb_cyrl: ['uzb_cyrl', 'rus'],
  rus: ['rus', 'eng'],
  eng: ['eng'],
  all: ['uzb', 'uzb_cyrl', 'rus', 'eng'],
} as const;
export type OcrLangs = keyof typeof OCR_LANGS;
export const OCR_LANG_KEY = 'ocr.langs';

const canvasToPng = (canvas: HTMLCanvasElement) =>
  new Promise<Uint8Array>((ok, fail) =>
    canvas.toBlob((b) => (b ? b.arrayBuffer().then((a) => ok(new Uint8Array(a)), fail) : fail(new Error('broken'))), 'image/png'),
  );

/** Text lines; with `table`, wide gaps between words become " | ". */
export const wordsToText = (lines: OcrWord[][], table: boolean): string =>
  lines
    .map((words) =>
      words
        .map((w, i) => {
          const prev = words[i - 1];
          if (!prev) return w.text;
          return (table && w.x0 - prev.x1 > Math.max(prev.h, w.h) * 1.2 ? ' | ' : ' ') + w.text;
        })
        .join(''),
    )
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

export const ocrCanvas = async (canvas: HTMLCanvasElement, langs: OcrLangs): Promise<OcrWord[][]> => {
  const api = desktop();
  if (!api?.ocr) throw new Error('ocr-desktop-only');
  return api.ocr(await canvasToPng(canvas), [...OCR_LANGS[langs]]);
};

export const ocrImage = async (url: string, langs: OcrLangs): Promise<OcrWord[][]> => {
  const img = new Image();
  img.src = url;
  try {
    await img.decode();
  } catch {
    throw new Error('broken');
  }
  // Screen text is small; Tesseract reads letters about 30 px high best.
  const scale = Math.min(3, Math.max(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight)));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff'; // transparent PNGs would turn black
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return ocrCanvas(canvas, langs);
};

export const currentOcrLangs = () => readKept<OcrLangs>(OCR_LANG_KEY, 'uzb+eng');
