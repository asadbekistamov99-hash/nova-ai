import path from 'path';
import { levelOf, onlyShows } from '../apps/desktop/electron/jarvisRules';
import { videosIn } from '../apps/desktop/electron/youtube';
import { fitTalk, plainDocx, readStep } from '../src/services/jarvis';

let failed = 0;
let total = 0;
const check = (name: string, got: unknown, want: unknown) => {
  total += 1;
  const same = JSON.stringify(got) === JSON.stringify(want);
  if (!same) failed += 1;
  console[same ? 'log' : 'error'](`[${same ? 'PASS' : 'FAIL'}] ${name}${same ? '' : ` -> ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`}`);
};

const win = path.win32 as unknown as typeof path.posix;
const places = { home: 'C:\\Users\\Ali', own: 'C:\\Users\\Ali\\AppData\\Roaming\\NOVA AI' };
const level = (tool: string, args: Record<string, unknown>) => levelOf(tool, args, places, win);
([
  ['read_file', { path: 'Documents/a.docx' }, 'look'], ['read_file', { path: 'C:/Users/Ali/.ssh/id_rsa' }, 'never'],
  ['read_file', { path: 'C:/Users/ali/appdata/roaming/nova ai/Local Storage/x' }, 'never'],
  ['read_file', { path: 'AppData/Local/Google/Chrome/User Data/Default/Login Data' }, 'never'], ['read_file', { path: 'Documents/Cookies recipe.docx' }, 'look'],
  ['read_file', { path: 'Documents/x/../../.ssh/config' }, 'never'], ['read_file', { path: '//server/share/a.txt' }, 'risky'], ['read_file', { path: 'site/.env.local' }, 'never'],
  ['write_file', { path: '~/Desktop/a.txt' }, 'change'], ['write_file', { path: 'C:/Windows/a.txt' }, 'risky'], ['write_file', { path: 'Desktop/a.ps1' }, 'risky'],
  ['write_file', { path: 'Desktop/a.ps1. ' }, 'risky'], ['write_file', { path: 'AppData/Roaming/x.txt' }, 'risky'], ['write_file', { path: 'C:/Users/Ali/../Vali/a.txt' }, 'risky'],
  ['write_file', { path: 'C:/Users/Ali2/a.txt' }, 'risky'], ['write_file', { path: 'Desktop/a.txt:b' }, 'risky'], ['write_file', { path: 'D:/a.txt' }, 'risky'],
  ['move', { path: 'Downloads/a.pdf', to: 'Documents/a.pdf' }, 'change'], ['move', { path: 'Downloads/a.txt', to: 'Downloads/a.exe' }, 'risky'], ['move', { path: '.ssh/id_rsa', to: 'a.txt' }, 'never'],
  ['delete', { path: 'Desktop/a.txt' }, 'risky'],
  ['open', { target: 'Google Chrome' }, 'change'], ['open', { target: 'https://uz.wikipedia.org' }, 'change'], ['open', { target: `https://x.uz/?q=${'a'.repeat(300)}` }, 'risky'],
  ['open', { target: 'setup.exe' }, 'risky'], ['open', { target: 'Downloads/setup.exe' }, 'risky'], ['open', { target: 'Downloads/a.pdf' }, 'change'], ['open', { target: 'file:///C:/Windows/x.exe' }, 'risky'],
  ['run', { command: 'Remove-Item a' }, 'risky'], ['run', { command: 'Get-Process | Sort-Object CPU -Descending | Select-Object -First 5' }, 'look'],
  ['telegram_send', { to: 'Ali' }, 'send'], ['telegram_open', { to: 'Ali' }, 'screen'], ['copy_files', { paths: ['Videos/a.mp4'] }, 'screen'], ['copy_files', { paths: ['a.txt', '.ssh/id_rsa'] }, 'never'],
  ['play', { what: 'musiqa' }, 'look'], ['play', { what: 'a'.repeat(200) }, 'risky'], ['publish', { x: 1, y: 1 }, 'send'],
  ['type', { text: 'C:\\Users\\Ali\\.ssh\\id_rsa' }, 'never'], ['type', { text: 'C:\\Users\\Ali\\Videos\\a.mp4' }, 'screen'], ['type', { text: 'Salom' }, 'screen'],
  ['click', { x: 1, y: 1 }, 'screen'], ['format_disk', {}, 'never'],
] as const).forEach(([tool, args, want]) => check(`${tool} ${JSON.stringify(args).slice(0, 70)}`, level(tool, args as Record<string, unknown>), want));

([
  ['ipconfig /all', true], ['ipconfig /release', false], ['Get-Process; Remove-Item x', false], ['Get-Process | % { $_.Kill() }', false], ['Get-Process | Stop-Process', false],
  ['dir (Remove-Item x)', false], ['dir > a.txt', false], ['dir\nRemove-Item x', false], ['dir \\\\evil\\share', false], ['Get-Content a', false], ['systeminfo /s evil', false], ['', false],
] as const).forEach(([c, want]) => check(`shows only: ${JSON.stringify(c)}`, onlyShows(c), want));

check('plain step', readStep('{"say":"a","tool":"done","args":{}}'), { say: 'a', tool: 'done', args: {} });
check('in a code block', readStep('```json\n{"say":"a {b}","tool":"run","args":{"command":"dir"}}\n```')?.args, { command: 'dir' });
check('single backslashes', readStep('{"say":"","tool":"list_folder","args":{"path":"C:\\Users\\Temp"}}')?.args, { path: 'C:\\Users\\Temp' });
check('raw line breaks', readStep('{"say":"a\nb","tool":"done","args":{}}')?.say, 'a\nb');
check('made-up results after it', readStep('{"say":"1","tool":"run","args":{}}\n<result>x</result>\n{"say":"2","tool":"done","args":{}}')?.say, '1');
check('no step', [readStep('salom'), readStep('{"say":"cut'), readStep('{"a":1}')], [null, null, null]);
const talk = Array.from({ length: 20 }, (_, i) => ({ role: i % 2 ? 'assistant' as const : 'user' as const, content: i % 2 ? '{}' : i ? `<result>${'x'.repeat(1000)}</result>` : 'TASK', images: i === 4 || i === 18 ? ['p'] : undefined }));
const fit = fitTalk(talk, 6000);
check('old results dropped', [fit.length, fit[0].content, fit[2].content.length < 200, fit[18].content.length > 1000, fit.filter((m) => m.images).length], [20, 'TASK', true, true, 1]);
const row = (id: string, title: string) => `{"videoRenderer":{"videoId":"${id}","thumbnail":{"thumbnails":[]},"title":{"runs":[{"text":${JSON.stringify(title)}}]}}}`;
check('youtube results', videosIn(`x${row('abcdefghij1', 'Sokin "musiqa"')},${row('abcdefghij2', 'B')},${row('abcdefghij1', 'again')}`), [{ id: 'abcdefghij1', title: 'Sokin "musiqa"' }, { id: 'abcdefghij2', title: 'B' }]);
check('docx is a zip', [...plainDocx('a & b').subarray(0, 2)], [0x50, 0x4b]);
console.log(`\nTest Summary: ${total - failed}/${total} Jarvis tests passed.`);
process.exitCode = failed ? 1 : 0;
