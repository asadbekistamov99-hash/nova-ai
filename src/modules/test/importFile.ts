import { strFromU8, unzipSync } from 'fflate';
import { readDocx, toDataUrl } from './docx';
import { parseDoc, textToDoc } from './parser';
import { readPdf } from './pdf';
import { Question, SourceDoc, uid } from './types';

export const ACCEPT = '.docx,.doc,.pdf,.txt,.qst,.qsz,.json';

export interface ImportResult {
  title: string;
  questions: Question[];
  skippedImages: number;
}

/** Old test files are often in Windows-1251 rather than UTF-8. */
export const decodeText = (b: Uint8Array): string => {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(b);
  } catch {
    return new TextDecoder('windows-1251').decode(b);
  }
};

const readJson = (text: string): Question[] => {
  const data = JSON.parse(text);
  const list = Array.isArray(data) ? data : data?.questions;
  if (!Array.isArray(list)) throw new Error('no-questions');
  const images = (v: any): string[] =>
    Array.isArray(v) ? v.filter((s) => typeof s === 'string' && s.startsWith('data:image/')) : [];
  return list
    .filter((q: any) => q && typeof q.text === 'string' && Array.isArray(q.options))
    .map((q: any) => ({
      id: uid(),
      kind: q.kind === 'input' ? 'input' : 'choice',
      text: q.text,
      images: images(q.images),
      explanation: typeof q.explanation === 'string' ? q.explanation : undefined,
      options: q.options.map((o: any) => ({
        id: uid(), text: String(o?.text ?? ''), correct: !!o?.correct, images: images(o?.images),
      })),
    }));
};

/** .qsz: a zip archive with a .qst file and the pictures its text mentions by name. */
const readQsz = (bytes: Uint8Array): SourceDoc => {
  const zip = unzipSync(bytes);
  const main = Object.keys(zip).find((n) => /\.(qst|txt)$/i.test(n));
  if (!main) throw new Error('no-questions');
  const doc = textToDoc(decodeText(zip[main]));
  const pictures = Object.keys(zip).flatMap((n) => {
    const url = toDataUrl(zip[n], n);
    return url ? [{ name: n.split('/').pop() ?? n, url }] : [];
  });
  doc.lines.forEach((l) =>
    pictures.forEach(({ name, url }) => {
      if (l.text.includes(name)) {
        l.images = [...(l.images ?? []), url];
        l.text = l.text.replace(name, '').replace(/\[\s*\]|<\s*>|\{\s*\}/g, '');
      }
    }),
  );
  return doc;
};

const startsWith = (b: Uint8Array, sig: number[]) => sig.every((v, i) => b[i] === v);

/** Reads a file into lines. Trusts the content over the extension: many ".doc" files are really .docx. */
export const loadSource = async (file: File): Promise<SourceDoc> => {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const isZip = startsWith(bytes, [0x50, 0x4b]);
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46])) return readPdf(bytes);
  if (isZip && ext === 'qsz') return readQsz(bytes);
  if (isZip) return readDocx(bytes);
  if (startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0])) {
    const api = (window as any).electronAPI;
    if (!api?.readDoc) throw new Error('doc-desktop-only');
    return textToDoc(await api.readDoc(bytes));
  }
  if (['txt', 'qst'].includes(ext) && !startsWith(bytes, [0x7b, 0x5c, 0x72, 0x74, 0x66])) {
    return textToDoc(decodeText(bytes));
  }
  throw new Error('unsupported');
};

/** Error messages are codes with a translation under test.errors.* */
export const importFile = async (file: File): Promise<ImportResult> => {
  const title = file.name.replace(/\.[^.]+$/, '');
  let questions: Question[];
  let skippedImages = 0;
  if (/\.json$/i.test(file.name)) {
    try {
      questions = readJson(decodeText(new Uint8Array(await file.arrayBuffer())));
    } catch {
      throw new Error('no-questions');
    }
  } else {
    const doc = await loadSource(file);
    questions = parseDoc(doc);
    skippedImages = doc.skippedImages ?? 0;
  }
  if (!questions.length) throw new Error('no-questions');
  return { title, questions, skippedImages };
};
