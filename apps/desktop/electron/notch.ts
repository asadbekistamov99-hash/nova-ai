import {
  app, BrowserWindow, clipboard, globalShortcut, ipcMain, nativeImage, Notification, powerSaveBlocker, screen, shell as os_shell,
} from 'electron';
import { musicKeeper, Playing } from './music';
import { ChildProcess, execFile, spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { applyDeskSettings, closeDesk, deskMessage, DeskSettings, setUpDesk } from './desk';
import { PhoneShare, sharePhone } from './phone';

export interface NotchSettings extends DeskSettings { notchEnabled: boolean; notchHideFullscreen: boolean }
interface Host {
  load(win: BrowserWindow, view: 'notch' | 'clock' | 'captions'): void;
  main(): BrowserWindow | null;
  showMain(): void;
  settings(): NotchSettings & { language: 'uz' | 'en' | 'ru' };
}

const PHONE_LABELS = {
  uz: { fromPc: 'Kompyuterdagi fayllar', none: "Hozircha fayl yo'q", toPc: 'Kompyuterga fayl yuborish' },
  en: { fromPc: 'Files from the computer', none: 'No files yet', toPc: 'Send files to the computer' },
  ru: { fromPc: 'Файлы с компьютера', none: 'Файлов пока нет', toPc: 'Отправить файлы на компьютер' },
};

let host: Host;
let win: BrowserWindow | null = null;
let size = { width: 220, height: 34 };
let expanded = false;
let fullscreen = false;
let onDesktop = false;
let capturing = false;
let lastState: unknown = null;
let lastArt: unknown = null;

const send = (channel: string, value?: unknown) => win && !win.isDestroyed() && win.webContents.send(channel, value);

// ---------------------------------------------------------------- window
const place = () => {
  if (!win || win.isDestroyed()) return;
  const { bounds } = screen.getPrimaryDisplay();
  win.setBounds({
    x: Math.round(bounds.x + (bounds.width - size.width) / 2), y: bounds.y, width: size.width, height: size.height,
  });
};
const refresh = () => {
  if (!win || win.isDestroyed()) return;
  if (capturing || (fullscreen && host.settings().notchHideFullscreen && !expanded)) win.hide();
  else if (!win.isVisible()) {
    win.showInactive();
    win.setAlwaysOnTop(true, 'screen-saver');
  }
};

const raise = () => {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  refresh();
  if (!win.isVisible()) return;
  win.setAlwaysOnTop(true, 'screen-saver');
  win.moveTop();
};

const open = () => {
  if (win) return;
  win = new BrowserWindow({
    ...size, show: false, frame: false, transparent: true, resizable: false, maximizable: false, minimizable: false,
    fullscreenable: false, skipTaskbar: true, hasShadow: false, alwaysOnTop: true, type: process.platform === 'win32' ? 'toolbar' : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false,
    },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.once('ready-to-show', () => {
    place();
    refresh();
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault()); // a file dropped beside the card must not replace it
  win.on('closed', () => {
    win = null;
    expanded = false;
  });
  host.load(win, 'notch');
  command({ c: 'watch', v: true });
};
const close = () => {
  win?.destroy();
  win = null;
  command({ c: 'watch', v: false });
  fullscreen = false;
  share?.close();
};
export const applyNotchSettings = () => {
  wanted = true;
  startHelper();
  if (host.settings().notchEnabled) open();
  else close();
  refresh();
  applyDeskSettings();
};
/** The notch must not be in the picture; tells whether it was. */
export const hideNotchForCapture = (on: boolean): boolean => {
  const seen = !!win?.isVisible();
  capturing = on;
  refresh();
  return seen;
};
/** Nova is at work in the notch, and the window of the app stays as it is. */
let novaActive = false;
export const novaInNotch = () => novaActive && !!win;
const keeper = musicKeeper(() => (lastState as { media?: Playing | null } | null)?.media ?? null, (c) => command(c));
export const music = keeper.wish;
export const volumeNow = (): number | null => {
  const now = (lastState as { volume?: number } | null)?.volume ?? -1;
  return now < 0 ? null : Math.round(now * 100);
};

export const toggleNotch = () => {
  if (!win) return;
  win.show();
  win.focus();
  send('notch-toggle');
};

// Closing is decided here: a window gets no reliable event when a fast pointer leaves it.
let outside = 0;
/** Opened with the keys, the card waits for the pointer: it cannot leave before it has come. */
let visited = false;
setInterval(() => {
  if (!expanded || !win || win.isDestroyed()) return;
  const p = screen.getCursorScreenPoint();
  const b = win.getBounds();
  const inside = p.x >= b.x && p.x < b.x + b.width && p.y >= b.y - 1 && p.y < b.y + b.height;
  visited ||= inside;
  outside = inside ? 0 : outside + 1;
  if (visited && outside === 3) send('notch-left');
}, 150);

// --------------------------------------------------------- Windows helper
let helper: ChildProcess | null = null;
let restarts = 0;
let wanted = false;
const stopHelper = () => {
  const old = helper;
  helper = null;
  old?.stdin?.end();
};
const startHelper = () => {
  if (helper || process.platform !== 'win32') return;
  // PowerShell cannot read inside app.asar.
  const script = path.join(app.getPath('userData'), 'helper.ps1');
  fs.writeFileSync(script, fs.readFileSync(path.join(__dirname, 'helper.ps1')));
  const child = spawn(
    path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, '-Owner', String(process.pid), '-Data', app.getPath('userData')],
    { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] },
  );
  helper = child;
  let rest = '';
  child.stdin!.on('error', () => undefined);
  child.stdout!.setEncoding('utf8').on('data', (chunk: string) => {
    const lines = (rest + chunk).split('\n');
    rest = lines.pop()!;
    for (const line of lines) {
      let m: any;
      try {
        m = JSON.parse(line);
      } catch {
        continue;
      }
      deskMessage(m);
      if (m.t === 'ready' && !win) command({ c: 'watch', v: false });
      if (m.t === 'state') {
        restarts = 0;
        lastState = m;
        send('notch-state', m);
        if (m.fullscreen !== fullscreen) {
          fullscreen = m.fullscreen;
          refresh();
        }
        // Going to the desktop can put it behind or away.
        if (m.desktop && !onDesktop) raise();
        onDesktop = m.desktop;
      } else if (m.t === 'art') {
        lastArt = m.data;
        send('notch-art', m.data);
      } else if (m.t === 'log') console.log('helper:', m.text);
    }
  });
  child.on('error', () => undefined);
  child.on('close', () => {
    if (helper !== child) return;
    helper = null;
    if (wanted && (restarts += 1) <= 3) setTimeout(() => wanted && startHelper(), 3000);
  });
};
/** One command for the helper; false when there is none. */
export const command = (c: unknown): boolean => {
  if (!helper?.stdin?.writable) return false;
  helper.stdin.write(`${JSON.stringify(c)}\n`);
  return true;
};
export const toggleMic = () => {
  const mic = (lastState as { mic?: number } | null)?.mic;
  if (mic === 0 || mic === 1) {
    command({ c: 'mic', v: mic === 0 });
    send('notch-flash', mic === 0 ? 'micOff' : 'micOn');
  }
};

// ------------------------------------------------------------- file shelf
interface ShelfFile { path: string; name: string; size: number; icon: string }
let shelf: ShelfFile[] = [];
const shelfFile = () => path.join(app.getPath('userData'), 'shelf.json');
const sendShelf = () => {
  send('notch-shelf', shelf);
  fs.promises.writeFile(shelfFile(), JSON.stringify(shelf.map((f) => f.path))).catch(() => undefined);
};
const addFiles = async (paths: string[]) => {
  for (const p of paths) {
    try {
      const info = await fs.promises.stat(p);
      if (!info.isFile() || shelf.some((f) => f.path === p)) continue;
      const icon = await app.getFileIcon(p, { size: 'normal' }).then((i) => i.toDataURL(), () => '');
      shelf = [...shelf, { path: p, name: path.basename(p), size: info.size, icon }].slice(-50);
    } catch {
      // Moved or deleted since.
    }
  }
  sendShelf();
};
let share: PhoneShare | null = null;

// ------------------------------------------------------------ system load
let before = os.cpus();
const systemLoad = async () => {
  const now = os.cpus();
  let busy = 0;
  let total = 0;
  now.forEach((c, i) => {
    const a = c.times;
    const b = before[i]?.times ?? a;
    const all = a.user + a.nice + a.sys + a.irq + a.idle - (b.user + b.nice + b.sys + b.irq + b.idle);
    total += all;
    busy += all - (a.idle - b.idle);
  });
  before = now;
  const disk = await fs.promises.statfs(os.homedir()).catch(() => null);
  return {
    cpu: total ? busy / total : 0,
    memory: 1 - os.freemem() / os.totalmem(), memoryTotal: os.totalmem(),
    disk: disk ? 1 - disk.bavail / disk.blocks : 0, diskFree: disk ? disk.bavail * disk.bsize : 0,
    uptime: os.uptime(),
  };
};

let awake: number | null = null;

export const setUpNotch = (h: Host) => {
  host = h;
  const fromNotch = (e: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent) => e.sender === win?.webContents;

  ipcMain.on('notch-size', (e, next: { width: number; height: number; expanded: boolean }) => {
    if (!fromNotch(e)) return;
    size = { width: Math.min(900, Math.max(40, Math.round(next.width))), height: Math.min(600, Math.max(4, Math.round(next.height))) };
    if (next.expanded && !expanded) visited = false;
    expanded = next.expanded;
    outside = 0;
    place();
    if (!expanded) win?.blur();
    refresh();
  });
  ipcMain.handle('notch-start', async () => {
    if (!shelf.length) {
      const saved = await fs.promises.readFile(shelfFile(), 'utf8').then(JSON.parse).catch(() => []);
      if (Array.isArray(saved)) await addFiles(saved.filter((p) => typeof p === 'string'));
    }
    return { state: lastState, art: lastArt, shelf, windows: process.platform === 'win32', awake: awake !== null };
  });
  ipcMain.handle('nova-quiet', (e, on: boolean) => e.sender === h.main()?.webContents && keeper.quiet(on));
  ipcMain.on('nova-bar', (e, bar: { active: boolean }) => {
    if (e.sender !== h.main()?.webContents) return;
    if (win && !win.isDestroyed() && bar.active !== novaActive) {
      // Its buttons must not take the keyboard from the program Nova works in.
      if (bar.active) win.blur();
      win.setFocusable(!bar.active);
      win.setAlwaysOnTop(true, 'screen-saver');
    }
    novaActive = bar.active;
    send('nova-bar', bar);
  });
  ipcMain.on('nova-act', (e, act) => fromNotch(e) && h.main()?.webContents.send('nova-act', act));
  ipcMain.on('notch-command', (e, c) => fromNotch(e) && command(c));
  ipcMain.handle('notch-load', systemLoad);
  ipcMain.on('notch-copy', (_e, text: string) => clipboard.writeText(text));
  ipcMain.handle('notch-awake', (_e, on: boolean) => {
    if (on && awake === null) awake = powerSaveBlocker.start('prevent-display-sleep');
    if (!on && awake !== null) {
      powerSaveBlocker.stop(awake);
      awake = null;
    }
    return awake !== null;
  });
  ipcMain.on('notch-lock', () => {
    if (process.platform === 'win32') execFile('rundll32.exe', ['user32.dll,LockWorkStation']);
  });
  ipcMain.on('notch-alert', (_e, title: string, body: string) => {
    if (Notification.isSupported()) new Notification({ title, body }).show();
  });

  // A reminder: on the notch, and as a message of Windows that brings the app up.
  ipcMain.on('remind', (_e, title: string, body: string) => {
    send('notch-flash', `text:${body}`);
    if (!Notification.isSupported()) return;
    const note = new Notification({ title, body });
    note.on('click', h.showMain);
    note.show();
  });

  ipcMain.on('shelf-add', (e, paths: string[]) => fromNotch(e) && addFiles(paths));
  ipcMain.on('shelf-remove', (_e, p: string | null) => {
    shelf = p ? shelf.filter((f) => f.path !== p) : [];
    sendShelf();
  });
  const known = (p: string) => shelf.some((f) => f.path === p);
  ipcMain.on('shelf-open', (_e, p: string) => known(p) && os_shell.showItemInFolder(p));
  ipcMain.on('shelf-drag', async (e, p: string) => {
    if (!known(p) || !fs.existsSync(p)) return;
    const icon = await app.getFileIcon(p, { size: 'normal' }).catch(() => nativeImage.createEmpty());
    if (!icon.isEmpty()) e.sender.startDrag({ file: p, icon });
  });
  // Hands a file to a module of the main window.
  ipcMain.handle('shelf-send', async (_e, p: string, module: 'file_ai' | 'test_master' | 'ocr') => {
    const file = shelf.find((f) => f.path === p);
    if (!file || file.size > 200 * 1024 ** 2) return false;
    const bytes = await fs.promises.readFile(p).catch(() => null);
    if (!bytes) return false;
    h.showMain();
    h.main()?.webContents.send('file-for-module', { name: file.name, bytes: new Uint8Array(bytes), module });
    return true;
  });
  ipcMain.on('main-command', (_e, text: string) => {
    h.showMain();
    h.main()?.webContents.send('run-command', text);
  });

  ipcMain.handle('phone-share', async (_e, on: boolean) => {
    share?.close();
    share = null;
    if (!on) return null;
    try {
      const mine: PhoneShare = await sharePhone(
        () => shelf.map((f) => f.path), path.join(app.getPath('downloads'), 'NOVA AI'), PHONE_LABELS[h.settings().language],
        (file) => {
          addFiles([file]);
          send('notch-flash', 'received');
        },
        () => share === mine && send('phone-closed'),
      );
      share = mine;
      return mine.url;
    } catch {
      return null;
    }
  });

  screen.on('display-metrics-changed', place);
  screen.on('display-added', place);
  screen.on('display-removed', place);
  globalShortcut.register('CommandOrControl+Alt+N', toggleNotch);
  globalShortcut.register('CommandOrControl+Alt+X', toggleMic);
  setUpDesk({ load: h.load, settings: h.settings, command });
  app.on('will-quit', (e) => {
    wanted = false;
    closeDesk();
    close();
    const last = helper;
    stopHelper();
    if (!last) return;
    // Windows would end the helper together with the app, before it has put the pointers back.
    e.preventDefault();
    const end = () => app.exit(0);
    last.once('close', end);
    setTimeout(end, 3000);
  });
};
