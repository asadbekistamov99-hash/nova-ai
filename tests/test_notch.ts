import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { cursorFile } from '../apps/desktop/electron/cursorFile';
import { localAddress, safeName, sharePhone } from '../apps/desktop/electron/phone';
import { firstFrame, matchPack, readPack } from '../src/look/pointerSets';
import { clock, parseTask, secondsLeft } from '../src/notch/focus';

let bad = 0;
let all = 0;
const ok = (name: string, pass: boolean, detail: unknown = '') => {
  all += 1;
  if (!pass) {
    bad += 1;
    console.log('FAIL', name, detail);
  }
};
const now = new Date(2026, 0, 5, 14, 0);
const later = parseTask('15:30 Dars', now);
ok('reminder first', later.text === 'Dars' && new Date(later.at).getHours() === 15 && new Date(later.at).getDate() === 5, later);
const tomorrow = parseTask('Dars 9:05', now);
ok('past time is tomorrow', tomorrow.text === 'Dars' && new Date(tomorrow.at).getDate() === 6, tomorrow);
ok('no time', parseTask('Hisob 2:1', now).at === 0 && parseTask('25:10 x', now).at === 0);
ok('only a time', parseTask('16:00', now).text === '16:00');
ok('clock', clock(65) === '1:05' && clock(3725) === '1:02:05' && clock(0) === '0:00');
ok('timer', secondsLeft({ total: 60, end: 5000, left: 0 }, 1000) === 4 && secondsLeft({ total: 60, end: 0, left: 9 }, 1000) === 9);
ok('names', safeName('../../a.txt') === 'a.txt' && safeName('C:\\x\\b:c.txt') === 'b_c.txt' && safeName('CON.txt') === '_CON.txt' && safeName('..') === '_file' && safeName('') === '_file', [safeName('..'), safeName('')]);
const dot = new Uint8Array(33 * 33 * 4);
dot.set([255, 128, 1, 200], 0); // top left pixel
const cur = cursorFile(33, dot);
ok('cursor file', cur.readUInt16LE(2) === 2 && cur[6] === 33 && cur.readUInt32LE(14) === cur.length - 22 && cur.length === 22 + 40 + 33 * 33 * 4 + 8 * 33
  && [...cur.subarray(62 + 32 * 33 * 4, 62 + 32 * 33 * 4 + 4)].join() === '1,128,255,200', cur.length);
if (process.env.CUR) fs.writeFileSync(process.env.CUR, cur);
const pack = matchPack(['Normal.cur', 'Help.cur', 'Working.ani', 'Busy.ani', 'Precision.cur', 'Text.cur', 'Handwriting.cur', 'Unavailable.cur', 'Vertical.cur', 'Horizontal.cur', 'Diagonal1.cur', 'Diagonal2.cur', 'Move.cur', 'Alternate.cur', 'Link.cur', 'Pin.cur', 'Person.cur']);
ok('pack by names', Object.keys(pack).length === 14 && pack.arrow === 'Normal.cur' && pack.hand === 'Link.cur' && pack.nesw === 'Diagonal2.cur' && pack.up === 'Alternate.cur', JSON.stringify(pack));
const inf = `[Scheme.Reg]\r\nHKCU,"Control Panel\\Cursors\\Schemes","%SCHEME_NAME%",,"%10%\\%CUR_DIR%\\%pointer%,%10%\\%CUR_DIR%\\%help%,%10%\\%CUR_DIR%\\%work%"\r\n[Strings]\r\nCUR_DIR = "Cursors\\X"\r\npointer = "01.cur"\r\nhelp = "02.cur"\r\nwork = "03.ani"\r\n`;
const byInf = matchPack(['x/01.cur', 'x/02.cur', 'x/03.ani'], inf);
ok('pack by its installer', byInf.arrow === 'x/01.cur' && byInf.help === 'x/02.cur' && byInf.appstarting === 'x/03.ani', JSON.stringify(byInf));
const chunk = (id: string, body: Uint8Array) => { const h = Buffer.alloc(8); h.write(id, 0, 'latin1'); h.writeUInt32LE(body.length, 4); return Buffer.concat([h, body, Buffer.alloc(body.length % 2)]); };
const ani = new Uint8Array(chunk('RIFF', Buffer.concat([Buffer.from('ACON'), chunk('anih', Buffer.alloc(36)), chunk('LIST', Buffer.concat([Buffer.from('fram'), chunk('icon', cur), chunk('icon', cur)]))])));
ok('first frame of .ani', Buffer.compare(Buffer.from(firstFrame(ani)!), cur) === 0);
const read = readPack([{ name: 'big/Normal.cur', bytes: cur }, { name: 'big/Busy.ani', bytes: ani }, { name: 'small/Normal.cur', bytes: cur }, { name: 'big/Text.cur', bytes: new Uint8Array([1, 2, 3, 4]) }]);
ok('fullest folder, false files left out', Object.keys(read).sort().join() === 'arrow,wait' && read.wait!.ext === 'ani', Object.keys(read));
if (process.env.CUR) fs.writeFileSync(`${process.env.CUR}.ani`, ani);
const net = (address: string, internal = false) => [{ address, internal, family: 'IPv4' }] as any;
ok('address', localAddress({ 'vEthernet (WSL)': net('172.20.0.1'), 'Wi-Fi': net('10.0.0.4'), lo: net('127.0.0.1', true) }) === '10.0.0.4');
ok('public address refused', localAddress({ eth: net('8.8.8.8') }) === null);

const request = (url: string, method = 'GET', body?: string) => new Promise<{ status: number; body: string; headers: http.IncomingHttpHeaders }>((done, fail) => {
  const q = http.request(url, { method, agent: false }, (r) => {
    let text = '';
    r.setEncoding('utf8').on('data', (c) => (text += c)).on('end', () => done({ status: r.statusCode!, body: text, headers: r.headers }));
  });
  q.on('error', fail).end(body);
});
(async () => {
  if (!localAddress()) console.log('SKIP phone server: this computer has no private address');
  else {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'phone-'));
    const file = path.join(dir, "O'zbek <b>.txt");
    fs.writeFileSync(file, 'salom');
    const into = path.join(dir, 'in');
    const got: string[] = [];
    let closed = 0;
    const s = await sharePhone(() => [file], into, { fromPc: 'a', none: 'b', toPc: 'c' }, (f) => got.push(f), () => (closed += 1));
    const home = await request(s.url);
    ok('page', home.status === 200 && !home.body.includes('<b>.txt'), home);
    const f = await request(`${s.url}f/0`);
    ok('download', f.body === 'salom' && /O%27zbek/.test(String(f.headers['content-disposition'])), f);
    ok('unknown file', (await request(`${s.url}f/7`)).status === 404);
    ok('no token', (await request(new URL('/', s.url).href)).status === 404 && (await request(new URL('/f/0', s.url).href)).status === 404);
    await request(`${s.url}up?name=${encodeURIComponent('../../x.txt')}`, 'POST', 'bir');
    await request(`${s.url}up?name=x.txt`, 'POST', 'ikki');
    ok('upload stays inside, keeps both', fs.readdirSync(into).sort().join() === 'x (1).txt,x.txt' && got.length === 2, fs.readdirSync(into));
    s.close();
    s.close();
    ok('closed once', closed === 1 && (await request(s.url).then(() => false, () => true)));
    fs.rmSync(dir, { recursive: true });
  }
  console.log(`${all - bad}/${all} passed`);
  process.exit(bad ? 1 : 0);
})();
