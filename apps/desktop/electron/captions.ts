import { BrowserWindow, ipcMain, screen } from 'electron';
import path from 'path';

/** Subtitles of the live translation, over every program and out of reach of the mouse. */
export const setUpCaptions = (host: { main: () => BrowserWindow | null; load: (win: BrowserWindow) => void }) => {
  let win: BrowserWindow | null = null;
  let last: unknown = null;
  const mine = (e: Electron.IpcMainEvent) => e.sender === host.main()?.webContents;
  const close = () => {
    const old = win;
    win = null;
    last = null;
    if (old && !old.isDestroyed()) old.destroy();
  };
  const open = () => {
    if (win) return;
    const a = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
    const width = Math.round(Math.min(1300, a.width * 0.8));
    const height = 190;
    const own = new BrowserWindow({
      width, height, x: Math.round(a.x + (a.width - width) / 2), y: a.y + a.height - height - 24,
      show: false, frame: false, transparent: true, resizable: false, focusable: false, skipTaskbar: true, hasShadow: false,
      webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false },
    });
    win = own;
    own.setIgnoreMouseEvents(true);
    own.setAlwaysOnTop(true, 'screen-saver');
    own.once('ready-to-show', () => !own.isDestroyed() && own.showInactive());
    own.webContents.on('did-finish-load', () => last && own.webContents.send('caption', last));
    own.on('closed', () => win === own && (win = null));
    host.load(own);
  };
  // Chromium hands out the sound of the computer only after a click; a spoken request has none.
  ipcMain.on('captions-start', (e) => mine(e) && e.sender.executeJavaScript("dispatchEvent(new Event('captions-go'));0", true).catch(() => undefined));
  ipcMain.on('captions-open', (e, on: boolean) => mine(e) && (on ? open() : close()));
  ipcMain.on('captions-say', (e, caption: unknown) => {
    if (!mine(e)) return;
    last = caption;
    win?.webContents.send('caption', caption);
  });
};
