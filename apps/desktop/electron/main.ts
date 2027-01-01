import {
  dialog,
  app, BrowserWindow, clipboard, desktopCapturer, globalShortcut, ipcMain, Menu, nativeImage, screen, session, Tray,
} from 'electron';
import { execFile, execFileSync } from 'child_process';
import path from 'path';
import fs from 'fs';
import WordExtractor from 'word-extractor';
import { setUpCaptions } from './captions';
import { setUpSpeechModel } from './speech';
import { applyNotchSettings, command, hideNotchForCapture, music, novaInNotch, setUpNotch, volumeNow } from './notch';
import { setUpJarvis } from './jarvis';
import { disposeOcr, recognise } from './ocr';

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;

type Lang = 'uz' | 'en' | 'ru';
/** Kept in step with the renderer, which owns and stores the settings. */
const shell = { language: 'en' as Lang, privacyMode: false, autoStart: false, clipboardHistory: false, notchEnabled: false, notchHideFullscreen: true, clockEnabled: false, clockPlace: 'tl', cursorShape: '' };

const TRAY_LABELS: Record<Lang, Record<string, string>> = {
  uz: { open: 'NOVA AI\'ni ochish', voice: 'Ovozli kiritish', screenshot: 'Skrinshot', clipboard: 'Xotira buferi', privacy: 'Maxfiy rejim', settings: 'Sozlamalar', exit: 'Chiqish' },
  en: { open: 'Open NOVA AI', voice: 'Voice typing', screenshot: 'Screenshot', clipboard: 'Clipboard', privacy: 'Private mode', settings: 'Settings', exit: 'Exit' },
  ru: { open: 'Открыть NOVA AI', voice: 'Голосовой ввод', screenshot: 'Снимок экрана', clipboard: 'Буфер обмена', privacy: 'Приватный режим', settings: 'Настройки', exit: 'Выход' },
};

const showWindow = () => {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
};
const openModule = (name: string) => {
  showWindow();
  mainWindow?.webContents.send('shortcut-triggered', name);
};

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Takes the screen under the cursor with this app's own window out of the way. */
const captureScreen = async (): Promise<string> => {
  const visible = !!mainWindow?.isVisible() && !mainWindow.isMinimized();
  if (visible) mainWindow!.hide();
  if (hideNotchForCapture(true) || visible) await wait(300); // the desktop needs a moment to repaint
  try {
    const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: {
        width: Math.round(display.size.width * display.scaleFactor),
        height: Math.round(display.size.height * display.scaleFactor),
      },
    });
    const source = sources.find((x) => x.display_id === String(display.id)) ?? sources[0];
    if (!source || source.thumbnail.isEmpty()) throw new Error('capture-failed');
    return source.thumbnail.toDataURL();
  } finally {
    hideNotchForCapture(false);
    if (visible) showWindow();
  }
};

const screenshotToModule = async () => {
  try {
    const image = await captureScreen();
    openModule('screenshot');
    mainWindow?.webContents.send('screenshot-taken', image);
  } catch {
    openModule('screenshot');
  }
};

function updateTrayMenu() {
  const l = TRAY_LABELS[shell.language];
  tray?.setContextMenu(
    Menu.buildFromTemplate([
      { label: l.open, click: showWindow },
      { label: l.voice, click: () => openModule('voice') },
      { label: l.screenshot, click: screenshotToModule },
      { label: l.clipboard, click: () => openModule('clipboard') },
      { type: 'separator' },
      {
        label: l.privacy,
        type: 'checkbox',
        checked: shell.privacyMode,
        click: (item) => mainWindow?.webContents.send('toggle-private-mode', item.checked),
      },
      { label: l.settings, click: () => openModule('settings') },
      { type: 'separator' },
      {
        label: l.exit,
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]),
  );
}

// ------------------------------------------------------------ clipboard history
/** Password managers mark what they copy so that history tools skip it. */
const isMarkedSecret = () =>
  ['ExcludeClipboardContentFromMonitorProcessing', 'Clipboard Viewer Ignore', 'org.nspasteboard.ConcealedType'].some((f) =>
    clipboard.has(f),
  );
let lastClip: string | null = null;
setInterval(() => {
  if (!shell.clipboardHistory || !mainWindow) {
    lastClip = null;
    return;
  }
  const text = clipboard.readText();
  if (lastClip === null) lastClip = text; // what was there before history was switched on is not recorded
  if (text === lastClip) return;
  lastClip = text;
  if (text.trim() && !isMarkedSecret()) mainWindow.webContents.send('clipboard-text', text);
}, 800);

function createTray() {
  const icon = nativeImage.createFromPath(path.resolve(__dirname, '../dist/icon.png')).resize({ width: 32, height: 32, quality: 'best' });
  tray = new Tray(icon);
  tray.setToolTip('NOVA AI - Your Intelligent Companion');

  updateTrayMenu();
  tray.on('double-click', showWindow);
}

/** Every window shows the same page; the query says which part of it. */
const loadPage = (window: BrowserWindow, view = '') => {
  const file = path.resolve(__dirname, '../dist/index.html');
  const query: Record<string, string> = view ? { [view]: '1' } : {};
  if (!process.env.VITE_DEV_SERVER_URL && fs.existsSync(file)) window.loadFile(file, { query });
  else window.loadURL(`${process.env.VITE_DEV_SERVER_URL ?? 'http://localhost:5173'}${view ? `?${view}=1` : ''}`);
};

// What was chosen in the installer goes to the main window once.
const firstStart = () => path.join(app.getPath('userData'), 'first-start.json');
ipcMain.on('first-start', (event) => {
  let chosen: unknown = null;
  try {
    if (event.sender === mainWindow?.webContents) chosen = JSON.parse(fs.readFileSync(firstStart(), 'utf8'));
  } catch {
    // Not the first start.
  }
  event.returnValue = chosen; // only the first value given is sent
});

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1240,
    height: 800,
    minWidth: 1024,
    minHeight: 700,
    frame: false,
    backgroundColor: '#040814',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false, // recording goes on while the window is hidden
    },
  });

  loadPage(mainWindow);
  mainWindow.webContents.once('did-finish-load', () => fs.rmSync(firstStart(), { force: true }));

  mainWindow.once('ready-to-show', () => {
    if (!process.argv.includes('--hidden')) mainWindow?.show();
  });

  // The page keeps running while hidden (recording), so it is told when nobody can see it.
  const win = mainWindow;
  const seen = () => !win.isDestroyed() && win.webContents.send('window-seen', win.isVisible() && !win.isMinimized());
  for (const event of ['show', 'hide', 'minimize', 'restore'] as const) win.on(event as 'show', seen);
  win.webContents.on('did-finish-load', seen);

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });
}

// IPC Window Controls (fixed handlers)
ipcMain.on('window-minimize', () => {
  if (mainWindow) {
    mainWindow.minimize();
  }
});

ipcMain.on('window-maximize', () => {
  if (mainWindow) {
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow.maximize();
    }
  }
});

ipcMain.on('window-close', () => {
  if (mainWindow) {
    mainWindow.hide();
  }
});

// Old binary .doc files need Node, so the renderer sends their bytes here.
ipcMain.handle('read-doc', async (_event, bytes: Uint8Array) => {
  const doc = await new WordExtractor().extract(Buffer.from(bytes));
  return doc.getBody();
});

ipcMain.handle('ocr', (_event, image: Uint8Array, langs: string[]) => recognise(Buffer.from(image), langs));
ipcMain.handle('capture-screen', captureScreen);
ipcMain.handle('list-windows', async () => {
  const own = mainWindow?.getMediaSourceId();
  const sources = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 1920, height: 1200 } });
  return sources
    .filter((x) => x.id !== own && !x.thumbnail.isEmpty())
    .map((x) => ({ id: x.id, name: x.name, image: x.thumbnail.toDataURL() }));
});

/** Pastes text into the window that was active before this one. Windows only. */
ipcMain.handle('type-text', async (_event, text: string) => {
  clipboard.writeText(text);
  lastClip = text; // our own copy is not history
  if (process.platform !== 'win32') return false;
  mainWindow?.minimize(); // minimising hands the focus back to the previous window
  await wait(350);
  return new Promise<boolean>((resolve) =>
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', "(New-Object -ComObject WScript.Shell).SendKeys('^v')"],
      { windowsHide: true, timeout: 8000 },
      (error) => resolve(!error),
    ),
  );
});

ipcMain.on('sync-settings', (_event, next: Partial<typeof shell>) => {
  const autoStartChanged = next.autoStart !== undefined && next.autoStart !== shell.autoStart;
  Object.assign(shell, next);
  updateTrayMenu();
  applyNotchSettings();
  if (app.isPackaged && process.platform === 'win32' && (autoStartChanged || shell.autoStart)) {
    app.setLoginItemSettings({
      openAtLogin: shell.autoStart,
      path: process.execPath,
      args: ['--hidden'],
    });
  }
});

// Two copies would fight over the same storage, shortcuts and tray. The same
// version only shows its window; another version makes way for the one just
// opened, or a new download would seem to be the old program.
const runningFile = path.join(app.getPath('userData'), 'running.json');
const takeOver = (): boolean => {
  const lock = () => app.requestSingleInstanceLock({ version: app.getVersion() });
  if (lock()) return true;
  let running: { pid?: number; version?: string } = {};
  try {
    running = JSON.parse(fs.readFileSync(runningFile, 'utf8'));
  } catch {
    // 1.1.0 and earlier leave no such file.
  }
  if (running.version === app.getVersion()) return false;
  const waitForLock = (ms: number) => {
    for (const end = Date.now() + ms; Date.now() < end; ) {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250);
      if (lock()) return true;
    }
    return false;
  };
  if (running.version && waitForLock(4000)) return true; // it closes by itself
  try {
    if (process.platform === 'win32') {
      const taskkill = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'taskkill.exe');
      execFileSync(taskkill, ['/F', '/IM', path.basename(process.execPath), '/FI', `PID ne ${process.pid}`], { windowsHide: true, stdio: 'ignore' });
    } else if (running.pid) process.kill(running.pid, 'SIGKILL');
  } catch {
    // Started as administrator, perhaps; the message below explains.
  }
  if (waitForLock(4000)) return true;
  dialog.showErrorBox('NOVA AI', "NOVA AI'ning boshqa versiyasi ishlab turibdi. Uni soat yonidagi belgisidan yoping va qayta oching.\n\nAnother version of NOVA AI is running. Quit it from its icon near the clock, then open this one again.");
  return false;
};
if (takeOver()) {
  fs.mkdirSync(path.dirname(runningFile), { recursive: true });
  fs.writeFileSync(runningFile, JSON.stringify({ pid: process.pid, version: app.getVersion() }));
} else app.exit(0);
app.on('second-instance', (_event, _argv, _cwd, data) => {
  const version = (data as { version?: string } | undefined)?.version;
  if (version && version !== app.getVersion()) app.quit();
  else showWindow();
});
app.setAppUserModelId('com.nova.ai');

app.whenReady().then(() => {
  // Lets meeting notes record what the computer plays (Zoom, Meet, Teams).
  session.defaultSession.setDisplayMediaRequestHandler(async (_request, callback) => {
    try {
      const [source] = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } });
      callback(process.platform === 'win32' ? { video: source, audio: 'loopback' } : { video: source });
    } catch {
      callback({}); // refuses the request, which the page reports
    }
  });
  setUpNotch({ load: loadPage, main: () => mainWindow, showMain: showWindow, settings: () => shell });
  setUpJarvis({ main: () => mainWindow, show: showWindow, capture: captureScreen, ownClip: (text) => { lastClip = text; }, helper: command, volume: volumeNow, music, quietly: novaInNotch });
  setUpSpeechModel(() => mainWindow);
  setUpCaptions({ main: () => mainWindow, load: (win) => loadPage(win, 'captions') });
  createWindow();
  createTray();

  // Register Global Hotkey Ctrl+Space to toggle window
  globalShortcut.register('CommandOrControl+Space', () => {
    if (mainWindow) {
      if (mainWindow.isVisible() && mainWindow.isFocused()) {
        mainWindow.hide();
      } else {
        mainWindow.show();
        mainWindow.focus();
      }
    }
  });

  globalShortcut.register('CommandOrControl+Shift+S', screenshotToModule);
  // Not Ctrl+Shift+V / Ctrl+Shift+M: a global hotkey would take plain-text
  // paste and mute away from browsers, Teams and Discord.
  globalShortcut.register('CommandOrControl+Alt+V', () => openModule('clipboard'));
  globalShortcut.register('CommandOrControl+Alt+M', () => openModule('voice'));

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  disposeOcr();
});

// Any way of quitting has to get past the handler that hides the window instead.
app.on('before-quit', () => {
  isQuitting = true;
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    // Keep running in tray on Windows unless explicitly quitting
  }
});
