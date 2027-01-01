import { unzipSync, strFromU8 } from 'fflate';
import { Cutter } from '../src/services/captions';
import { addFact, addReminder, FACTS, localTime, nextTime, readSteps, Reminder, REMINDERS, routineFor, saveRoutine, takeDue, writeTime } from '../src/services/memory';
import { needsConsent, stepTool } from '../src/services/ownTools';
import { trim } from '../src/services/ownVoice';
import { buildDeck, fitSize, readSlides } from '../src/services/slides';
import { readKept } from '../src/services/useAiTask';
import { fitLast, judge, Last } from '../src/services/wake';
import { musicKeeper } from '../apps/desktop/electron/music';
import { levelOf } from '../apps/desktop/electron/jarvisRules';

let failed = 0;
let total = 0;
const check = (name: string, got: unknown, want: unknown) => {
  total += 1;
  const same = JSON.stringify(got) === JSON.stringify(want);
  if (!same) failed += 1;
  console[same ? 'log' : 'error'](`[${same ? 'PASS' : 'FAIL'}] ${name}${same ? '' : ` -> ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`}`);
};
const at = (s: string) => localTime(s)!;

check('local time, whatever the zone says', writeTime(at('2027-01-02T08:00:00Z')), '2027-01-02T08:00');
check('no such day', localTime('2027-02-30T08:00'), null);
check('no time', localTime('ertaga'), null);
const friday = at('2027-01-01T08:00');
const noon = at('2027-01-01T12:00');
check('next day', writeTime(nextTime(friday, 'day', noon)!), '2027-01-02T08:00');
check('weekdays skip the weekend', writeTime(nextTime(friday, 'weekdays', noon)!), '2027-01-04T08:00');
check('a week, after a month away', writeTime(nextTime(friday, 'week', at('2027-02-01T12:00'))!), '2027-02-05T08:00');
check('past', addReminder('x', friday, 'once', noon), 'past');
check('no text', addReminder('  ', noon + 1, 'once', noon), 'text');
addReminder('dars', friday, 'day', noon);
addReminder('dori', at('2027-01-01T13:00'), 'once', noon);
addReminder('ish', at('2027-01-02T09:00'), 'weekdays', noon);
const times = () => readKept<Reminder[]>(REMINDERS, []).map((r) => `${r.text} ${writeTime(r.at)}`);
check('in order, first time moved on', times(), ['dori 2027-01-01T13:00', 'dars 2027-01-02T08:00', 'ish 2027-01-04T09:00']);
check('nothing due', takeDue(noon).length, 0);
check('due', takeDue(at('2027-01-05T10:00')).map((r) => r.text), ['dori', 'dars', 'ish']);
check('repeated ones stay, once each', times(), ['dars 2027-01-06T08:00', 'ish 2027-01-06T09:00']);

addFact('Ali - guruhdoshim');
addFact('ali -  guruhdoshim');
check('a fact once', readKept<unknown[]>(FACTS, []).length, 1);

saveRoutine('Dars rejimi', [{ do: 'volume', value: '20' }, { do: 'format', value: 'c' }, { do: 'dark' }]);
saveRoutine("O'yin rejimi!", [{ do: 'open', value: 'FreeFire' }]);
saveRoutine('Режим учёбы', [{ do: 'say', value: 'ok' }]);
([['dars rejimi', 'Dars rejimi'], ['Dars rejimini yoq!', 'Dars rejimi'], ['DARS REJIMI, iltimos', undefined], ['dars rejimini boshla', 'Dars rejimi'], ['O‘yin rejimini ishga tushir', "O'yin rejimi!"],
  ['включи режим учёбы', 'Режим учёбы'], ['dars rejimi haqida yoz', undefined], ['dars', undefined], ['', undefined]] as const)
  .forEach(([a, b]) => check(`routine: ${a}`, routineFor(a)?.name, b));
check('unknown steps are left out', readSteps([{ do: 'run', value: 'x' }, { do: 'open', value: '' }, { do: 'say', value: 'a' }]), [{ do: 'say', value: 'a' }]);
check('timer', stepTool({ do: 'timer', value: '45 Tanaffus' }), { tool: 'remind', args: { in_minutes: 45, text: 'Tanaffus' } });
check('dark off', stepTool({ do: 'dark', value: 'off' }).args, { on: false });
check('consent', [needsConsent('remember', false), needsConsent('remember', true), needsConsent('save_routine', false), needsConsent('reminders', true)], [false, true, true, false]);
const places = { home: '/home/a', own: '/home/a/.nova' };
check('levels', ['close', 'volume', 'dark'].map((n) => levelOf(n, {}, places)), ['change', 'look', 'look']);

const loud = (on: boolean) => new Float32Array(1280).fill(on ? 0.1 : 0);
const cut = (...parts: Array<[seconds: number, on: boolean]>) => {
  const c = new Cutter();
  const out: number[] = [];
  for (const [s, on] of parts) for (let i = 0; i < s * 12.5; i += 1) {
    const p = c.push(loud(on));
    if (p) out.push(Math.round(p.length * 0.08));
  }
  return out;
};
check('silence is not sent', cut([60, false]), []);
check('a click is not sent', cut([1, false], [0.08, true], [5, false]), []);
check('cut in a pause', cut([6, true], [0.5, false], [6, true], [0.5, false]), [6, 7]);
check('cut without one', cut([25, true]), [10, 10]);
check('a short sentence', cut([2, true], [3, false]), [3]);
const steps = [...Array(10).fill(loud(false)), ...Array(10).fill(loud(true)), ...Array(16).fill(loud(false))];
check('phrase alone', trim(steps)?.length, 12800);
check('too long for the phrase', trim(Array(40).fill(loud(true))), null);

// A voice that lies between "ordinary" and "Hey Nova" is learned, and the others stay as they were.
const spot = (i: number, v: number) => Float32Array.from({ length: 48 }, (_, k) => (k === i ? v : 0));
const last: Last = { w: Array.from({ length: 144 }, (_, k) => (k === 1 || k === 5 || k === 6 ? 2 : 0)), b: [1, 0, 0] }; // 0 → hey, 1 → stop, 2 → neither
const general = { y: Uint8Array.from({ length: 300 }, (_, k) => (k < 100 ? 1 : k < 200 ? 2 : 0)), x: new Float32Array(300 * 48) };
for (let k = 0; k < 300; k += 1) general.x.set(spot(k < 100 ? 0 : k < 200 ? 1 : 2, 3), k * 48);
const voice = spot(7, 2);
const fitted = fitLast(last, general, Array.from({ length: 20 }, () => ({ h: voice, y: 1 })));
check('unknown voice before and after', [judge(voice, last)[1] > 0.5, judge(voice, fitted)[1] > 0.7], [false, true]);
check('others stay', [judge(spot(2, 3), fitted)[0] > 0.9, judge(spot(1, 3), fitted)[2] > 0.9], [true, true]);

const long = 'Yurak devorining mushak qavati qisqarib, qonni aorta va o‘pka arteriyasiga haydaydi';
const slides = readSlides([
  { title: 'Yurak tuzilishi', points: ['- To‘rt bo‘lma: ikki qorincha, ikki bo‘lmacha', long, 'Klapanlar qonni bir tomonga o‘tkazadi'], notes: 'Rasmga qarang' },
  { title: 'Ikki qon aylanish doirasi', left: { title: 'Katta doira', points: ['Chap qorinchadan boshlanadi', long] }, right: { title: 'Kichik doira', points: ['O‘ng qorinchadan boshlanadi'] } },
  { title: 'Klapanlar', table: [['Klapan', 'Joyi', 'Tavaqalari'], ['Mitral', 'Chap bo‘lmacha va qorincha orasi', '2'], ['Uch tavaqali', 'O‘ng tomonda', '3']] },
  { title: 'Kunlik ish', number: { value: '100 000', label: 'marta uradi <taxminan> & charchamaydi' }, points: ['Daqiqada 60-100 marta'] },
  { title: 'Ko‘p nuqta', points: Array.from({ length: 12 }, () => long) },
  'bad', { title: 'Xulosa', text: long },
]);
check('slides read', [slides.length, slides[0].points[0][0]], [6, 'T']);
check('letters shrink', [fitSize(['a'], 5, 5), fitSize(Array(12).fill(long), 11, 5) < 20], [24, true]);
(async () => {
  const song = (then: (k: ReturnType<typeof musicKeeper>) => void, playing = true) => {
    let now: { title: string; playing: boolean } = { title: 'a', playing };
    const said: string[] = [];
    const k = musicKeeper(() => now, (c) => {
      said.push(c.c);
      if (c.c === 'toggle') now = { ...now, playing: !now.playing };
      if (c.c === 'next') now = { title: 'b', playing: true };
      return true;
    }, 0);
    k.quiet(true);
    then(k);
    k.quiet(false);
    return new Promise<unknown>((r) => setTimeout(() => r([now.playing, said.join(' ')]), 20));
  };
  check('music goes on after the talk', await song(() => 0), [true, 'toggle toggle']);
  check('none was playing, none begins', await song(() => 0, false), [false, '']);
  check('"stop the music" lasts', await song((k) => k.wish('pause')), [false, 'toggle']);
  check('"go on"', await song((k) => k.wish('play')), [true, 'toggle toggle']);
  check('next song', await song((k) => k.wish('next')), [true, 'toggle next']);
  check('something else will play', await song((k) => k.wish(null)), [false, 'toggle']);
  check('"play" from silence', await song((k) => k.wish('play'), false), [true, 'toggle']);
  for (const style of ['light', 'dark', 'medical']) {
    const bytes = await buildDeck({ title: 'Yurak anatomiyasi', subtitle: '1-kurs', style, slides });
    const files = unzipSync(bytes);
    if (style === 'light') {
      check('file has all slides', Object.keys(files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).length, 7);
      check('signs are escaped', strFromU8(files['ppt/slides/slide5.xml']).includes('&lt;taxminan&gt; &amp;'), true);
    }
    if (process.env.DECKS) require('fs').writeFileSync(`${process.env.DECKS}/${style}.pptx`, bytes);
  }
  console.log(`\nTest Summary: ${total - failed}/${total} memory and slide tests passed.`);
  process.exitCode = failed ? 1 : 0;
})();
