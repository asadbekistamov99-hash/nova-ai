import { app, BrowserWindow, ipcMain, screen } from 'electron';
import fs from 'fs';
import path from 'path';
import { cursorFile } from './cursorFile';

/** Wallpaper, desktop clock and mouse pointer. Windows itself is reached through the helper. */
export interface DeskSettings { clockEnabled: boolean; clockPlace: string; cursorShape: string }
interface Host {
  load(win: BrowserWindow, view: 'clock'): void;
  settings(): DeskSettings;
  /** False when there is no helper to carry it out. */
  command(c: unknown): boolean;
}
let host: Host;
let clock: BrowserWindow | null = null;
let mouseSpeed = 0;
let cursorApplied = false;
let wallpaperDone: ((ok: boolean) => void) | null = null;

const file = (name: string) => path.join(app.getPath('userData'), name);
const CLOCK = { width: 640, height: 230 };

const placeClock = () => {
  if (!clock || clock.isDestroyed()) return;
  const a = screen.getPrimaryDisplay().workArea;
  const at = (k: string, from: number, room: number) => Math.round(from + (/[tl]/.test(k) ? 0 : /[mc]/.test(k) ? room / 2 : room));
  const [row, column] = host.settings().clockPlace;
  clock.setBounds({ ...CLOCK, x: at(column, a.x, a.width - CLOCK.width), y: at(row, a.y + 24, a.height - CLOCK.height - 48) });
};
const pinClock = () => {
  if (process.platform === 'win32' && clock?.isVisible()) host.command({ c: 'pin', v: clock.getNativeWindowHandle().readBigUInt64LE().toString() });
};
const openClock = () => {
  const win = new BrowserWindow({
    ...CLOCK, show: false, frame: false, transparent: true, resizable: false, focusable: false, skipTaskbar: true, hasShadow: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false },
  });
  clock = win;
  win.setIgnoreMouseEvents(true); // desktop icons under it stay usable
  win.once('ready-to-show', () => {
    placeClock();
    win.showInactive();
    pinClock();
  });
  win.on('closed', () => {
    if (clock !== win) return;
    clock = null;
    setTimeout(applyDeskSettings, 3000); // Explorer restarting takes the window with it
  });
  host.load(win, 'clock');
};
/** Windows' numbers of the system pointers. */
const POINTERS: Record<string, number> = {
  arrow: 32512, ibeam: 32513, wait: 32514, cross: 32515, up: 32516, nwse: 32642, nesw: 32643, we: 32644, ns: 32645, all: 32646, no: 32648,
  hand: 32649, appstarting: 32650, help: 32651,
};
/** The chosen set, kept for the next start: files by Windows' number. */
const applyCursor = () => {
  let chosen: { size: number; files: Record<string, string> };
  try {
    chosen = JSON.parse(fs.readFileSync(file('pointer.json'), 'utf8'));
  } catch {
    if (!fs.existsSync(file('pointer.cur'))) return; // left by 1.2 and 1.3
    chosen = { size: 0, files: { 32512: file('pointer.cur'), 32649: file('pointer.cur') } };
  }
  cursorApplied = host.command({ c: 'cursor', ...chosen });
};
export const applyDeskSettings = () => {
  const s = host.settings();
  if (s.clockEnabled && !clock) openClock();
  else if (!s.clockEnabled && clock) {
    const old = clock;
    clock = null;
    old.destroy();
  }
  placeClock();
  if (s.cursorShape && !cursorApplied) applyCursor();
};
export const closeDesk = () => {
  const old = clock;
  clock = null;
  old?.destroy();
};

/** Messages of the helper that belong here. */
export const deskMessage = (m: any) => {
  if (m.t === 'ready') {
    mouseSpeed = m.mouseSpeed ?? 0;
    cursorApplied = false;
    if (host.settings().cursorShape) applyCursor();
    pinClock();
  } else if (m.t === 'wallpaper') wallpaperDone?.(!!m.ok);
};

const setWallpaper = (c: Record<string, unknown>) => new Promise<boolean>((done) => {
  const timer = setTimeout(() => finish(false), 10_000);
  const finish = (ok: boolean) => {
    clearTimeout(timer);
    wallpaperDone = null;
    done(ok);
  };
  wallpaperDone = finish;
  if (!host.command({ ...c, folder: file('wallpaper'), backup: file('previous-wallpaper.jpg') })) finish(false);
});

// The person's own pictures stay on this computer, ready in the size of the screen.
interface Picture { id: string; name: string; width: number }
const gallery = (name: string) => path.join(file('gallery'), name);
const readGallery = (): Picture[] => {
  try {
    return (JSON.parse(fs.readFileSync(gallery('index.json'), 'utf8')) as Picture[]).filter((p) => /^\d+$/.test(p.id) && fs.existsSync(gallery(`${p.id}.jpg`)));
  } catch {
    return [];
  }
};
const writeGallery = (list: Picture[]) => fs.writeFileSync(gallery('index.json'), JSON.stringify(list));

// Pointer sets the person has added.
interface PointerPart { pixels: Uint8Array; tip?: [number, number] }
interface Pack { id: string; name: string; files: Record<string, string>; preview: string }
const packs = (name: string) => path.join(file('pointers'), name);
const readPacks = (): Pack[] => {
  try {
    return (JSON.parse(fs.readFileSync(packs('index.json'), 'utf8')) as Pack[]).filter((p) => /^\d+$/.test(p.id));
  } catch {
    return [];
  }
};
const writePacks = (list: Pack[]) => fs.writeFileSync(packs('index.json'), JSON.stringify(list));

export const setUpDesk = (h: Host) => {
  host = h;
  ipcMain.handle('look-info', () => ({ mouseSpeed, canUndo: fs.existsSync(file('previous-wallpaper.jpg')) }));
  ipcMain.handle('gallery-list', () => readGallery().map((p) => ({ ...p, thumb: `data:image/jpeg;base64,${fs.readFileSync(gallery(`${p.id}.thumb`), 'base64')}` })));
  ipcMain.handle('gallery-add', (_e, name: string, width: number, jpeg: Uint8Array, thumb: Uint8Array) => {
    fs.mkdirSync(file('gallery'), { recursive: true });
    const list = readGallery();
    const id = String(Math.max(Date.now(), ...list.map((p) => Number(p.id) + 1)));
    fs.writeFileSync(gallery(`${id}.thumb`), thumb);
    fs.writeFileSync(gallery(`${id}.jpg`), jpeg);
    writeGallery([...list, { id, name: String(name).slice(0, 60), width }]);
    return id;
  });
  ipcMain.handle('gallery-remove', (_e, id: string) => {
    const list = readGallery();
    if (!list.some((p) => p.id === id)) return;
    writeGallery(list.filter((p) => p.id !== id));
    fs.rmSync(gallery(`${id}.jpg`), { force: true });
    fs.rmSync(gallery(`${id}.thumb`), { force: true });
  });
  ipcMain.handle('gallery-read', (_e, id: string) => (readGallery().some((p) => p.id === id) ? fs.promises.readFile(gallery(`${id}.jpg`)) : null));
  ipcMain.handle('look-wallpaper', async (_e, jpeg: Uint8Array) => {
    const folder = file('wallpaper');
    await fs.promises.mkdir(folder, { recursive: true });
    const old = await fs.promises.readdir(folder);
    const target = path.join(folder, `${Date.now()}.jpg`); // Windows keeps showing the old picture under an unchanged name
    await fs.promises.writeFile(target, jpeg);
    const ok = await setWallpaper({ c: 'wallpaper', path: target });
    await Promise.all((ok ? old : [path.basename(target)]).map((n) => fs.promises.rm(path.join(folder, n), { force: true })));
    return ok;
  });
  ipcMain.handle('look-wallpaper-undo', () => setWallpaper({ c: 'wallpaper', path: file('previous-wallpaper.jpg') }));
  ipcMain.handle('look-cursor', async (_e, shape: { size: number; parts?: Record<string, PointerPart>; pack?: string } | null) => {
    if (!shape) {
      cursorApplied = false;
      return host.command({ c: 'cursor' });
    }
    if (!(shape.size >= 16 && shape.size <= 128)) return false;
    const files: Record<string, string> = {};
    if (shape.pack) {
      const pack = readPacks().find((p) => p.id === shape.pack);
      if (!pack) return false;
      for (const [role, name] of Object.entries(pack.files)) files[POINTERS[role]] = path.join(packs(pack.id), name);
    } else {
      await fs.promises.mkdir(file('pointer'), { recursive: true });
      for (const [role, p] of Object.entries(shape.parts ?? {})) {
        if (!POINTERS[role] || p.pixels.length !== shape.size ** 2 * 4) return false;
        files[POINTERS[role]] = path.join(file('pointer'), `${role}.cur`);
        await fs.promises.writeFile(files[POINTERS[role]], cursorFile(shape.size, p.pixels, p.tip));
      }
    }
    await fs.promises.writeFile(file('pointer.json'), JSON.stringify({ size: shape.size, files }));
    applyCursor();
    return cursorApplied;
  });
  ipcMain.handle('pointer-list', () => readPacks().map(({ id, name, files, preview }) => ({ id, name, preview, count: Object.keys(files).length })));
  ipcMain.handle('pointer-add', (_e, name: string, given: Record<string, { ext: string; bytes: Uint8Array }>, preview: string) => {
    const list = readPacks();
    const id = String(Math.max(Date.now(), ...list.map((p) => Number(p.id) + 1)));
    fs.mkdirSync(packs(id), { recursive: true });
    const files: Record<string, string> = {};
    for (const [role, f] of Object.entries(given)) {
      if (!POINTERS[role] || !/^(cur|ani)$/.test(f.ext)) continue;
      files[role] = `${role}.${f.ext}`;
      fs.writeFileSync(path.join(packs(id), files[role]), f.bytes);
    }
    writePacks([...list, { id, name: String(name).slice(0, 60), files, preview }]);
    return id;
  });
  ipcMain.handle('pointer-remove', (_e, id: string) => {
    const list = readPacks();
    if (!list.some((p) => p.id === id)) return;
    writePacks(list.filter((p) => p.id !== id));
    fs.rmSync(packs(id), { recursive: true, force: true });
  });
  ipcMain.on('look-mouse-speed', (_e, v: number) => {
    mouseSpeed = Math.min(20, Math.max(1, Math.round(v)));
    host.command({ c: 'speed', v: mouseSpeed });
  });
  screen.on('display-metrics-changed', placeClock);
  screen.on('display-added', placeClock);
  screen.on('display-removed', placeClock);
};
