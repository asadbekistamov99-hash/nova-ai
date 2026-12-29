import { readQuestions } from '../src/modules/study/aiQuestions';

let failed = 0;
const check = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed += 1;
  console[ok ? 'log' : 'error'](`[${ok ? 'PASS' : 'FAIL'}] ${name}${ok ? '' : ` -> ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`}`);
};
const brief = (reply: string, min = 2) =>
  readQuestions(reply, min).map((q) => [q.text, q.options.filter((o) => o.correct).map((o) => o.text), q.options.filter((o) => !o.correct).map((o) => o.text)]);

check('json', brief('{"items":[{"question":"2+2?","correct":"4","wrong":["3","4","5"],"explanation":"x"}]}'), [['2+2?', ['4'], ['3', '5']]]);
check('json repeats and empties', brief('{"items":[{"question":"A?","correct":"1","wrong":["2"]},{"question":"a?","correct":"1","wrong":["2"]},{"question":"B?","correct":"","wrong":["2"]},{"question":"C?","correct":"1","wrong":["1"]}]}'), [['A?', ['1'], ['2']]]);
check('text with the right answer repeated as wrong', brief('?16 ildizi?\n-4\n+4\n-2'), [['16 ildizi?', ['4'], ['2']]]);
check('text without a right answer', brief('?Savol\n-a\n-b'), []);
check('cards', brief('?Atama\n+Tarif', 1), [['Atama', ['Tarif'], []]]);
check('not a quiz', brief('uzr, qila olmayman'), []);
console.log(`\nTest Summary: ${6 - failed}/6 study tests passed.`);
process.exitCode = failed ? 1 : 0;
