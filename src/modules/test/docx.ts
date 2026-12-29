import { strFromU8, unzipSync } from 'fflate';
import { Cell, parseTable } from './parser';
import { Question, SourceDoc, SourceLine } from './types';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

const IMAGE_TYPES: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
  bmp: 'image/bmp', webp: 'image/webp', svg: 'image/svg+xml',
};

export const toDataUrl = (bytes: Uint8Array, name: string): string | null => {
  const type = IMAGE_TYPES[name.split('.').pop()?.toLowerCase() ?? ''];
  if (!type) return null;
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return `data:${type};base64,${btoa(bin)}`;
};

const kid = (el: Element | null | undefined, name: string): Element | undefined =>
  el ? Array.from(el.children).find((c) => c.localName === name) : undefined;
const kids = (el: Element, name: string) => Array.from(el.children).filter((c) => c.localName === name);
const val = (el: Element | undefined) => el?.getAttributeNS(W, 'val') ?? undefined;
const isOn = (el: Element | undefined) => !!el && !['0', 'false', 'none', 'off'].includes(val(el) ?? '1');

interface Level { fmt: string; text: string; start: number }

const RU_LETTERS = 'абвгдежзиклмнопрстуфхцчшщэюя';
const formatNumber = (n: number, fmt: string): string => {
  const alpha = (set: string) => set[(n - 1) % set.length] ?? String(n);
  switch (fmt) {
    case 'lowerLetter': return alpha('abcdefghijklmnopqrstuvwxyz');
    case 'upperLetter': return alpha('ABCDEFGHIJKLMNOPQRSTUVWXYZ');
    case 'russianLower': return alpha(RU_LETTERS);
    case 'russianUpper': return alpha(RU_LETTERS.toUpperCase());
    default: return String(n);
  }
};

/** Rebuilds the "1." / "A)" labels that Word stores outside the paragraph text. */
class Numbering {
  private nums = new Map<string, { abs: string; overrides: Map<number, number> }>();
  private levels = new Map<string, Map<number, Level>>();
  private counters = new Map<string, number[]>();
  private started = new Set<string>();

  constructor(xml: Document | null) {
    if (!xml) return;
    for (const a of Array.from(xml.getElementsByTagNameNS(W, 'abstractNum'))) {
      const map = new Map<number, Level>();
      kids(a, 'lvl').forEach((l) =>
        map.set(Number(l.getAttributeNS(W, 'ilvl')), {
          fmt: val(kid(l, 'numFmt')) ?? 'decimal',
          text: val(kid(l, 'lvlText')) ?? '',
          start: Number(val(kid(l, 'start')) ?? 1),
        }),
      );
      this.levels.set(a.getAttributeNS(W, 'abstractNumId') ?? '', map);
    }
    for (const n of Array.from(xml.getElementsByTagNameNS(W, 'num'))) {
      const overrides = new Map<number, number>();
      kids(n, 'lvlOverride').forEach((o) => {
        const s = val(kid(o, 'startOverride'));
        if (s !== undefined) overrides.set(Number(o.getAttributeNS(W, 'ilvl')), Number(s));
      });
      this.nums.set(n.getAttributeNS(W, 'numId') ?? '', { abs: val(kid(n, 'abstractNumId')) ?? '', overrides });
    }
  }

  label(numId: string, ilvl: number): string {
    const num = this.nums.get(numId);
    const levels = num && this.levels.get(num.abs);
    const level = levels?.get(ilvl);
    if (!num || !levels || !level) return '';
    const counters = this.counters.get(num.abs) ?? [];
    this.counters.set(num.abs, counters);
    if (!this.started.has(numId)) {
      this.started.add(numId);
      num.overrides.forEach((s, l) => (counters[l] = s - 1));
    }
    counters[ilvl] = (counters[ilvl] ?? level.start - 1) + 1;
    for (let l = ilvl + 1; l < 9; l += 1) delete counters[l];
    if (level.fmt === 'bullet' || level.fmt === 'none') return '';
    return level.text.replace(/%(\d)/g, (_, d) => {
      const l = Number(d) - 1;
      const lv = levels.get(l);
      return formatNumber(counters[l] ?? lv?.start ?? 1, lv?.fmt ?? 'decimal');
    });
  }
}

const SUP: Record<string, string> = Object.fromEntries([...'0123456789+-=()n'].map((c, i) => [c, [...'⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿ'][i]]));
const SUB: Record<string, string> = Object.fromEntries([...'0123456789+-=()'].map((c, i) => [c, [...'₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎'][i]]));
const script = (text: string, map: Record<string, string>, sign: string) =>
  !text.trim() ? text : [...text].every((c) => map[c]) ? [...text].map((c) => map[c]).join('') : `${sign}(${text})`;

/** Linear text for Word equations: (a)/(b), x², √(x). */
const mathText = (el: Element): string => {
  const part = (name: string) => {
    const k = kid(el, name);
    return k ? Array.from(k.children).map(mathText).join('') : '';
  };
  const wrap = (s: string) => (s.length > 1 ? `(${s})` : s);
  switch (el.localName) {
    case 't': return el.textContent ?? '';
    case 'f': return `${wrap(part('num'))}/${wrap(part('den'))}`;
    case 'sSup': return part('e') + script(part('sup'), SUP, '^');
    case 'sSub': return part('e') + script(part('sub'), SUB, '_');
    case 'sSubSup': return part('e') + script(part('sub'), SUB, '_') + script(part('sup'), SUP, '^');
    case 'rad': return `${script(part('deg'), SUP, '^')}√${wrap(part('e'))}`;
    case 'd': return `(${kids(el, 'e').map((e) => Array.from(e.children).map(mathText).join('')).join(', ')})`;
    case 'nary': {
      const chr = kid(kid(el, 'naryPr'), 'chr');
      const sign = Array.from(chr?.attributes ?? []).find((a) => a.localName === 'val')?.value ?? '∫';
      return `${sign}${script(part('sub'), SUB, '_')}${script(part('sup'), SUP, '^')}${part('e')}`;
    }
    default: return Array.from(el.children).map(mathText).join('');
  }
};

export const readDocx = (bytes: Uint8Array, tablesAsText = false): SourceDoc => {
  const zip = unzipSync(bytes);
  const xml = (path: string): Document | null =>
    zip[path] ? new DOMParser().parseFromString(strFromU8(zip[path]), 'application/xml') : null;
  const docPath = zip['word/document.xml']
    ? 'word/document.xml'
    : Object.keys(zip).find((p) => /^word\/document\d*\.xml$/.test(p));
  const body = docPath ? xml(docPath)?.getElementsByTagNameNS(W, 'body')[0] : undefined;
  if (!docPath || !body) throw new Error('not-docx');

  const numbering = new Numbering(xml('word/numbering.xml'));
  const rels = new Map<string, string>();
  const relXml = xml(docPath.replace('word/', 'word/_rels/') + '.rels');
  Array.from(relXml?.getElementsByTagName('Relationship') ?? []).forEach((r) =>
    rels.set(r.getAttribute('Id') ?? '', (r.getAttribute('Target') ?? '').replace(/^\/?(?:word\/)?/, 'word/')),
  );

  const styles = new Map<string, { base?: string; pPr?: Element; rPr?: Element }>();
  Array.from(xml('word/styles.xml')?.getElementsByTagNameNS(W, 'style') ?? []).forEach((s) =>
    styles.set(s.getAttributeNS(W, 'styleId') ?? '', {
      base: val(kid(s, 'basedOn')), pPr: kid(s, 'pPr'), rPr: kid(s, 'rPr'),
    }),
  );
  /** Looks a property up in the element itself, then along its style chain. */
  const inherited = (own: Element | undefined, style: string | undefined, kind: 'pPr' | 'rPr', name: string) => {
    let found = kid(own, name);
    for (let s = style, i = 0; !found && s && i < 10; i += 1) {
      found = kid(styles.get(s)?.[kind], name);
      s = styles.get(s)?.base;
    }
    return found;
  };

  let skippedImages = 0;
  const readImage = (id: string | null): string | null => {
    const path = id ? rels.get(id) : undefined;
    if (!path || !zip[path]) return null;
    const url = toDataUrl(zip[path], path);
    if (!url) skippedImages += 1;
    return url;
  };

  const readParagraph = (p: Element): SourceLine[] => {
    const pPr = kid(p, 'pPr');
    const pStyle = val(kid(pPr, 'pStyle'));
    const out: Array<{ text: string; fmts: string[][]; images: string[] }> = [{ text: '', fmts: [], images: [] }];
    const cur = () => out[out.length - 1];

    const readRun = (run: Element) => {
      const rPr = kid(run, 'rPr');
      const rStyle = val(kid(rPr, 'rStyle'));
      const prop = (n: string) => inherited(rPr, rStyle, 'rPr', n) ?? inherited(undefined, pStyle, 'rPr', n);
      if (isOn(prop('vanish'))) return;
      const fmt: string[] = [];
      const shade = prop('shd')?.getAttributeNS(W, 'fill')?.toUpperCase();
      if (isOn(prop('highlight')) || (shade && !['AUTO', 'FFFFFF'].includes(shade))) fmt.push('hl');
      const color = val(prop('color'))?.toUpperCase();
      if (color && !['AUTO', '000000'].includes(color)) fmt.push(`c:${color}`);
      if (isOn(prop('b'))) fmt.push('b');
      if (isOn(prop('u'))) fmt.push('u');
      if (isOn(prop('i'))) fmt.push('i');
      const vert = val(prop('vertAlign'));
      const add = (raw: string) => {
        const text = vert === 'superscript' ? script(raw, SUP, '^') : vert === 'subscript' ? script(raw, SUB, '_') : raw;
        cur().text += text;
        if (text.trim()) cur().fmts.push(fmt);
      };
      for (const c of Array.from(run.children)) {
        if (c.localName === 't') add(c.textContent ?? '');
        else if (c.localName === 'tab') cur().text += '\t';
        else if (c.localName === 'noBreakHyphen') add('-');
        else if (c.localName === 'sym') {
          const code = parseInt(c.getAttributeNS(W, 'char') ?? '', 16);
          if (code && code < 0xf000) add(String.fromCharCode(code));
        } else if (c.localName === 'br' || c.localName === 'cr') out.push({ text: '', fmts: [], images: [] });
        else if (['drawing', 'pict', 'object', 'AlternateContent'].includes(c.localName)) readPicture(c);
      }
    };

    const readPicture = (el: Element) => {
      const root = el.localName === 'AlternateContent' ? kid(el, 'Choice') ?? el : el;
      for (const n of Array.from(root.getElementsByTagName('*'))) {
        if (n.localName !== 'blip' && n.localName !== 'imagedata') continue;
        const url = readImage(n.getAttributeNS(R, 'embed') ?? n.getAttributeNS(R, 'id'));
        if (url) cur().images.push(url);
      }
    };

    const walk = (el: Element) => {
      for (const c of Array.from(el.children)) {
        if (c.localName === 'r') readRun(c);
        else if (c.localName === 'oMath' || c.localName === 'oMathPara') cur().text += mathText(c);
        else if (['hyperlink', 'ins', 'smartTag', 'sdt', 'sdtContent', 'fldSimple'].includes(c.localName)) walk(c);
      }
    };
    walk(p);

    const numPr = inherited(pPr, pStyle, 'pPr', 'numPr');
    const numId = val(kid(numPr, 'numId'));
    if (numId && numId !== '0' && (out[0].text.trim() || out[0].images.length)) {
      const label = numbering.label(numId, Number(val(kid(numPr, 'ilvl')) ?? 0));
      if (label) out[0].text = `${label} ${out[0].text}`;
    }
    return out.map((l) => ({
      text: l.text.replace(/\u00a0/g, ' '),
      images: l.images,
      fmt: l.fmts.length ? l.fmts.reduce((a, b) => a.filter((f) => b.includes(f))) : [],
    }));
  };

  const lines: SourceLine[] = [];
  const questions: Question[] = [];

  const blocks = (el: Element, sink: SourceLine[]) => {
    for (const c of Array.from(el.children)) {
      if (c.localName === 'p') sink.push(...readParagraph(c));
      else if (c.localName === 'sdt' || c.localName === 'sdtContent') blocks(c, sink);
      else if (c.localName === 'tbl') {
        const rows = kids(c, 'tr').map((tr) =>
          kids(tr, 'tc').map((tc) => {
            const cell: SourceLine[] = [];
            blocks(tc, cell);
            return cell;
          }),
        );
        if (tablesAsText) {
          rows.forEach((r) =>
            sink.push({ text: r.map((cell) => cell.map((l) => l.text.trim()).filter(Boolean).join(' ')).join(' | ') }),
          );
          continue;
        }
        const found = parseTable(
          rows.map((r) =>
            r.map((cell): Cell => ({
              text: cell.map((l) => l.text.trim()).filter(Boolean).join('\n'),
              images: cell.flatMap((l) => l.images ?? []),
            })),
          ),
        );
        if (found) questions.push(...found);
        else rows.forEach((r) => r.forEach((cell) => sink.push(...cell)));
      }
    }
  };
  blocks(body, lines);
  return { lines, questions, skippedImages };
};
