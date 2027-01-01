import { quickCommand } from '../src/services/quick';
import { pieces } from '../src/services/localSpeech';

let [passed, failed] = [0, 0];
const check = (name: string, got: unknown, want: unknown) => {
  const same = JSON.stringify(got) === JSON.stringify(want);
  same ? (passed += 1) : (failed += 1, console.log('FAIL', name, '\n  got ', JSON.stringify(got), '\n  want', JSON.stringify(want)));
};
const short = (s: string) => {
  const q = quickCommand(s);
  return q && `${q.tool} ${Object.values(q.args).filter((v) => v !== 'youtube').join(' ')}`;
};
const YT = 'open https://www.youtube.com/';
([
  ["YouTube'ga kir", YT], ['YouTube’ga kir.', YT], ['YouTube Ga Kir.', YT], ['YouTube ’ga kir.', YT], ['Youtube Ga kir', YT], ['yutubga kir', YT], ['Ютубга кир', YT], ["Yutubni och", YT],
  ["YouTube'ni ochib ber", YT], ['You Tube ga kir', YT], ['open YouTube', YT], ['Открой ютуб', YT], ["Nova, YouTube'ga kir", YT], ["YouTube'ga kirgin iltimos", YT], ["YouTubega kirib ber", YT],
  ['Telegramni och', 'open Telegram'], ['Telegramga kir', 'open Telegram'], ["Instagramga kir", 'open https://www.instagram.com/'], ['Brauzerni och', 'open https://www.google.com/'],
  ['Xromni och', 'open Chrome'], ['Xromni yop', 'close Chrome'], ['Kalkulyatorni och', 'open Kalkulyator'], ['Photoshopni yop', 'close Photoshop'],
  ["YouTube'ga kirib Yalla qo'shig'ini top", "play Yalla qo'shig'i"], ["YouTubega kirib yallalar qoʻshigʻini top", 'play yallalar qoʻshigʻi'], ["YouTube'da Shahzoda qo'shiqlarini qo'y", "play Shahzoda qo'shiqlari"],
  ["YouTube'ga kirib O'tkan kunlar kinosini topib ber", "play O'tkan kunlar kinosi"], ['musiqa qo’y', 'play musiqa'], ["Kinoni qo'yib ber", 'play Kino'], ['Play some music', 'play some music'],
  ['Найди песню Ялла', 'play песню Ялла'], ["YouTube'dan anatomiya darsini top", 'play anatomiya darsi'],
  ["Musiqani to'xtat", 'music pause'], ["Videoni to'xtatib tur", null], ['Pauza', 'music pause'], ["Qo'shiqni to'xtating", 'music pause'], ['Davom ettir', 'music play'], ['Keyingi qoʻshiq', 'music next'],
  ["Keyingisiga o'tkaz", 'music next'], ["Oldingi qo'shiqni qo'y", 'music previous'], ['Следующая песня', 'music next'],
  ['Ovozni pasaytir', 'volume -20'], ["Ovozni ko'tar", 'volume 20'], ['Ovozni ellik foiz qil', 'volume 50'], ['Ovozni 30 foiz qil', 'volume 30'], ['Ovozni yigirma besh foiz qil', 'volume 25'], ["Ovozni o'chir", 'volume 0'],
  ['Davom etdi.', 'music play'], ['Ovvoz ne pasaytir.', 'volume -20'], ['Kiyindgi qoʻshiq.', 'music next'], ['NextGen', null], ['Telegramga yoz', null], ['Ovozni yozib ol', null], ['Musiqani yukla', null],
  // These take thinking, or are no command at all.
  ["To'xtat", null], ['Salom', null], ["Ertaga sakkizda darsni eslat", null], ["Yurak anatomiyasi haqida taqdimot tayyorla", null], ["Papkani och", null], ["Ish stolidagi eski faylni och", null],
  ["YouTube'ga kir, keyin Telegramni och", null], ["YouTube'ni yop", null], ['Agar musiqa chalinsa pauza qil', null], ["Telegramda Alisherga salom yoz", null], ["Telegramga kirib Alisherga yoz", null],
  ["Anatomiya papkasini yarat", null], ["Qanday musiqa bor", null], ['C:\\Windows ni och', null], ["Testni top", null], ["Kompyuterni o'chir", null], ['', null], ['...', null],
] as Array<[string, string | null]>).forEach(([said, want]) => check(said, short(said), want));

const long = Float32Array.from({ length: 16000 * 40 }, (_, i) => (i % 16000 < 2000 ? 0 : 0.5));
const parts = pieces(long);
check('pieces keep everything', parts.reduce((n, p) => n + p.length, 0), long.length);
check('pieces short enough', parts.every((p) => p.length <= 14 * 16000), true);
check('cut in a pause', long[parts[0].length], 0);
check('a short one stays whole', pieces(new Float32Array(5000)).length, 1);
console.log(`${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
