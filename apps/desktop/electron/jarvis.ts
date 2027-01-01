import { app, BrowserWindow, clipboard, globalShortcut, ipcMain, screen, shell } from 'electron';
import type { MusicWish } from './music';
import { ChildProcess, spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { findVideos } from './youtube';
import { Args, fullPath, isSecret, levelOf, Places } from './jarvisRules';

interface Host {
  main: () => BrowserWindow | null;
  show: () => void;
  capture: () => Promise<string>;
  /** Our own copy is not clipboard history. */
  ownClip: (text: string) => void;
  /** To the Windows helper; false when there is none. */
  helper: (c: unknown) => boolean;
  /** 0 to 100; null when it is not known. */
  volume: () => number | null;
  music: (what: MusicWish | null) => boolean;
  /** Nova works from the notch: the window is not brought back in front of what the user is doing. */
  quietly: () => boolean;
}
interface Answer { ask?: 'change' | 'risky' | 'screen' | 'send'; text?: string; error?: string; image?: string; bytes?: Uint8Array; name?: string }

const isWindows = process.platform === 'win32';
const MAX_FILE = 40 * 1024 * 1024;
const SKIP = /^(node_modules|appdata|application data|\$recycle\.bin|system volume information|windows|programdata|__pycache__|\..*)$/i;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const inMb = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.ceil(n / 1e3)} KB`);

export const setUpJarvis = (host: Host) => {
  const places: Places = { home: app.getPath('home'), own: app.getPath('userData') };
  const profileFile = path.join(places.own, 'jarvis.json');
  let child: ChildProcess | null = null;
  /** Goes up with every stop, so that work begun before it gives up. */
  let round = 0;
  let screenAllowed = false;
  let hidden = false;
  /** Nothing was touched since the last picture of the screen. */
  let fresh = false;
  /** Something may stand in Telegram's message field: only telegram_send may send it. */
  let draft = false;
  let shot = { x: 0, y: 0, width: 1, height: 1 };

  const folders = () =>
    Object.fromEntries((['desktop', 'documents', 'downloads', 'pictures', 'music', 'videos'] as const).map((n) => {
      try {
        return [n, app.getPath(n)];
      } catch {
        return [n, ''];
      }
    }));

  const powershell = (script: string, timeout: number, log = true): Promise<string> =>
    new Promise((resolve, reject) => {
      const exe = isWindows
        ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
        : process.env.NOVA_TEST_PWSH ?? 'pwsh';
      const text = `$ProgressPreference='SilentlyContinue';try{[Console]::OutputEncoding=[Text.Encoding]::UTF8}catch{};$OutputEncoding=[Text.Encoding]::UTF8;${script}`;
      const own = spawn(exe, ['-NoProfile', '-NonInteractive', '-OutputFormat', 'Text', '-EncodedCommand', Buffer.from(text, 'utf16le').toString('base64')], {
        windowsHide: true, cwd: places.home, stdio: ['ignore', 'pipe', 'pipe'],
      });
      child = own;
      let out = '';
      const add = (d: string) => {
        if (out.length < 200_000) out += d;
      };
      for (const stream of [own.stdout, own.stderr]) stream.setEncoding('utf8').on('data', add);
      const late = setTimeout(() => {
        add('\n[stopped: took too long]');
        kill(own);
      }, timeout);
      own.on('error', reject);
      own.on('close', (code) => {
        clearTimeout(late);
        if (child === own) child = null;
        resolve(`${out.trim() || '(no output)'}${log ? `\n[exit code ${code}]` : ''}`);
      });
    });

  const kill = (own: ChildProcess) => {
    if (isWindows && own.pid) spawn(path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'taskkill.exe'), ['/T', '/F', '/PID', String(own.pid)], { windowsHide: true });
    else own.kill('SIGKILL');
  };

  /** Files below a folder, nearest first, without links and system folders; ends with the time or a stop. */
  async function* walk(from: string, seconds: number): AsyncGenerator<{ file: string; entry: fs.Dirent }> {
    const own = round;
    const end = Date.now() + seconds * 1000;
    const queue = [from];
    for (let i = 0; i < queue.length; i += 1) {
      if (Date.now() > end || own !== round) return;
      const entries = await fs.promises.readdir(queue[i], { withFileTypes: true }).catch(() => [] as fs.Dirent[]);
      for (const entry of entries) {
        if (entry.isSymbolicLink()) continue;
        const file = path.join(queue[i], entry.name);
        if (entry.isDirectory()) {
          if (SKIP.test(entry.name)) continue;
          queue.push(file);
        }
        yield { file, entry };
      }
    }
  }

  /** Programs of the Start menu: name → shortcut. */
  const programs = async () => {
    const found = new Map<string, string>();
    const menus = isWindows
      ? [process.env.ProgramData, process.env.APPDATA].filter(Boolean).map((d) => path.join(d!, 'Microsoft', 'Windows', 'Start Menu', 'Programs'))
      : [process.env.NOVA_TEST_MENU ?? ''].filter(Boolean);
    for (const menu of menus) {
      for await (const { file, entry } of walk(menu, 5)) {
        const name = entry.name.replace(/\.(lnk|url|appref-ms)$/i, '');
        if (name !== entry.name && !/uninstall|readme|help|удал/i.test(name)) found.set(name, file);
      }
    }
    // Games often have only a shortcut on the desktop.
    for (const desk of isWindows ? [path.join(process.env.PUBLIC ?? 'C:\\Users\\Public', 'Desktop'), app.getPath('desktop')] : []) {
      for (const name of await fs.promises.readdir(desk).catch(() => [] as string[])) {
        const title = name.replace(/\.(lnk|url|appref-ms)$/i, '').replace(/ - (shortcut|ярлык)$/i, '');
        if (/\.(lnk|url|appref-ms)$/i.test(name) && !found.has(title)) found.set(title, path.join(desk, name));
      }
    }
    return found;
  };

  const systemInfo = async () => {
    const lines = [
      `${os.type()} ${os.release()} (${os.version()}), ${os.arch()}`,
      `Processor: ${os.cpus()[0]?.model ?? '?'}, ${os.cpus().length} threads`,
      `Memory: ${inMb(os.totalmem())}, free ${inMb(os.freemem())}`,
      `Running for ${(os.uptime() / 3600).toFixed(1)} h`,
    ];
    for (const drive of isWindows ? [...'CDEFGHIJ'].map((d) => `${d}:\\`) : ['/']) {
      const s = await fs.promises.statfs(drive).catch(() => null);
      if (s?.blocks) lines.push(`Disk ${drive} ${inMb(s.blocks * s.bsize)}, free ${inMb(s.bavail * s.bsize)}`);
    }
    if (isWindows) {
      lines.push(await powershell(
        "(Get-CimInstance Win32_VideoController|%{'Graphics: '+$_.Name});(Get-CimInstance Win32_ComputerSystem|%{'Model: '+$_.Manufacturer+' '+$_.Model});(Get-CimInstance Win32_Battery|%{'Battery: '+$_.EstimatedChargeRemaining+'%'})",
        20_000, false,
      ).catch(() => ''));
    }
    return lines.filter(Boolean).join('\n');
  };

  /** Gets to know the computer: works here, nothing is sent anywhere. */
  const learn = async () => {
    const own = round;
    const [system, apps] = [await systemInfo(), [...(await programs()).keys()].sort()];
    const kinds = new Map<string, { n: number; size: number }>();
    const tops = new Map<string, { n: number; size: number }>();
    const big: Array<{ file: string; size: number }> = [];
    let files = 0;
    for await (const { file, entry } of walk(places.home, 40)) {
      if (!entry.isFile()) continue;
      const size = (await fs.promises.stat(file).catch(() => null))?.size ?? 0;
      files += 1;
      const way = path.relative(places.home, file).split(path.sep);
      for (const [map, key] of [[kinds, path.extname(file).toLowerCase() || '-'], [tops, way.length > 1 ? way.slice(0, way.length > 2 ? 2 : 1).join('/') : '.']] as const) {
        const one = map.get(key) ?? { n: 0, size: 0 };
        map.set(key, { n: one.n + 1, size: one.size + size });
      }
      big.push({ file, size });
      if (big.length > 400) big.sort((a, b) => b.size - a.size).splice(10);
    }
    if (own !== round) return null;
    const rows = (map: typeof kinds, n: number) => [...map].sort((a, b) => b[1].size - a[1].size).slice(0, n).map(([k, v]) => `${k}: ${v.n} files, ${inMb(v.size)}`);
    const text = [
      system, `Files in ${places.home}: ${files}`, `Folders: ${rows(tops, 20).join('; ')}`, `Kinds: ${rows(kinds, 12).join('; ')}`,
      `Biggest: ${big.sort((a, b) => b.size - a.size).slice(0, 10).map((b) => `${b.file} ${inMb(b.size)}`).join('; ')}`,
      `Programs: ${apps.join(', ').slice(0, 2500)}`,
    ].join('\n');
    const profile = { at: Date.now(), files, programs: apps.length, text: text.slice(0, 7000) };
    fs.writeFileSync(profileFile, JSON.stringify(profile));
    return profile;
  };

  const backup = (file: string) => {
    if (!fs.existsSync(file)) return '';
    const folder = path.join(places.home, 'Nova backup');
    fs.mkdirSync(folder, { recursive: true });
    const copy = path.join(folder, `${new Date().toISOString().replace(/[:.]/g, '-')} ${path.basename(file)}`);
    fs.copyFileSync(file, copy);
    return `\nThe earlier version is kept as ${copy}`;
  };

  /** Our window steps aside, and the keys go to the program behind it. */
  const stepAside = async () => {
    const main = host.main();
    if (!main?.isVisible() || main.isMinimized()) return;
    hidden = true;
    main.minimize();
    await wait(400);
  };

  const USER32 = `Add-Type -Name U -Namespace N -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();[DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y);[DllImport("user32.dll")] public static extern void mouse_event(uint f,uint x,uint y,int d,UIntPtr e);[DllImport("user32.dll")] public static extern void keybd_event(byte k,byte s,uint f,UIntPtr e);[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);';[void][N.U]::SetProcessDPIAware();$z=[UIntPtr]::Zero;`;
  const KEYS: Record<string, number> = {
    ctrl: 17, control: 17, shift: 16, alt: 18, win: 91, enter: 13, return: 13, tab: 9, esc: 27, escape: 27, space: 32, backspace: 8, delete: 46, del: 46, insert: 45,
    home: 36, end: 35, pageup: 33, pagedown: 34, left: 37, up: 38, right: 39, down: 40,
  };
  let lastFront = false;
  /** PowerShell takes curly quotes for quotes as well. */
  const quoted = (s: string) => `'${s.replace(/['‘’‚‛]/g, '$&$&')}'`;
  const look = async () => {
    await stepAside();
    shot = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).bounds;
    const image = await host.capture();
    fresh = true;
    return image;
  };
  const press = (combo: string) => {
    const codes = combo.toLowerCase().split('+').map((k) => k.trim()).map((k) =>
      KEYS[k] ?? (/^[a-z0-9]$/.test(k) ? k.toUpperCase().charCodeAt(0) : /^f([1-9]|1[0-2])$/.test(k) ? 111 + Number(k.slice(1)) : 0));
    if (!codes.length || codes.includes(0)) throw new Error(`unknown keys: ${combo}`);
    // Arrows and the like need the "extended" mark.
    const flag = (c: number, up: number) => up | ((c >= 33 && c <= 46) || c === 91 ? 1 : 0);
    return [...codes.map((c) => `[N.U]::keybd_event(${c},0,${flag(c, 0)},$z);`), 'Start-Sleep -m 40;', ...[...codes].reverse().map((c) => `[N.U]::keybd_event(${c},0,${flag(c, 2)},$z);`)].join('');
  };
  const TELEGRAM = '^(telegram|ayugram|kotatogram|64gram)';
  const TO_FRONT = `$t=Get-Process|?{$_.ProcessName -match '${TELEGRAM}' -and $_.MainWindowHandle -ne 0}|select -First 1;if($t){[void](New-Object -ComObject WScript.Shell).AppActivate($t.Id);Start-Sleep -m 400};`;
  /** Acts in the program in front and says which one that is. "not": does nothing in Telegram; "only": nothing anywhere else. */
  const input = async (script: string, telegram: 'any' | 'not' | 'only' = 'any') => {
    if (!isWindows && !process.env.NOVA_TEST_INPUT) throw new Error('Windows only');
    await stepAside();
    fresh = false;
    let front = process.env.NOVA_TEST_INPUT ?? '';
    if (isWindows) {
      const guard = { any: '', not: `if($n -match '${TELEGRAM}'){exit};`, only: `if($n -notmatch '${TELEGRAM}'){exit};` }[telegram];
      const out = await powershell(`${USER32}${telegram === 'only' ? TO_FRONT : ''}$i=[uint32]0;[void][N.U]::GetWindowThreadProcessId([N.U]::GetForegroundWindow(),[ref]$i);$n=(Get-Process -Id $i).ProcessName;'FRONT '+$n;${guard}${script}`, 20_000, false);
      const seen = /^FRONT (.*)$/m.exec(out);
      if (!seen || out.trim() !== seen[0].trim()) throw new Error(out.slice(0, 500));
      front = seen[1].trim();
    }
    const inTelegram = new RegExp(TELEGRAM, 'i').test(front);
    if (telegram === 'not' && inTelegram) throw new Error('Not done: in Telegram only telegram_send may send. Use it, or press esc to leave.');
    if (telegram === 'only' && !inTelegram) throw new Error(`Not done: Telegram is not in front but ${front || 'nothing'}.`);
    lastFront = inTelegram;
    await wait(500);
    return 'Done. Take a screenshot to see the result.';
  };

  const paste = async (text: string, telegram: 'any' | 'only' = 'any') => {
    const before = clipboard.readText();
    host.ownClip(text);
    clipboard.writeText(text);
    try {
      return await input(press('ctrl+v'), telegram);
    } finally {
      host.ownClip(before);
      clipboard.writeText(before);
    }
  };
  const mouse = (x: number, y: number, right = false, double = false) => {
    const dip = { x: Math.round(shot.x + (x / 1000) * (shot.width - 1)), y: Math.round(shot.y + (y / 1000) * (shot.height - 1)) };
    const at = isWindows ? screen.dipToScreenPoint(dip) : dip;
    const [down, up] = right ? [8, 16] : [2, 4];
    const once = `[N.U]::mouse_event(${down},0,0,0,$z);[N.U]::mouse_event(${up},0,0,0,$z);`;
    return `[void][N.U]::SetCursorPos(${at.x},${at.y});Start-Sleep -m 80;${once}${double ? `Start-Sleep -m 60;${once}` : ''}`;
  };

  const tools: Record<string, (args: Args, file: string) => Promise<Answer>> = {
    system_info: async () => ({ text: await systemInfo() }),
    list_folder: async (_args, file) => {
      const entries = (await fs.promises.readdir(file, { withFileTypes: true })).slice(0, 300);
      const lines = await Promise.all(entries.map(async (e) => {
        if (e.isDirectory()) return `${e.name}/`;
        const s = await fs.promises.stat(path.join(file, e.name)).catch(() => null);
        return `${e.name}  ${s ? `${inMb(s.size)}  ${s.mtime.toISOString().slice(0, 10)}` : ''}`;
      }));
      return { text: `${file}\n${lines.join('\n') || '(empty)'}` };
    },
    find_files: async (args, file) => {
      const words = String(args.name ?? '').toLowerCase().replace(/\*/g, ' ').split(/\s+/).filter(Boolean);
      const inText = String(args.contains ?? '').toLowerCase();
      const found: string[] = [];
      for await (const { file: one, entry } of walk(file || places.home, 30)) {
        if (found.length >= 100) break;
        if (!words.every((w) => entry.name.toLowerCase().includes(w))) continue;
        if (inText) {
          if (!entry.isFile() || isSecret(one, places)) continue;
          const s = await fs.promises.stat(one).catch(() => null);
          if (!s || s.size > 2e6 || !(await fs.promises.readFile(one, 'utf8').catch(() => '')).toLowerCase().includes(inText)) continue;
        }
        found.push(entry.isDirectory() ? `${one}${path.sep}` : one);
      }
      return { text: found.join('\n') || 'Nothing found.' };
    },
    read_file: async (_args, file) => {
      const real = await fs.promises.realpath(file);
      if (isSecret(real, places)) return { error: 'secret' };
      const s = await fs.promises.stat(real);
      if (s.isDirectory()) return { error: 'This is a folder; use list_folder.' };
      if (s.size > MAX_FILE) return { error: `Too big to read: ${inMb(s.size)}` };
      return { name: path.basename(real), bytes: await fs.promises.readFile(real) };
    },
    write_file: async (args, file) => {
      const data = args.bytes instanceof Uint8Array ? args.bytes : args.content;
      if (typeof data !== 'string' && !(data instanceof Uint8Array)) return { error: 'content is missing' };
      if (typeof data === 'string' && /\.(docx?|xlsx?|pptx?|pdf|png|jpe?g|zip|rar)$/i.test(file)) return { error: 'This kind of file cannot be written as text. Use .docx, .txt, .csv, .md or .html.' };
      const kept = args.again && data instanceof Uint8Array ? '' : backup(file); // the same presentation, grown
      await fs.promises.mkdir(path.dirname(file), { recursive: true });
      await fs.promises.writeFile(file, data);
      return { text: `Written: ${file}${kept}` };
    },
    edit_file: async (args, file) => {
      const [find, replace] = [String(args.find ?? ''), String(args.replace ?? '')];
      const text = await fs.promises.readFile(file, 'utf8');
      if (text.includes('\0')) return { error: 'Not a text file.' };
      const times = find ? text.split(find).length - 1 : 0;
      if (times !== 1) return { error: `"find" must occur exactly once, but occurs ${times} times.` };
      const kept = backup(file);
      await fs.promises.writeFile(file, text.replace(find, () => replace));
      return { text: `Changed: ${file}${kept}` };
    },
    make_folder: async (_args, file) => {
      await fs.promises.mkdir(file, { recursive: true });
      return { text: `Folder is there: ${file}` };
    },
    move: async (args, file) => {
      let to = fullPath(args.to, places);
      if (!to) return { error: '"to" is missing' };
      if (fs.existsSync(to) && fs.statSync(to).isDirectory()) to = path.join(to, path.basename(file));
      if (fs.existsSync(to)) return { error: `Already exists: ${to}` };
      await fs.promises.mkdir(path.dirname(to), { recursive: true });
      await fs.promises.rename(file, to).catch(async (e) => {
        if (e.code !== 'EXDEV') throw e; // another disk
        await fs.promises.cp(file, to, { recursive: true, errorOnExist: true, force: false });
        await shell.trashItem(file);
      });
      return { text: `Moved to ${to}` };
    },
    delete: async (_args, file) => {
      if (!fs.existsSync(file)) return { error: 'Does not exist.' };
      await shell.trashItem(file);
      return { text: `Moved to the recycle bin: ${file}` };
    },
    open: async (args) => {
      const target = String(args.target ?? '').trim();
      if (!target) return { error: 'target is missing' };
      if (/^https?:\/\//i.test(target)) {
        await shell.openExternal(target);
        return { text: 'Opened in the browser.' };
      }
      if (!/[\\/]/.test(target)) {
        const menu = await programs();
        const want = target.toLowerCase();
        const name = [...menu.keys()].sort((a, b) => a.length - b.length);
        const best = name.find((n) => n.toLowerCase() === want) ?? name.find((n) => n.toLowerCase().includes(want));
        if (best) {
          const problem = await shell.openPath(menu.get(best)!);
          return problem ? { error: problem } : { text: `Started: ${best}` };
        }
        if (!fs.existsSync(fullPath(target, places))) return { error: `No program called "${target}" in the Start menu. Similar: ${name.filter((n) => n.toLowerCase().includes(want.slice(0, 3))).slice(0, 10).join(', ')}` };
      }
      const problem = await shell.openPath(fullPath(target, places));
      return problem ? { error: problem } : { text: 'Opened.' };
    },
    close: async (args) => {
      const target = String(args.target ?? '').trim();
      if (target.length < 2) return { error: 'target is missing' };
      // Like the X of the window: what is not saved is still asked about. Names of windows are not looked at, they hold titles of pages.
      return { text: await powershell(
        `$n=${quoted(target)};$own=${process.pid};$hit=@(Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.Id -ne $own -and $_.ProcessName -ne 'explorer' -and ($_.ProcessName.IndexOf($n,[StringComparison]::OrdinalIgnoreCase) -ge 0 -or ([string]$_.Description).IndexOf($n,[StringComparison]::OrdinalIgnoreCase) -ge 0) });`
        + "if(-not $hit.Count){'No open window of such a program.'}else{$hit|ForEach-Object{$null=$_.CloseMainWindow();'Asked to close: '+$_.ProcessName}}", 20_000, false) };
    },
    volume: async (args) => {
      const level = args.change === undefined ? Number(args.level) : Math.max(0, Math.min(100, (host.volume() ?? NaN) + Number(args.change)));
      if (!(level >= 0 && level <= 100)) return { error: args.change === undefined ? 'level must be 0 to 100' : 'The volume cannot be reached.' };
      if (!host.helper({ c: 'volume', v: level / 100 })) return { error: 'The volume cannot be reached.' };
      host.helper({ c: 'mute', v: level === 0 });
      return { text: `Volume ${level}%` };
    },
    music: async (args) => {
      const what = String(args.do ?? '') as MusicWish;
      if (!['play', 'pause', 'next', 'previous'].includes(what)) return { error: 'do must be play, pause, next or previous' };
      return host.music(what) ? { text: 'Done.' } : { error: 'Nothing is playing in any program.' };
    },
    dark: async (args) => (host.helper({ c: 'dark', v: !!args.on }) ? { text: args.on ? 'Dark theme.' : 'Light theme.' } : { error: 'The theme cannot be reached.' }),
    run: async (args) => {
      const command = String(args.command ?? '').trim();
      return command ? { text: await powershell(command, 600_000) } : { error: 'command is missing' };
    },
    copy_files: async (args) => {
      const files = (Array.isArray(args.paths) ? args.paths : []).map((f) => fullPath(f, places)).filter(Boolean);
      const missing = files.find((f) => !fs.existsSync(f));
      if (!files.length || missing) return { error: missing ? `Does not exist: ${missing}` : 'paths is missing' };
      if (isWindows) {
        const out = await powershell(`Set-Clipboard -LiteralPath ${files.map(quoted).join(',')}`, 20_000, false);
        if (out !== '(no output)') return { error: out.slice(0, 500) };
      }
      return { text: `${files.length} file(s) are on the clipboard; paste them with keys ctrl+v.` };
    },
    telegram_open: async (args) => {
      const to = String(args.to ?? '').trim();
      if (!to) return { error: 'to is missing' };
      if (isWindows && !app.getApplicationNameForProtocol('tg://')) return { error: 'Telegram Desktop is not installed on this computer.' };
      const phone = /^\+[\d\s()-]{9,20}$/.test(to) ? to.replace(/\D/g, '') : '';
      const user = /^(?:@|(?:https?:\/\/)?t\.me\/)([a-z]\w{3,31})\/?$/i.exec(to)?.[1];
      await stepAside();
      if (isWindows) await shell.openExternal(phone ? `tg://resolve?phone=${phone}` : user ? `tg://resolve?domain=${user}` : 'tg://');
      await wait(isWindows ? 2500 : 50);
      draft = false;
      if (!phone && !user) {
        // Out of the open chat first, where the same keys would search inside it.
        await input(`${press('esc')}Start-Sleep -m 250;${press('esc')}Start-Sleep -m 250;${press('ctrl+f')}`, 'only');
        await paste(to, 'only');
        await wait(isWindows ? 1500 : 50);
      }
      return {
        image: await look(),
        text: phone || user ? 'Check in the picture that the right chat is open.' : `Telegram searched for "${to}". Click the right chat in the list, then take a screenshot. If several fit or none does, ask the user which one.`,
      };
    },
    play: async (args) => {
      const what = String(args.what ?? '').trim();
      if (!what) return { error: 'what is missing' };
      host.music(null);
      if (args.site === 'instagram') {
        const user = /^@([\w.]{1,30})$/.exec(what)?.[1];
        await shell.openExternal(user ? `https://www.instagram.com/${user}/reels/` : `https://www.instagram.com/explore/search/keyword/?q=${encodeURIComponent(what)}`);
        return { text: 'Instagram is open in the browser. Take a screenshot and click the right video.' };
      }
      const site = args.site === 'youtube_music' ? 'music.youtube.com' : 'www.youtube.com';
      const given = /^[\w-]{11}$/.test(String(args.id ?? '')) ? String(args.id) : '';
      const videos = given ? [] : await findVideos(what).catch(() => []);
      const id = given || videos[0]?.id;
      if (!id) {
        await shell.openExternal(`https://www.youtube.com/results?search_query=${encodeURIComponent(what)}`);
        return { text: 'The YouTube results are open in the browser, nothing is playing yet. Take a screenshot and click the right one.' };
      }
      await shell.openExternal(`https://${site}/watch?v=${id}`);
      return { text: `Opened in the browser${videos[0] ? `: ${videos[0].title}` : ''}.${videos.length > 1 ? `\nIf that is not the one meant, play again with the id of another:\n${videos.slice(1, 8).map((v) => `${v.id} ${v.title}`).join('\n')}` : ''}` };
    },
    publish: async (args) => {
      const [x, y] = [Number(args.x), Number(args.y)];
      if (!(x >= 0 && x <= 1000 && y >= 0 && y <= 1000)) return { error: 'x and y must be 0 to 1000' };
      await input(mouse(x, y), 'not');
      await wait(2500);
      return { image: await look(), text: 'Clicked. Check in the picture whether it was published before you say so.' };
    },
    telegram_send: async (args) => {
      const [x, y] = [Number(args.x), Number(args.y)];
      const point = args.x !== undefined && x >= 0 && x <= 1000 && y >= 0 && y <= 1000;
      await input(point ? mouse(x, y) : press('enter'), 'only');
      draft = false;
      await wait(800);
      return { image: await look(), text: 'Sent, if the picture shows it in the chat. Check that before you say so.' };
    },
    screenshot: async () => {
      return { image: await look(), text: 'The screen. Positions for click go from 0 to 1000 across and down this picture.' };
    },
    click: async (args) => {
      const [x, y] = [Number(args.x), Number(args.y)];
      if (!(x >= 0 && x <= 1000 && y >= 0 && y <= 1000)) return { error: 'x and y must be 0 to 1000' };
      const script = mouse(x, y, args.button === 'right', !!args.double);
      return { text: await input(script, draft ? 'not' : 'any') };
    },
    type: async (args) => {
      const text = String(args.text ?? '');
      if (!text) return { error: 'text is missing' };
      const done = await paste(text);
      if (lastFront) draft = true;
      return { text: done };
    },
    keys: async (args) => {
      const keys = String(args.keys ?? '').toLowerCase();
      const done = await input(press(keys), /enter|return/.test(keys) ? 'not' : 'any');
      if (lastFront) draft = /v$/.test(keys) || (draft && !/esc/.test(keys));
      return { text: done };
    },
  };

  const mine = (event: Electron.IpcMainInvokeEvent) => event.sender === host.main()?.webContents;
  const stop = () => {
    round += 1;
    if (child) kill(child);
  };
  const back = () => {
    if (hidden && !host.quietly()) host.show();
    hidden = false;
  };

  ipcMain.handle('jarvis-info', (event) => {
    if (!mine(event)) return null;
    let profile = null;
    try {
      profile = JSON.parse(fs.readFileSync(profileFile, 'utf8'));
    } catch {
      // Not learned yet.
    }
    return { home: places.home, folders: folders(), profile };
  });
  ipcMain.handle('jarvis-learn', (event) => (mine(event) ? learn() : null));
  ipcMain.handle('jarvis-do', async (event, tool: string, args: Args, free: boolean, approved: boolean): Promise<Answer> => {
    if (!mine(event)) return { error: 'refused' };
    const level = levelOf(tool, args, places);
    if (level === 'never') return { error: tools[tool] ? 'secret' : `There is no tool "${tool}".` };
    // What is agreed to has to be what the picture shows.
    if (level === 'send' && !fresh) return { error: 'Take a screenshot first, so that the user can see what is about to go out.' };
    if (!approved && (level === 'risky' || level === 'send' || (level === 'change' && !free) || (level === 'screen' && !screenAllowed))) {
      back();
      return { ask: level };
    }
    if (level === 'screen') screenAllowed = true;
    const file = fullPath(args.path, places);
    if (!file && ['list_folder', 'read_file', 'write_file', 'edit_file', 'make_folder', 'move', 'delete'].includes(tool)) return { error: 'path is missing' };
    try {
      return await tools[tool](args, file);
    } catch (e) {
      return { error: String((e as Error)?.message ?? e).slice(0, 1000) };
    }
  });
  ipcMain.on('jarvis-back', back);
  ipcMain.on('jarvis-show', host.show);
  ipcMain.on('jarvis-stop', stop);
  /** While a task runs, Ctrl+Alt+J ends it from any program. */
  ipcMain.on('jarvis-busy', (_event, on: boolean) => {
    screenAllowed = false;
    fresh = false;
    globalShortcut.unregister('CommandOrControl+Alt+J');
    if (on) {
      globalShortcut.register('CommandOrControl+Alt+J', () => {
        stop();
        host.main()?.webContents.send('jarvis-stopped');
        back();
      });
    } else back();
  });
  app.on('will-quit', stop);
};
