import { classify } from '../src/stores/useClipStore';
import { wordsToText } from '../src/services/ocr';

let failed = 0;
let total = 0;
const check = (name: string, got: string, want: string) => {
  total += 1;
  if (got !== want) failed += 1;
  console[got === want ? 'log' : 'error'](`[${got === want ? 'PASS' : 'FAIL'}] ${name} -> ${got}${got === want ? '' : `, expected ${want}`}`);
};
([
  ['4111 1111 1111 1111', 'secret'], ['4111 1111 1111 1112', 'phone-or-text'], ['Tr0ub4dor&3', 'secret'], ['sk-proj-Ab12Cd34Ef56Gh78', 'secret'], ['AQ.Ab8RN6Kx0000000000_example-0000000000000000000000', 'secret'],
  ['https://example.com/a?b=C1&d=2', 'url'], ['ali@example.uz', 'email'], ['+998 90 123 45 67', 'phone'],
  ['const a = () => { return 1; };', 'code'], ['Salom, dunyo! 2026-yil.', 'text'], ['O\'zbekiston-2026', 'text'], ['12.10.2026', 'text'],
] as const).forEach(([text, want]) => {
  const got = classify(text);
  if (want === 'phone-or-text') check(`${text} is no card`, String(got !== 'secret'), 'true');
  else check(text, got, want);
});
const w = (text: string, x0: number, x1: number) => ({ text, x0, x1, h: 20 });
const rows = [[w('Olma', 0, 40), w('qizil', 48, 90), w('12000', 200, 250)], [], [], [w('Nok', 0, 30)]];
check('table', wordsToText(rows, true), 'Olma qizil | 12000\n\nNok');
check('text', wordsToText(rows, false), 'Olma qizil 12000\n\nNok');
console.log(`\nTest Summary: ${total - failed}/${total} clipboard and OCR layout tests passed.`);
process.exitCode = failed ? 1 : 0;
