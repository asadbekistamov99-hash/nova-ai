import { strFromU8, unzipSync } from 'fflate';
import { readDocx } from '../modules/test/docx';
import { decodeText, loadSource } from '../modules/test/importFile';

export const DOCUMENT_ACCEPT = '.pdf,.docx,.doc,.xlsx,.pptx,.txt,.csv,.md';

const parse = (xml: string) => new DOMParser().parseFromString(xml, 'application/xml');
const tags = (root: Document | Element, name: string) => Array.from(root.getElementsByTagNameNS('*', name));
const number = (path: string) => Number(/(\d+)\.xml$/.exec(path)?.[1] ?? 0);

const readXlsx = (zip: Record<string, Uint8Array>): string => {
  const xml = (path: string) => (zip[path] ? parse(strFromU8(zip[path])) : null);
  const strings = tags(xml('xl/sharedStrings.xml') ?? parse('<a/>'), 'si').map((si) =>
    tags(si, 't').filter((n) => n.parentElement?.localName !== 'rPh').map((n) => n.textContent).join(''),
  );
  const names = tags(xml('xl/workbook.xml') ?? parse('<a/>'), 'sheet').map((s) => s.getAttribute('name') ?? '');
  const sheets = Object.keys(zip).filter((p) => /^xl\/worksheets\/sheet\d+\.xml$/.test(p)).sort((a, b) => number(a) - number(b));
  return sheets
    .map((path, i) => {
      const rows = tags(xml(path)!, 'row').map((row) => {
        const cells: string[] = [];
        tags(row, 'c').forEach((c) => {
          const letters = /^[A-Z]+/.exec(c.getAttribute('r') ?? '')?.[0];
          const col = letters ? [...letters].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1 : cells.length;
          const raw = tags(c, 'v')[0]?.textContent ?? tags(c, 't').map((n) => n.textContent).join('');
          cells[col] = c.getAttribute('t') === 's' ? strings[Number(raw)] ?? '' : raw;
        });
        return Array.from(cells, (v) => v ?? '').join(' | ');
      }).filter((r) => r.replace(/[|\s]/g, ''));
      return rows.length ? `[${names[i] || `Sheet ${i + 1}`}]\n${rows.join('\n')}` : '';
    })
    .filter(Boolean).join('\n\n');
};

const readPptx = (zip: Record<string, Uint8Array>): string =>
  Object.keys(zip)
    .filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p))
    .sort((a, b) => number(a) - number(b))
    .map((p, i) => {
      const lines = tags(parse(strFromU8(zip[p])), 'p').map((n) => tags(n, 't').map((x) => x.textContent).join('')).filter(Boolean);
      return `[${i + 1}]\n${lines.join('\n')}`;
    })
    .join('\n\n');

/** Plain text of a document. Error messages are codes with a translation under test.errors.* */
export const readDocumentText = async (file: File): Promise<string> => {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const bytes = new Uint8Array(await file.arrayBuffer());
  let text: string;
  if (['csv', 'md', 'txt'].includes(ext)) text = decodeText(bytes);
  else if (['xlsx', 'pptx', 'docx'].includes(ext)) {
    try {
      if (ext === 'docx') text = readDocx(bytes, true).lines.map((l) => l.text).join('\n');
      else text = (ext === 'xlsx' ? readXlsx : readPptx)(unzipSync(bytes));
    } catch {
      throw new Error('broken');
    }
  } else text = (await loadSource(file)).lines.map((l) => l.text).join('\n');
  text = text.replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim();
  if (!text) throw new Error('no-text');
  return text;
};

/** About 50 000 tokens, which every supported cloud model accepts. */
export const MAX_CHARS = 150_000;
