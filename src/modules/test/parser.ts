import { Option, Question, SourceDoc, SourceLine, uid } from './types';

interface DraftOption {
  text: string;
  correct: boolean;
  letter?: string;
  fmt: string[][];
  images: string[];
}
interface Draft {
  num?: number;
  text: string;
  images: string[];
  options: DraftOption[];
  explanation?: string;
}

const BLANK = /^\s*$/;
const HEMIS_Q = /^\s*\+{3,}\s*$/;
const HEMIS_O = /^\s*={3,}\s*$/;
const EXPLANATION = /^\s*(?:izoh|tushuntirish|изоҳ|пояснение|комментарий|объяснение|explanation)\s*[:：]\s*/i;
const ANSWER_LINE =
  /^\s*(?:(?:to['‘’ʻʼ`]?g['‘’ʻʼ`]?ri\s+)?javob(?:i|lar|lari)?|(?:тўғри\s+)?жавоб(?:и|лар)?|(?:правильный\s+)?ответ|(?:correct\s+)?answer)\s*[:：.\-–—]?\s*([A-ZА-ЯЁ](?:\s*[,;]?\s*[A-ZА-ЯЁ])*)\s*[.)]?\s*$/i;
const KEY_HEADER =
  /^\s*(?:to['‘’ʻʼ`]?g['‘’ʻʼ`]?ri\s+)?(?:javoblar(?:i)?|javob(?:lar)?\s+kalit\S*|(?:test\s+)?kalit(?:i|lar|lari)?|жавоблар|калит\S*|ключ\S*|(?:правильные\s+)?ответы|answers?|answer\s+key)\s*[:：]?\s*/i;
const QUESTION_NUM =
  /^\s*(?:(?:savol|савол|вопрос|question)\s*№?\s*(\d{1,4})\s*[.):\-–—]?|№?\s*(\d{1,4})\s*[-–—]?\s*(?:savol|савол|вопрос)\s*[.):]?|№?\s*(\d{1,4})\s*[.)](?!\d))\s*/i;
const OPTION_MARK = /^\s*([*+#✓✔√]?)\s*\(?([A-Za-zА-Яа-яЁё])\s*[).:]\s*/;

// Letters accepted at each option position: Latin, Russian order and look-alikes.
const LETTERS = ['AА', 'BВБ', 'CСВ', 'DДГ', 'EЕДГ', 'FФЕД', 'GЖГЕ', 'HЗЖ', 'IИЗ', 'JЙИК'];
const RU = 'АБВГДЕЖЗИК';
const LAT = 'ABCDEFGHIJ';
const LOOKALIKE: Record<string, string> = { А: 'A', В: 'B', С: 'C', Е: 'E', Д: 'D' };
const norm = (letter: string) => {
  const up = letter.toUpperCase();
  return LOOKALIKE[up] ?? up;
};

const emptyDraft = (text = '', num?: number): Draft => ({ text, num, images: [], options: [] });
const append = (a: string, b: string) => (a ? (b ? `${a}\n${b}` : a) : b);

const addOption = (d: Draft, text: string, correct: boolean, line: SourceLine, letter?: string) => {
  d.options.push({ text, correct, letter, fmt: [line.fmt ?? []], images: [...(line.images ?? [])] });
};

const addContinuation = (d: Draft, line: SourceLine) => {
  const last = d.options[d.options.length - 1];
  const target = last ?? d;
  target.text = append(target.text, line.text.trim());
  target.images.push(...(line.images ?? []));
  if (last && line.text.trim()) last.fmt.push(line.fmt ?? []);
};

/** "*", "(+)" or "(to'g'ri)" at the end of an option also marks it as correct. */
const stripTrailingMark = (o: DraftOption) => {
  const re = /\s*(?:\*+|\(\s*(?:\+|to['‘’ʻʼ`]?g['‘’ʻʼ`]?ri|тўғри|правильн\S*|верно|correct)\s*\)|[✓✔√])\s*$/i;
  if (re.test(o.text)) {
    o.text = o.text.replace(re, '');
    o.correct = true;
  }
};

/** With no explicit mark, an option that is formatted differently from the others is the answer. */
const applyFormatting = (d: Draft) => {
  if (d.options.length < 2 || d.options.some((o) => o.correct)) return;
  const flags = d.options.map((o) => o.fmt.reduce((a, b) => a.filter((f) => b.includes(f))));
  const seen = [...new Set(flags.flat())];
  for (const kind of ['hl', 'c:', 'b', 'u', 'i']) {
    const candidates = seen
      .filter((f) => (kind === 'c:' ? f.startsWith('c:') : f === kind))
      .map((f) => flags.map((own) => own.includes(f)))
      .filter((hits) => {
        const n = hits.filter(Boolean).length;
        return n > 0 && n <= d.options.length / 2;
      });
    if (candidates.length === 1) {
      d.options.forEach((o, i) => (o.correct = candidates[0][i]));
      return;
    }
  }
};

const applyLetters = (d: Draft, letters: string[]) => {
  const hits = letters.map((raw) => {
    const direct = d.options.findIndex((o) => o.letter && norm(o.letter) === norm(raw));
    if (direct >= 0) return direct;
    const up = raw.toUpperCase();
    return LAT.includes(up) ? LAT.indexOf(up) : RU.indexOf(up);
  });
  if (hits.some((i) => i < 0 || i >= d.options.length)) return;
  d.options.forEach((o, i) => (o.correct = hits.includes(i)));
};

const finish = (drafts: Draft[], allowInput: boolean): Question[] => {
  const out: Question[] = [];
  for (const d of drafts) {
    d.options.forEach(stripTrailingMark);
    applyFormatting(d);
    const options: Option[] = d.options
      .map((o) => ({
        id: uid(),
        text: o.text.trim(),
        correct: o.correct,
        ...(o.images.length ? { images: o.images } : {}),
      }))
      .filter((o) => o.text || o.images);
    const text = d.text.trim();
    if (!text && !d.images.length) continue;
    const isInput = allowInput && options.length > 0 && options.every((o) => o.correct && o.text);
    if (options.length < 2 && !isInput) continue;
    out.push({
      id: uid(),
      kind: isInput && options.length === 1 ? 'input' : 'choice',
      text,
      options,
      ...(d.images.length ? { images: d.images } : {}),
      ...(d.explanation ? { explanation: d.explanation.trim() } : {}),
    });
  }
  return out;
};

// ---------------------------------------------------------------- "++++ / ==== / #"
const parseHemis = (lines: SourceLine[]): Question[] => {
  const drafts: Draft[] = [];
  let d: Draft | null = null;
  let expectOption = false;
  for (const line of lines) {
    if (HEMIS_Q.test(line.text)) {
      d = null;
      expectOption = false;
    } else if (HEMIS_O.test(line.text)) {
      expectOption = true;
    } else if (BLANK.test(line.text) && !line.images?.length) {
      continue;
    } else if (expectOption && d) {
      const m = /^\s*#\s*/.exec(line.text);
      addOption(d, m ? line.text.slice(m[0].length) : line.text, !!m, line);
      expectOption = false;
    } else if (d) {
      addContinuation(d, line);
    } else {
      d = emptyDraft(line.text.replace(/^\s*\d{1,4}\s*[.)](?!\d)\s*/, ''));
      d.images.push(...(line.images ?? []));
      drafts.push(d);
    }
  }
  return finish(drafts, false);
};

// ---------------------------------------------------------------- "? / + / -"
const parsePlusMinus = (lines: SourceLine[]): Question[] => {
  const hasQuestionMark = lines.some((l) => /^\s*\?\s*\S/.test(l.text));
  const drafts: Draft[] = [];
  let d: Draft | null = null;
  let inExplanation = false;
  let blankBefore = false;
  for (const line of lines) {
    const text = line.text.trim();
    if (!text && !line.images?.length) {
      blankBefore = true;
      continue;
    }
    const mark = /^([?+\-–—−])\s*/.exec(text);
    if (mark && mark[1] === '?') {
      d = emptyDraft(text.slice(mark[0].length));
      d.images.push(...(line.images ?? []));
      drafts.push(d);
      inExplanation = false;
    } else if (mark && d) {
      addOption(d, text.slice(mark[0].length), mark[1] === '+', line);
      inExplanation = false;
    } else if (d && EXPLANATION.test(text)) {
      d.explanation = text.replace(EXPLANATION, '');
      inExplanation = true;
    } else {
      const startsNew = !d || (!hasQuestionMark && (d.options.length > 0 || (inExplanation && blankBefore)));
      if (startsNew) {
        if (hasQuestionMark) continue; // title or preamble before the first question
        d = emptyDraft(text.replace(QUESTION_NUM, ''));
        d.images.push(...(line.images ?? []));
        drafts.push(d);
        inExplanation = false;
      } else if (inExplanation && d) {
        d.explanation = append(d.explanation ?? '', text);
      } else if (d) {
        addContinuation(d, { ...line, text });
      }
    }
    blankBefore = false;
  }
  return finish(drafts, true);
};

// ---------------------------------------------------------------- "1. … A) … B) …"
/** Splits "A) x  B) y  C) z" written on one line into one line per option. */
const splitInlineOptions = (line: SourceLine): SourceLine[] => {
  const re = /(^|\s)([*+#✓✔√]?\s*\(?[A-Za-zА-Яа-я]\s*[).](?!\S*[).]\S))\s*/g;
  const cuts: number[] = [];
  let pos = -1;
  for (let m = re.exec(line.text); m; m = re.exec(line.text)) {
    const at = m.index + m[1].length;
    const letter = OPTION_MARK.exec(line.text.slice(at))?.[2].toUpperCase();
    if (!letter) continue;
    if (pos < 0) {
      const start = at === 0 ? LETTERS.findIndex((s) => s.includes(letter)) : LETTERS[0].includes(letter) ? 0 : -1;
      if (start < 0) continue;
      pos = start;
      cuts.push(at);
    } else if (LETTERS[pos + 1]?.includes(letter)) {
      pos += 1;
      cuts.push(at);
    }
  }
  // One marker inside a sentence ("… vitamin A. …") is not a list of options.
  if (cuts.length < 2) return [line];
  const parts = cuts.map((c, i) => line.text.slice(c, cuts[i + 1]));
  if (cuts[0] > 0) parts.unshift(line.text.slice(0, cuts[0]));
  return parts.map((text, i) => ({ text, fmt: line.fmt, images: i === 0 ? line.images : undefined }));
};

/** Reads "1-A 2) B 3. C …" pairs; null unless the line consists of such pairs only. */
const readKey = (text: string): Array<[number, string[]]> | null => {
  const body = text.replace(KEY_HEADER, '').trim();
  if (!body) return null;
  const re = /(\d{1,4})\s*[-–—.):=\s]\s*([A-Za-zА-Яа-я](?:\s*,\s*[A-Za-zА-Яа-я](?![a-zа-я]))*)(?![A-Za-zА-Яа-я'‘’])\s*[.;,|)]*\s*/gy;
  const pairs: Array<[number, string[]]> = [];
  let end = 0;
  for (let m = re.exec(body); m; m = re.exec(body)) {
    pairs.push([Number(m[1]), m[2].split(/\s*,\s*/)]);
    end = re.lastIndex;
  }
  return pairs.length && end >= body.length ? pairs : null;
};

const parseLettered = (source: SourceLine[]): Question[] => {
  // The key may be broken across lines anywhere, even between number and letter.
  let lines = source;
  const key = new Map<number, string[]>();
  let header = -1;
  source.forEach((l, i) => {
    const m = KEY_HEADER.exec(l.text);
    if (m && !ANSWER_LINE.test(l.text) && (m[0].length >= l.text.trim().length || readKey(l.text))) header = i;
  });
  if (header >= 0) {
    const pairs = readKey(source.slice(header).map((l) => l.text).join(' '));
    if (pairs) {
      pairs.forEach(([n, letters]) => key.set(n, letters));
      lines = source.slice(0, header);
    }
  }
  if (!key.size) {
    // A key without a header at the very end of the document.
    let start = source.length;
    while (start > 0 && (BLANK.test(source[start - 1].text) || readKey(source[start - 1].text))) start -= 1;
    const pairs = readKey(source.slice(start).map((l) => l.text).join(' '));
    if (pairs && pairs.length >= 2) {
      pairs.forEach(([n, letters]) => key.set(n, letters));
      lines = source.slice(0, start);
    }
  }

  const items = lines.flatMap(splitInlineOptions);
  const isFirstOption = (text: string) => {
    const m = OPTION_MARK.exec(text);
    return !!m && LETTERS[0].includes(m[2].toUpperCase());
  };
  const numbered = items.filter((l) => QUESTION_NUM.test(l.text)).length;
  const groups = items.filter((l) => isFirstOption(l.text)).length;
  const useNumbers = numbered > 0 && numbered >= groups / 2;

  const drafts: Draft[] = [];
  let d: Draft | null = null;
  let inExplanation = false;
  let blankBefore = false;
  const start = (line: SourceLine, text: string, num?: number) => {
    d = emptyDraft(text, num);
    d.images.push(...(line.images ?? []));
    drafts.push(d);
    inExplanation = false;
  };

  items.forEach((line, i) => {
    const text = line.text.trim();
    if (!text && !line.images?.length) {
      blankBefore = true;
      return;
    }
    const cur = d as Draft | null;
    const opt = OPTION_MARK.exec(text);
    const letter = opt?.[2].toUpperCase();
    const answer = ANSWER_LINE.exec(text);
    const num = QUESTION_NUM.exec(text);
    const number = num ? Number(num[1] ?? num[2] ?? num[3]) : undefined;

    if (cur && opt && letter && LETTERS[cur.options.length]?.includes(letter)) {
      addOption(cur, text.slice(opt[0].length), !!opt[1], line, letter);
      inExplanation = false;
    } else if (cur && cur.options.length > 0 && answer) {
      applyLetters(cur, answer[1].match(/[A-ZА-ЯЁ]/gi) ?? []);
    } else if (cur && EXPLANATION.test(text)) {
      cur.explanation = text.replace(EXPLANATION, '');
      inExplanation = true;
    } else if (
      num &&
      (!cur || cur.options.length > 0 || cur.num === undefined || number === cur.num + 1)
    ) {
      start(line, text.slice(num[0].length), number);
    } else if (
      !useNumbers &&
      (!cur ||
        (cur.options.length >= 2 &&
          (blankBefore ||
            isFirstOption(
              items.slice(i + 1).find((l) => OPTION_MARK.test(l.text))?.text ?? '',
            ))))
    ) {
      start(line, text);
    } else if (cur && inExplanation) {
      cur.explanation = append(cur.explanation ?? '', text);
    } else if (cur) {
      addContinuation(cur, line);
    }
    blankBefore = false;
  });

  drafts.forEach((q, i) => {
    const letters = key.get(q.num ?? i + 1);
    if (letters) applyLetters(q, letters);
  });
  return finish(drafts, false);
};

// ---------------------------------------------------------------- unmarked options
/** A numbered line (or the first line after a blank one) is the question, the rest are options. */
const parseBlocks = (lines: SourceLine[]): Question[] => {
  const useNumbers = lines.filter((l) => QUESTION_NUM.test(l.text)).length >= 1;
  const drafts: Draft[] = [];
  let d: Draft | null = null;
  for (const line of lines) {
    const text = line.text.trim();
    if (!text && !line.images?.length) {
      if (!useNumbers) d = null;
      continue;
    }
    const num = useNumbers ? QUESTION_NUM.exec(text) : null;
    if (num || (!d && !useNumbers)) {
      d = emptyDraft(num ? text.slice(num[0].length) : text);
      d.images.push(...(line.images ?? []));
      drafts.push(d);
    } else if (d) {
      const m = /^[*+#✓✔√•\-–—]\s*/.exec(text);
      addOption(d, m ? text.slice(m[0].length) : text, !!m && !/[•\-–—]/.test(m[0]), line);
    }
  }
  // Prose also has paragraphs; real test items have a handful of options.
  return finish(drafts.filter((q) => q.options.length >= 2 && q.options.length <= 10), false);
};

export const parseDoc = (doc: SourceDoc): Question[] => {
  const { lines } = doc;
  const count = (re: RegExp) => lines.filter((l) => re.test(l.text)).length;
  const candidates: Question[][] = [];
  if (count(HEMIS_O) >= 2) candidates.push(parseHemis(lines));
  if (count(/^\s*\+(?!\+{2})\s*\S/) >= 1 && (count(/^\s*[-–—−]\s*\S/) >= 1 || count(/^\s*\?\s*\S/) >= 1)) {
    candidates.push(parsePlusMinus(lines));
  }
  candidates.push(parseLettered(lines));
  let best = candidates.reduce((a, b) => (b.length > a.length ? b : a));
  if (!best.length && !doc.questions?.length) best = parseBlocks(lines);
  return [...(doc.questions ?? []), ...best];
};

export const textToDoc = (text: string): SourceDoc => ({
  lines: text
    .replace(/^\uFEFF/, '')
    .split(/\r\n|\r|\n|\u2028|\u000b/)
    // AI replies often arrive wrapped in a Markdown code block.
    .filter((l) => !/^\s*```/.test(l))
    .map((l) => ({ text: l.replace(/\u00a0/g, ' ') })),
});

export const parseText = (text: string): Question[] => parseDoc(textToDoc(text));

// ---------------------------------------------------------------- question tables
const WRONG_HEAD = /muqobil|noto|xato|муқобил|нотў|хато|неправ|неверн|альтернат|дистрактор|wrong|incorrect|distractor/i;
const RIGHT_HEAD = /to['‘’ʻʼ`]?g['‘’ʻʼ`]?ri|тўғри|правильн|верн|correct|right/i;
const QUESTION_HEAD = /savol|topshiri|савол|топшири|вопрос|задани|question/i;

export interface Cell {
  text: string;
  images: string[];
}

/** Table with one question per row: question | correct | wrong | wrong … ; null if it is not one. */
export const parseTable = (rows: Cell[][]): Question[] | null => {
  if (!rows.length) return null;
  const head = rows[0].map((c) => c.text);
  let qCol = -1;
  let right = -1;
  let wrong: number[] = [];
  head.forEach((h, i) => {
    if (WRONG_HEAD.test(h)) wrong.push(i);
    else if (RIGHT_HEAD.test(h)) right = right < 0 ? i : right;
    else if (QUESTION_HEAD.test(h)) qCol = i;
  });
  let body = rows;
  if (qCol >= 0 && right >= 0) {
    body = rows.slice(1);
    if (!wrong.length) wrong = head.map((_, i) => i).filter((i) => i > right);
  } else {
    // Without a header: optional number, question, correct answer, then the wrong ones.
    if (rows.some((r) => r.some((c) => OPTION_MARK.test(c.text)))) return null;
    const skip = rows.every((r) => /^\s*(?:\d+\s*[.)]?|№)?\s*$/.test(r[0]?.text ?? '')) ? 1 : 0;
    const width = Math.max(...rows.map((r) => r.length)) - skip;
    if (width < 4) return null;
    qCol = skip;
    right = skip + 1;
    wrong = Array.from({ length: width - 2 }, (_, i) => skip + 2 + i);
  }
  const drafts = body.map((r) => {
    const d = emptyDraft(r[qCol]?.text ?? '');
    d.images.push(...(r[qCol]?.images ?? []));
    [right, ...wrong].forEach((c) => {
      if (r[c]) addOption(d, r[c].text, c === right, { text: '', images: r[c].images });
    });
    return d;
  });
  const questions = finish(drafts, false);
  return questions.length ? questions : null;
};
