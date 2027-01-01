import { app, BrowserWindow, ipcMain, net } from 'electron';
import { createHash } from 'crypto';
import fs from 'fs';
import path from 'path';

/** The Uzbek speech model (mrmuminov/uzbek-fastconformer-ctc-uz, CC BY 4.0): too large for the installer, so it is fetched once, from its author, and checked. */
const FROM = process.env.NOVA_SPEECH_URL ?? 'https://huggingface.co/mrmuminov/uzbek-fastconformer-ctc-uz/resolve/e5dcb9734768d78c863bd5664b7335a20fe5a784/onnx/model_int8.onnx';
const SIZE = 173847393;
const SHA256 = '7b95eec0434822013394314dd632946190ca69a6779f68c2fca18b64c91154ed';

export const setUpSpeechModel = (main: () => BrowserWindow | null) => {
  const folder = path.join(app.getPath('userData'), 'speech');
  const file = path.join(folder, 'uzbek.onnx');
  const mine = (e: Electron.IpcMainInvokeEvent) => e.sender === main()?.webContents;
  const ready = () => fs.promises.stat(file).then((s) => s.size === SIZE, () => false);
  let running: Promise<boolean> | null = null;

  const load = async () => {
    const part = `${file}.part`;
    try {
      await fs.promises.mkdir(folder, { recursive: true });
      const hash = createHash('sha256');
      const out = await fs.promises.open(part, 'w');
      let [done, told] = [0, 0];
      try {
        const response = await net.fetch(FROM);
        if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
        const reader = response.body.getReader();
        for (let r = await reader.read(); !r.done; r = await reader.read()) {
          hash.update(r.value);
          await out.write(r.value);
          done += r.value.length;
          if (done > SIZE) throw new Error('too long');
          if (done - told > 1e6) {
            told = done;
            main()?.webContents.send('speech-progress', done / SIZE);
          }
        }
      } finally {
        await out.close();
      }
      if (hash.digest('hex') !== SHA256) throw new Error('damaged');
      await fs.promises.rename(part, file);
      return true;
    } catch (e) {
      console.error('speech model:', e);
      await fs.promises.rm(part, { force: true });
      return false;
    }
  };

  ipcMain.handle('speech-ready', ready);
  ipcMain.handle('speech-fetch', async (e) => {
    if (!mine(e)) return false;
    if (await ready()) return true;
    running ??= load().finally(() => (running = null));
    return running;
  });
  ipcMain.handle('speech-read', async (e) => (mine(e) && (await ready()) ? new Uint8Array(await fs.promises.readFile(file)) : null));
  ipcMain.handle('speech-remove', async (e) => mine(e) && fs.promises.rm(file, { force: true }));
};
