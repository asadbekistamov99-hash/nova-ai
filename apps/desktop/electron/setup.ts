import { app, BrowserWindow, dialog, ipcMain, screen, shell } from 'electron';
import { execFile, spawn } from 'child_process';
import packed from 'fs';
import fs from 'original-fs'; // the usual one takes app.asar for a folder
import os from 'os';
import path from 'path';

/** Installs the app into a folder of the person's choice, or takes it off again. */
const NAME = 'NOVA AI';
const APP_ID = 'com.nova.ai';
const EXE = path.basename(process.execPath);
const LIST = 'installed-files.json';
const KEY = `HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${NAME}`;
const isWindows = process.platform === 'win32';
const removing = process.argv.includes('--uninstall');
const source = path.dirname(process.execPath);

interface Choice { dir: string; desktop: boolean; menu: boolean; autoStart: boolean; language: string }
interface FileEntry { name: string; size: number }

const system = (name: string) => path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', name);
const run = (file: string, args: string[]) =>
  new Promise<string | null>((resolve) => {
    if (!isWindows) return resolve(null);
    execFile(system(file), args, { windowsHide: true, timeout: 15000 }, (error, out) => resolve(error ? null : String(out)));
  });

const userData = app.getPath('userData'); // the app's own, before this window gets another
app.setPath('userData', path.join(app.getPath('temp'), 'nova-ai-setup'));
app.setAppUserModelId(APP_ID);

const shortcuts = () => ({
  desktop: path.join(app.getPath('desktop'), `${NAME}.lnk`),
  menu: path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', `${NAME}.lnk`),
});

/** Always a folder of its own: whatever else lies in the chosen one is not ours. */
const ownFolder = (dir: string) => (path.basename(dir).toLowerCase() === NAME.toLowerCase() ? dir : path.join(dir, NAME));
const inside = (child: string, parent: string) => {
  const way = path.relative(parent, child);
  return !way || (!way.startsWith('..') && !path.isAbsolute(way));
};
const freeSpace = async (dir: string): Promise<number | null> => {
  for (let d = path.resolve(dir); ; d = path.dirname(d)) {
    try {
      const s = await fs.promises.statfs(d);
      return s.bavail * s.bsize;
    } catch {
      if (path.dirname(d) === d) return null;
    }
  }
};
const filesOf = async (root: string, below = ''): Promise<FileEntry[]> => {
  const found: FileEntry[] = [];
  for (const entry of await fs.promises.readdir(path.join(root, below), { withFileTypes: true })) {
    const name = path.join(below, entry.name);
    if (entry.isDirectory()) found.push(...(await filesOf(root, name)));
    else if (name !== LIST) found.push({ name, size: (await fs.promises.stat(path.join(root, name))).size });
  }
  return found;
};
const readList = async (dir: string): Promise<string[]> => {
  try {
    const list: unknown = JSON.parse(await fs.promises.readFile(path.join(dir, LIST), 'utf8'));
    return Array.isArray(list) ? list.filter((n): n is string => typeof n === 'string' && !path.isAbsolute(n) && inside(path.resolve(dir, n), dir)) : [];
  } catch {
    return [];
  }
};
/** Every copy but this one and its helper processes. */
const stopApp = () => run('taskkill.exe', ['/F', '/IM', EXE, ...[process.pid, ...app.getAppMetrics().map((m) => m.pid)].flatMap((pid) => ['/FI', `PID ne ${pid}`])]);
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

const previousFolder = async () => {
  const dir = /InstallLocation\s+REG_SZ\s+(.+)/.exec((await run('reg.exe', ['query', KEY, '/v', 'InstallLocation'])) ?? '')?.[1].trim();
  return dir && fs.existsSync(path.join(dir, LIST)) ? dir : undefined; // gone, or its name came out garbled
};

let window: BrowserWindow | null = null;
let busy = false;
let installed = '';

const install = async (choice: Choice) => {
  const dir = path.resolve(ownFolder(choice.dir));
  if (!path.isAbsolute(choice.dir) || !fs.existsSync(path.parse(dir).root) || inside(dir, source) || inside(source, dir)) throw new Error('folder');
  const files = await filesOf(source);
  const total = files.reduce((sum, f) => sum + f.size, 0);
  const old = await readList(dir);
  try {
    await fs.promises.mkdir(dir, { recursive: true });
    const probe = path.join(dir, '.nova-test');
    await fs.promises.writeFile(probe, '');
    await fs.promises.rm(probe);
  } catch {
    throw new Error('folder');
  }
  const free = await freeSpace(dir);
  if (free !== null && !old.length && free < total * 1.05) throw new Error('space');

  await stopApp();
  if (isWindows) await pause(700);
  let done = 0;
  for (const f of files) {
    const target = path.join(dir, f.name);
    await fs.promises.mkdir(path.dirname(target), { recursive: true });
    for (let attempt = 1; ; attempt += 1) {
      try {
        await fs.promises.copyFile(path.join(source, f.name), target);
        break;
      } catch (error) {
        // An antivirus or the app just closed may hold a file for a moment.
        if (attempt === 8) throw Object.assign(new Error('copy'), { cause: error });
        await pause(500);
      }
    }
    done += f.size;
    window?.webContents.send('setup-progress', done / total);
  }
  // What only the previous version had goes; files that were never ours are not in its list.
  const names = files.map((f) => f.name);
  for (const name of old) if (!names.includes(name)) await fs.promises.rm(path.join(dir, name), { force: true }).catch(() => undefined);
  await fs.promises.writeFile(path.join(dir, LIST), JSON.stringify(names));

  const exe = path.join(dir, EXE);
  if (isWindows) {
    const place = shortcuts();
    for (const kind of ['desktop', 'menu'] as const) {
      if (choice[kind]) shell.writeShortcutLink(place[kind], { target: exe, cwd: dir, icon: exe, iconIndex: 0, appUserModelId: APP_ID, description: NAME });
      else await fs.promises.rm(place[kind], { force: true }).catch(() => undefined);
    }
    const set = (name: string, value: string, type = 'REG_SZ') => run('reg.exe', ['add', KEY, '/v', name, '/t', type, '/d', value, '/f']);
    await set('DisplayName', NAME);
    await set('DisplayVersion', app.getVersion());
    await set('Publisher', NAME);
    await set('DisplayIcon', exe);
    await set('InstallLocation', dir);
    await set('UninstallString', `"${exe}" --uninstall`);
    await set('EstimatedSize', String(Math.round(total / 1024)), 'REG_DWORD');
    await set('NoModify', '1', 'REG_DWORD');
    await set('NoRepair', '1', 'REG_DWORD');
  }
  // The app takes these over when it starts.
  await fs.promises.mkdir(userData, { recursive: true });
  await fs.promises.writeFile(path.join(userData, 'first-start.json'), JSON.stringify({ language: choice.language, autoStart: choice.autoStart }));
  installed = exe;
};

/** A program cannot delete itself, so this waits for it to close; it touches only files from the list. */
const CLEANER = `param([int]$Id, [string]$Dir)
try { Wait-Process -Id $Id -Timeout 3600 -ErrorAction Stop } catch { }
$list = Join-Path $Dir '${LIST}'
$names = @(Get-Content -LiteralPath $list -Raw -Encoding UTF8 | ConvertFrom-Json | ForEach-Object { $_ })
for ($i = 0; $i -lt 20; $i++) {
  Start-Sleep -Milliseconds 500
  $left = @($names | ForEach-Object { Join-Path $Dir $_ } | Where-Object { Test-Path -LiteralPath $_ })
  if (-not $left.Count) { break }
  $left | ForEach-Object { Remove-Item -LiteralPath $_ -Force -ErrorAction SilentlyContinue }
}
Remove-Item -LiteralPath $list -Force -ErrorAction SilentlyContinue
$names | ForEach-Object { $d = Split-Path $_; while ($d) { $d; $d = Split-Path $d } } | Sort-Object -Unique | Sort-Object Length -Descending | ForEach-Object {
  $folder = Join-Path $Dir $_
  if ((Test-Path -LiteralPath $folder) -and -not @(Get-ChildItem -LiteralPath $folder -Force).Count) { Remove-Item -LiteralPath $folder -Force -ErrorAction SilentlyContinue }
}
if (-not @(Get-ChildItem -LiteralPath $Dir -Force).Count) { Remove-Item -LiteralPath $Dir -Force -ErrorAction SilentlyContinue }
Remove-Item -LiteralPath $PSCommandPath -Force -ErrorAction SilentlyContinue
`;
const powershell = system('WindowsPowerShell\\v1.0\\powershell.exe');
const SCRIPT = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass'];

/** Wallpaper, pointers, pointer speed and light or dark theme as they were before the app; it may not hold up the removal. */
const restoreLook = async () => {
  const script = path.join(os.tmpdir(), `nova-ai-restore-${process.pid}.ps1`);
  try {
    await fs.promises.writeFile(script, packed.readFileSync(path.join(__dirname, 'helper.ps1')));
    await new Promise<void>((done) => {
      execFile(powershell, [...SCRIPT, '-File', script, '-Data', userData, '-Restore'], { windowsHide: true, timeout: 30_000 }, () => done());
    });
  } catch { /* the rest still goes */ } finally {
    await fs.promises.rm(script, { force: true }).catch(() => undefined);
  }
};

const uninstall = async () => {
  if (!(await readList(source)).length) throw new Error('list');
  await stopApp();
  if (isWindows) {
    await restoreLook();
    for (const link of Object.values(shortcuts())) await fs.promises.rm(link, { force: true }).catch(() => undefined);
    await run('reg.exe', ['delete', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', '/v', APP_ID, '/f']);
    await run('reg.exe', ['delete', KEY, '/f']);
  }
  const script = path.join(os.tmpdir(), `nova-ai-remove-${process.pid}.ps1`);
  await fs.promises.writeFile(script, `\ufeff${CLEANER}`);
  if (isWindows) {
    // Windows ends our own children together with us, but not theirs; and PowerShell wants a console, which a detached one lacks.
    const quoted = (s: string) => `'${s.replace(/['‘’‚‛]/g, '$&$&')}'`;
    const start = `Start-Process -FilePath ${quoted(powershell)} -WindowStyle Hidden -WorkingDirectory ${quoted(os.tmpdir())} -ArgumentList ${quoted(`${SCRIPT.join(' ')} -File "${script}" -Id ${process.pid} -Dir "${source}"`)}`;
    await new Promise<void>((done) => {
      execFile(powershell, [...SCRIPT, '-EncodedCommand', Buffer.from(start, 'utf16le').toString('base64')], { windowsHide: true, timeout: 30_000 }, () => done());
    });
  } else if (process.env.NOVA_TEST_PWSH) {
    spawn(process.env.NOVA_TEST_PWSH, [...SCRIPT, '-File', script, '-Id', String(process.pid), '-Dir', source], { cwd: os.tmpdir(), detached: true, stdio: 'ignore' }).unref();
  }
};

const guarded = async (work: () => Promise<void>) => {
  if (busy) return 'busy';
  busy = true;
  try {
    await work();
    return '';
  } catch (error) {
    const reason = (error as Error).message;
    return ['folder', 'space', 'copy', 'list'].includes(reason) ? reason : 'copy';
  } finally {
    busy = false;
  }
};

ipcMain.on('first-start', (e) => { e.returnValue = null; });
ipcMain.handle('setup-info', async () => {
  const dir = (await previousFolder()) ?? path.join(process.env.LOCALAPPDATA ?? app.getPath('home'), 'Programs', NAME);
  const size = (await filesOf(source)).reduce((sum, f) => sum + f.size, 0);
  return { removing, dir: removing ? source : dir, size, free: await freeSpace(dir), locale: app.getLocale(), version: app.getVersion(), update: !removing && !!(await previousFolder()) };
});
ipcMain.handle('setup-pick', async (_e, current: string) => {
  const start = [current, path.dirname(current)].find((d) => fs.existsSync(d));
  const { filePaths } = await dialog.showOpenDialog(window!, { properties: ['openDirectory', 'createDirectory'], defaultPath: start });
  if (!filePaths[0]) return null;
  const dir = ownFolder(filePaths[0]);
  return { dir, free: await freeSpace(dir) };
});
ipcMain.handle('setup-install', (_e, choice: Choice) => guarded(() => install(choice)));
ipcMain.handle('setup-uninstall', () => guarded(uninstall));
ipcMain.on('setup-launch', () => {
  if (!installed) return;
  // Without the marks of this package, or the installed app would think it is the installer again.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('PORTABLE_EXECUTABLE')));
  spawn(installed, [], { cwd: path.dirname(installed), env, detached: true, stdio: 'ignore' }).unref();
  app.quit();
});
ipcMain.on('setup-close', () => !busy && app.quit());

if (!app.requestSingleInstanceLock()) app.exit(0);
app.on('second-instance', () => window?.show());
app.on('window-all-closed', () => app.quit());
app.whenReady().then(() => {
  const { workArea } = screen.getPrimaryDisplay();
  window = new BrowserWindow({
    width: Math.min(760, workArea.width), height: Math.min(470, workArea.height), frame: false, resizable: false, maximizable: false, fullscreenable: false,
    transparent: true, title: NAME, show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  window.on('close', (e) => busy && e.preventDefault());
  window.once('ready-to-show', () => window?.show());
  window.webContents.on('will-navigate', (e) => e.preventDefault());
  window.loadFile(path.resolve(__dirname, '../dist/index.html'), { query: { setup: '1' } });
});
