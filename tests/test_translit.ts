import { cyrillicToLatin, latinToCyrillic } from '../src/services/translit';

const both: Array<[string, string]> = [
  ["O'zbekiston", 'Ўзбекистон'], ["To'g'ri javob", 'Тўғри жавоб'], ['Eshik va chelak', 'Эшик ва челак'],
  ['Yer, yetti, yoz, yulduz, yaxshi', 'Ер, етти, ёз, юлдуз, яхши'], ["ma'no, san'at", 'маъно, санъат'],
  ['SHAHAR', 'ШАҲАР'], ['Shahar', 'Шаҳар'], ['qahramon', 'қаҳрамон'], ['poeziya', 'поэзия'], ['2026-yil', '2026-йил'],
];
let failed = 0;
const check = (name: string, got: string, want: string) => {
  if (got !== want) failed += 1;
  console[got === want ? 'log' : 'error'](`[${got === want ? 'PASS' : 'FAIL'}] ${name} -> ${got}${got === want ? '' : `, expected ${want}`}`);
};
both.forEach(([lat, cyr]) => {
  check(lat, latinToCyrillic(lat), cyr);
  check(cyr, cyrillicToLatin(cyr), lat);
});
check("Is'hoq", latinToCyrillic("Is'hoq"), 'Исҳоқ');
check('typographic apostrophe', latinToCyrillic('O‘zbek g‘oya'), 'Ўзбек ғоя');
check('цирк, конституция', cyrillicToLatin('цирк, конституция'), 'sirk, konstitutsiya');
console.log(`\nTest Summary: ${both.length * 2 + 3 - failed}/${both.length * 2 + 3} transliteration tests passed.`);
if (failed) process.exit(1);
