export interface OcrWord { text: string; x0: number; x1: number; h: number }

interface DesktopApi {
  look: {
    info(): Promise<{ mouseSpeed: number; canUndo: boolean }>;
    wallpaper(jpeg: Uint8Array): Promise<boolean>;
    restoreWallpaper(): Promise<boolean>;
    gallery(): Promise<Array<{ id: string; name: string; width: number; thumb: string }>>;
    addPicture(name: string, width: number, jpeg: Uint8Array, thumb: Uint8Array): Promise<string>;
    removePicture(id: string): Promise<void>;
    readPicture(id: string): Promise<Uint8Array | null>;
    cursor(shape: { size: number; pixels: Uint8Array; tip?: [number, number] } | null): Promise<boolean>;
    mouseSpeed(v: number): void;
  };
  platform: string;
  captureScreen(): Promise<string>;
  listWindows(): Promise<Array<{ id: string; name: string; image: string }>>;
  ocr(image: Uint8Array, langs: string[]): Promise<OcrWord[][]>;
  typeIntoLastWindow(text: string): Promise<boolean>;
  syncSettings(settings: Record<string, unknown>): void;
  onGlobalShortcut(cb: (name: string) => void): () => void;
  onScreenshot(cb: (image: string) => void): () => void;
  onPrivateMode(cb: (on: boolean) => void): () => void;
  onRunCommand(cb: (text: string) => void): () => void;
  onFileForModule(cb: (file: any) => void): () => void;
  onClipboardText(cb: (text: string) => void): () => void;
}

/** Undefined when the page runs in a plain browser (npm run dev). */
export const desktop = (): DesktopApi | undefined => (window as any).electronAPI;
