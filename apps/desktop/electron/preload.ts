import { contextBridge, ipcRenderer, webUtils } from 'electron';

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
  onRunCommand: on<string>('run-command'),
  onFileForModule: on<unknown>('file-for-module'),
  look: {
    info: () => ipcRenderer.invoke('look-info'),
    wallpaper: (jpeg: Uint8Array) => ipcRenderer.invoke('look-wallpaper', jpeg),
    gallery: () => ipcRenderer.invoke('gallery-list'),
    addPicture: (name: string, width: number, jpeg: Uint8Array, thumb: Uint8Array) => ipcRenderer.invoke('gallery-add', name, width, jpeg, thumb),
    removePicture: (id: string) => ipcRenderer.invoke('gallery-remove', id),
    readPicture: (id: string) => ipcRenderer.invoke('gallery-read', id),
    restoreWallpaper: () => ipcRenderer.invoke('look-wallpaper-undo'),
    cursor: (shape: unknown) => ipcRenderer.invoke('look-cursor', shape),
    pointers: () => ipcRenderer.invoke('pointer-list'),
    addPointers: (name: string, files: unknown, preview: string) => ipcRenderer.invoke('pointer-add', name, files, preview),
    removePointers: (id: string) => ipcRenderer.invoke('pointer-remove', id),
    mouseSpeed: (v: number) => ipcRenderer.send('look-mouse-speed', v),
  },
  notch: {
    start: () => ipcRenderer.invoke('notch-start'),
    resize: (size: unknown) => ipcRenderer.send('notch-size', size),
    command: (c: unknown) => ipcRenderer.send('notch-command', c),
    load: () => ipcRenderer.invoke('notch-load'),
    copy: (text: string) => ipcRenderer.send('notch-copy', text),
    awake: (on: boolean) => ipcRenderer.invoke('notch-awake', on),
    lock: () => ipcRenderer.send('notch-lock'),
    alert: (title: string, body: string) => ipcRenderer.send('notch-alert', title, body),
    addFiles: (files: File[]) => ipcRenderer.send('shelf-add', files.map((f) => webUtils.getPathForFile(f)).filter(Boolean)),
    removeFile: (path: string | null) => ipcRenderer.send('shelf-remove', path),
    openFile: (path: string) => ipcRenderer.send('shelf-open', path),
    dragFile: (path: string) => ipcRenderer.send('shelf-drag', path),
    sendFile: (path: string, module: string) => ipcRenderer.invoke('shelf-send', path, module),
    runInMain: (text: string) => ipcRenderer.send('main-command', text),
    phone: (on: boolean) => ipcRenderer.invoke('phone-share', on),
    onState: on<unknown>('notch-state'),
    onArt: on<string | null>('notch-art'),
    onShelf: on<unknown>('notch-shelf'),
    onLeft: on<void>('notch-left'),
    onToggle: on<void>('notch-toggle'),
    onFlash: on<string>('notch-flash'),
    onPhoneClosed: on<void>('phone-closed'),
  },
});
