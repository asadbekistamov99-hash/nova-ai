import { contextBridge, ipcRenderer } from 'electron';

const on = <T,>(channel: string) => (callback: (value: T) => void): (() => void) => {
  const listener = (_event: unknown, value: T) => callback(value);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};

contextBridge.exposeInMainWorld('electronAPI', {
  platform: process.platform,
  minimize: () => ipcRenderer.send('window-minimize'),
  maximize: () => ipcRenderer.send('window-maximize'),
  close: () => ipcRenderer.send('window-close'),
  readDoc: (bytes: Uint8Array): Promise<string> => ipcRenderer.invoke('read-doc', bytes),
  captureScreen: (): Promise<string> => ipcRenderer.invoke('capture-screen'),
  listWindows: () => ipcRenderer.invoke('list-windows'),
  ocr: (image: Uint8Array, langs: string[]) => ipcRenderer.invoke('ocr', image, langs),
  typeIntoLastWindow: (text: string): Promise<boolean> => ipcRenderer.invoke('type-text', text),
  /** Settings the desktop shell acts on. */
  syncSettings: (settings: unknown) => ipcRenderer.send('sync-settings', settings),
  onGlobalShortcut: on<string>('shortcut-triggered'),
  onScreenshot: on<string>('screenshot-taken'),
  onPrivateMode: on<boolean>('toggle-private-mode'),
  onClipboardText: on<string>('clipboard-text'),
});
