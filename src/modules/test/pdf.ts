import { desktop } from '../../services/desktop';
import { currentOcrLangs, ocrCanvas, wordsToText } from '../../services/ocr';
import { putKept } from '../../services/useAiTask';
import { SourceDoc, SourceLine } from './types';

/** "3/12" while a scanned PDF is being recognised. */
export const OCR_PROGRESS = 'ocr.progress';

interface Piece { x: number; y: number; w: number; h: number; text: string; bold: boolean }

export const readPdf = async (data: Uint8Array): Promise<SourceDoc> => {
  // Loaded on demand; the worker module runs on the main thread because
  // Chromium refuses to start workers from file:// pages.
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  // @ts-ignore - the worker bundle ships without type declarations
  (globalThis as any).pdfjsWorker ??= await import('pdfjs-dist/legacy/build/pdf.worker.mjs');

  const pdf = await pdfjs.getDocument({ data, isEvalSupported: false, verbosity: 0 }).promise;
  const lines: SourceLine[] = [];
  try {
    for (let n = 1; n <= pdf.numPages; n += 1) {
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      await page.getOperatorList(); // resolves fonts, whose names tell bold from regular
      const height = page.getViewport({ scale: 1 }).height;
      const pieces: Piece[] = [];
      for (const it of content.items) {
        if (!('str' in it) || !it.str.trim()) continue;
        const font = page.commonObjs.has(it.fontName) ? (page.commonObjs.get(it.fontName) as any) : null;
        pieces.push({
          x: it.transform[4], y: it.transform[5], w: it.width,
          h: it.height || Math.abs(it.transform[3]) || 10,
          text: it.str, bold: !!font?.bold || /bold|black|heavy/i.test(font?.name ?? ''),
        });
      }

      const rows: Piece[][] = [];
      pieces.sort((a, b) => b.y - a.y || a.x - b.x);
      for (const p of pieces) {
        const row = rows[rows.length - 1];
        if (row && Math.abs(row[0].y - p.y) < Math.max(row[0].h, p.h) * 0.5) row.push(p);
        else rows.push([p]);
      }

      let prev: Piece | null = null;
      rows.forEach((row, i) => {
        row.sort((a, b) => a.x - b.x);
        let text = '';
        row.forEach((p, k) => {
          const last = row[k - 1];
          const gap = last ? p.x - (last.x + last.w) : 0;
          text += (last && gap > p.h * 0.15 ? (gap > p.h * 1.5 ? '\t' : ' ') : '') + p.text;
        });
        const edge = (i === 0 && row[0].y > height * 0.9) || (i === rows.length - 1 && row[0].y < height * 0.1);
        if (edge && /^\s*[-–—]?\s*\d+\s*[-–—]?\s*$/.test(text)) return; // page number
        if (prev && prev.y - row[0].y > Math.max(prev.h, row[0].h) * 2.2) lines.push({ text: '' });
        lines.push({ text: text.replace(/\u00a0/g, ' '), fmt: row.every((p) => p.bold) ? ['b'] : [] });
        prev = row[0];
      });
      page.cleanup();
    }
    // No text layer: a scan. Recognise the page pictures instead.
    if (!lines.length && desktop()?.ocr) {
      for (let n = 1; n <= pdf.numPages; n += 1) {
        putKept(OCR_PROGRESS, `${n}/${pdf.numPages}`);
        const page = await pdf.getPage(n);
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: Math.min(4, 2600 / Math.max(base.width, base.height)) });
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        await page.render({ canvasContext: canvas.getContext('2d')!, viewport }).promise;
        const text = wordsToText(await ocrCanvas(canvas, currentOcrLangs()), false);
        if (text) text.split('\n').forEach((line) => lines.push({ text: line }));
        page.cleanup();
      }
    }
  } finally {
    putKept(OCR_PROGRESS, '');
    await pdf.destroy();
  }
  if (!lines.length) throw new Error('scanned-pdf');
  return { lines };
};
