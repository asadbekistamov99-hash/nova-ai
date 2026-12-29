import path from 'path';
import fs from 'fs';
import os from 'os';
import { createWorker, OEM, Worker } from 'tesseract.js';

export type OcrLang = 'uzb' | 'uzb_cyrl' | 'rus' | 'eng';
const LANGS: OcrLang[] = ['uzb', 'uzb_cyrl', 'rus', 'eng'];

export interface OcrWord { text: string; x0: number; x1: number; h: number }
/** Words of one line, left to right; an empty list separates paragraphs. */
export type OcrLines = OcrWord[][];

/** Files that worker threads and WASM read must live outside app.asar. */
const unpacked = (p: string) => p.replace(/app\.asar(?=[\\/])/, 'app.asar.unpacked');

let langDir: string | null = null;
/** Tesseract wants all languages in one folder, while each npm package has its own. */
const languageFolder = (): string => {
  if (langDir) return langDir;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-ocr-'));
  for (const l of LANGS) {
    const from = path.join(path.dirname(require.resolve(`@tesseract.js-data/${l}/package.json`)), '4.0.0_best_int', `${l}.traineddata.gz`);
    fs.writeFileSync(path.join(dir, `${l}.traineddata.gz`), fs.readFileSync(unpacked(from)));
  }
  return (langDir = dir);
};

let current: { key: string; worker: Promise<Worker> } | null = null;
let queue: Promise<unknown> = Promise.resolve();

const workerFor = async (langs: OcrLang[]): Promise<Worker> => {
  const key = langs.join('+');
  if (current?.key !== key) {
    const old = current;
    current = {
      key,
      worker: createWorker(langs, OEM.LSTM_ONLY, {
        langPath: languageFolder(),
        cacheMethod: 'none',
        workerPath: unpacked(path.join(path.dirname(require.resolve('tesseract.js/package.json')), 'src', 'worker-script', 'node', 'index.js')),
      }),
    };
    old?.worker.then((w) => w.terminate()).catch(() => undefined);
  }
  try {
    return await current!.worker;
  } catch (e) {
    current = null;
    throw e;
  }
};

export const recognise = (image: Buffer, langs: string[]): Promise<OcrLines> => {
  const wanted = LANGS.filter((l) => langs.includes(l));
  const job = queue.then(async () => {
    const worker = await workerFor(wanted.length ? wanted : ['uzb', 'eng']);
    const { data } = await worker.recognize(image, {}, { blocks: true, text: false });
    const lines: OcrLines = [];
    (data.blocks ?? []).forEach((b) =>
      b.paragraphs.forEach((p) => {
        if (lines.length) lines.push([]);
        p.lines.forEach((l) =>
          lines.push(l.words.filter((w) => w.text.trim()).map((w) => ({ text: w.text, x0: w.bbox.x0, x1: w.bbox.x1, h: w.bbox.y1 - w.bbox.y0 }))),
        );
      }),
    );
    return lines;
  });
  queue = job.catch(() => undefined); // one page at a time
  return job;
};

export const disposeOcr = () => {
  current?.worker.then((w) => w.terminate()).catch(() => undefined);
  if (langDir) fs.rmSync(langDir, { recursive: true, force: true });
  current = null;
  langDir = null;
};
