import { parseTable, parseText } from '../src/modules/test/parser';
import { toText } from '../src/modules/test/session';
import { Question } from '../src/modules/test/types';

let failed = 0;
let passed = 0;
/** Compact form: "question|a|*correct|c" */
const show = (qs: Question[]) =>
  qs.map((q) => [q.text, ...q.options.map((o) => (o.correct ? '*' : '') + o.text)].join('|').replace(/\n/g, '/'));
const check = (name: string, actual: string[], expected: string[]) => {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) passed += 1;
  else failed += 1;
  console[ok ? 'log' : 'error'](`[${ok ? 'PASS' : 'FAIL'}] ${name}${ok ? '' : `\n  got:      ${JSON.stringify(actual)}\n  expected: ${JSON.stringify(expected)}`}`);
};
const text = (name: string, src: string, expected: string[]) => check(name, show(parseText(src)), expected);

text('assyst ?/+/-', 'Sarlavha\n?2+2 nechchi?\n-3\n+4\n-5\n\n?Poytaxt\nqaysi?\n+Toshkent\n-Buxoro', ['2+2 nechchi?|3|*4|5', 'Poytaxt/qaysi?|*Toshkent|Buxoro']);
text('assyst, several correct', '? Juft sonlar\n+ 2\n- 3\n+ 4', ['Juft sonlar|*2|3|*4']);
text('assyst, typed answer', '?Suv formulasi\n+H2O', ['Suv formulasi|*H2O']);
text('numbered +/-', '1. Birinchi\n+a1\n-b1\n2. Ikkinchi\n-a2\n+b2', ['Birinchi|*a1|b1', 'Ikkinchi|a2|*b2']);
text('hemis', "Savol bir\n====\n# to'g'ri\n====\nxato1\n====\nxato2\n+++++\nSavol ikki\n====\nx\n====\n#y\n+++++", ["Savol bir|*to'g'ri|xato1|xato2", 'Savol ikki|x|*y']);
text('letters, star prefix', '1. Savol?\nA) bir\n*B) ikki\nC) uch\n2) Yana\nA) x\nB) y*', ['Savol?|bir|*ikki|uch', 'Yana|x|*y']);
text('letters inline + answer line', "1. Savol? A) bir B) ikki C) uch D) to'rt\nJavob: C\n2. Boshqa\nA) 1 B) 2\nTo'g'ri javob: A", ["Savol?|bir|ikki|*uch|to'rt", 'Boshqa|*1|2']);
text('key at end, broken across lines', '1. S1\nA) a\nB) b\n2. S2\nA) c\nB) d\n3. S3\nA) e\nB) f\nJavoblar:\n1-A 2-\nB\n3-A', ['S1|*a|b', 'S2|c|*d', 'S3|*e|f']);
text('key without header', '1. S1\nA) a\nB) b\n2. S2\nA) c\nB) d\n\n1. B\n2. A', ['S1|a|*b', 'S2|*c|d']);
text('russian letters', '1. Вопрос\nА) один\nБ) два\nВ) три\nГ) четыре\nОтвет: В', ['Вопрос|один|два|*три|четыре']);
text('cyrillic look-alikes', '1. Савол\nА) бир\nВ) икки\nС) уч\nД) тўрт\nЖавоб: С', ['Савол|бир|икки|*уч|тўрт']);
text('no numbers', "O'zbekiston poytaxti\nA) Buxoro\nB) Toshkent\nJavob: B\nIkkinchi savol\nA) x\nB) y\nJavob: A", ["O'zbekiston poytaxti|Buxoro|*Toshkent", 'Ikkinchi savol|*x|y']);
text('wrapped lines', '1. Uzun savol\ndavomi\nA) javob\ndavomi\nB) b\n2. S\nA) c\nB) d', ['Uzun savol/davomi|javob/davomi|b', 'S|c|d']);
text('list inside question', '5. Mos keltiring:\n1. olma\n2. nok\nA) 1-a\nB) 2-b\n6. S\nA) c\nB) d', ['Mos keltiring:/1. olma/2. nok|1-a|2-b', 'S|c|d']);
text('decimals are not numbering', '1. Hisoblang\n3.14 + 1\nA) 4.14\nB) 5\nJavob: A', ['Hisoblang/3.14 + 1|*4.14|5']);
text('vitamin A. in sentence', '1. Tarkibida vitamin A. bormi?\nA) ha\nB) yo\'q', ["Tarkibida vitamin A. bormi?|ha|yo'q"]);
text('Savol 1:', 'Savol 1: Nima?\nA. bir\nB. ikki\nSavol 2: Kim?\nA. u\nB. men', ['Nima?|bir|ikki', 'Kim?|u|men']);
text('explanation', '?S\n+a\n-b\nIzoh: chunki', ['S|*a|b']);
text('markdown fence', '```\n?S\n+a\n-b\n```', ['S|*a|b']);
text('plain prose gives nothing', 'Bu oddiy matn.\nHech qanday savol yo\'q.', []);
text('option text with a dash list', '1. S\nA) - 5\nB) + 5\nJavob: B', ['S|- 5|*+ 5']);
text('unmarked options', '1. S1\nbir\nikki\n2. S2\nuch\nto\'rt', ['S1|bir|ikki', "S2|uch|to'rt"]);

const row = (...t: string[]) => t.map((s) => ({ text: s, images: [] }));
check('table with header', show(parseTable([row('№', 'Test topshirig\'i', "To'g'ri javob", "Noto'g'ri javob", 'Muqobil javob'), row('1', 'S', 'a', 'b', 'c')]) ?? []), ['S|*a|b|c']);
check('table without header', show(parseTable([row('1', 'S', 'a', 'b', 'c'), row('2', 'T', 'd', 'e', 'f')]) ?? []), ['S|*a|b|c', 'T|*d|e|f']);

const src = parseText('?Savol\nikkinchi qator\n+to\'g\'ri\n-xato\nIzoh: sabab\n?Kirit\n+javob');
src[0].text = 'Savol\n- chiziqcha\n?belgi';
const round = parseText(toText(src));
check('export round trip', show(round), ["Savol - chiziqcha ?belgi|*to'g'ri|xato", 'Kirit|*javob']);
check('explanation survives', [round[0].explanation ?? ''], ['sabab']);

console.log(`\nTest Summary: ${passed}/${passed + failed} parser tests passed.`);
if (failed) process.exit(1);
