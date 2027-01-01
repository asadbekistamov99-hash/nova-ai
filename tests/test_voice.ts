import { CALLED } from '../src/services/talk';
import { STOP_WORDS, Utterance, yesOrNo } from '../src/services/utterance';

let failed = 0;
let total = 0;
const check = (name: string, got: unknown, want: unknown) => {
  total += 1;
  if (got !== want) failed += 1;
  console[got === want ? 'log' : 'error'](`[${got === want ? 'PASS' : 'FAIL'}] ${name}${got === want ? '' : ` -> ${got}, expected ${want}`}`);
};
([['Hey Nova, musiqa qo\'y', 'musiqa qo\'y'], ['Хей, Нова! Привет', 'Привет'], ['Nova, salom', 'salom'], ['Hey Nova.', ''], ['Novatsiya haqida yoz', 'Novatsiya haqida yoz'], ['Новая работа', 'Новая работа'], ['Nova AI, yoz', 'yoz']] as const)
  .forEach(([a, b]) => check(`called: ${a}`, a.replace(CALLED, ''), b));
([['Stop Nova', true], ['Стоп, Нова!', true], ['To‘xta.', true], ['stop', true], ['Musiqani to\'xtat', false], ['Stop so\'zini tarjima qil', false], ['Bas', true], ['Basketbol', false]] as const)
  .forEach(([a, b]) => check(`stop: ${a}`, STOP_WORDS.test(a), b));
([['Ha', true], ['Ha, yubor.', true], ['Xa', true], ['Mayli', true], ['Yo‘q', false], ['Yo\'q, yuborma', false], ['Yuborma', false], ['Ha, lekin Aliga emas', null], ['Hamma narsa', null], ['Да', true], ['Нет', false], ['Давай потом', null], ['Nima?', null], ['ok', true], ['not now', null], ['no', false], ['', null]] as const)
  .forEach(([a, b]) => check(`answer: ${a}`, yesOrNo(a), b));

const step = (level: number) => Float32Array.from({ length: 1280 }, (_, i) => level * Math.SQRT2 * Math.sin(i / 3));
const run = (...parts: Array<[seconds: number, level: number]>) => {
  const u = new Utterance();
  let n = 0;
  for (const [s, l] of parts) for (let i = 0; i < s / 0.08; i += 1) {
    n += 1;
    const r = u.push(step(l));
    if (r !== 'go on') return `${r} ${Math.round(n * 0.08)}`;
  }
  return 'go on';
};
check('a sentence ends after a pause', run([1, 0.001], [3, 0.1], [0.6, 0.001], [2, 0.1], [5, 0.001]), 'done 8');
check('nobody speaks', run([20, 0.002]), 'nobody 8');
check('steady noise is no speech', run([20, 0.012]), 'nobody 8');
check('speech over noise', run([1, 0.012], [3, 0.1], [5, 0.012]), 'done 5');
check('a click is no speech', run([1, 0.001], [0.08, 0.5], [9, 0.001]), 'nobody 8');
console.log(`\nTest Summary: ${total - failed}/${total} voice tests passed.`);
process.exitCode = failed ? 1 : 0;
