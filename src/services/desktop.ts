import type { NovaAct, NovaBar } from './novaBar';
export interface OcrWord { text: string; x0: number; x1: number; h: number }

export interface PointerPart { size: number; pixels: Uint8Array; tip?: [number, number] }

export interface JarvisProfile { at: number; files: number; programs: number; text: string }
/** ask: nothing was done yet, the user has to agree first. */
export interface JarvisAnswer { ask?: 'change' | 'risky' | 'screen' | 'send'; text?: string; error?: string; image?: string; bytes?: Uint8Array; name?: string }

export interface SetupInfo { removing: boolean; update: boolean; dir: string; size: number; free: number | null; locale: string; version: string }

export interface Caption { text: string; note?: boolean }

interface DesktopApi {
  /** Choices made in the installer, once, at the first start after it. */
  firstStart: { language?: string; autoStart?: boolean } | null;
  setup: {
    info(): Promise<SetupInfo>;
    pick(current: string): Promise<{ dir: string; free: number | null } | null>;
    /** Both answer with the reason of a failure, or with nothing. */
    install(choice: { dir: string; desktop: boolean; menu: boolean; autoStart: boolean; language: string }): Promise<string>;
    uninstall(): Promise<string>;
    launch(): void;
    close(): void;
    onProgress(callback: (part: number) => void): () => void;
  };
  /** On the notch and as a message of Windows. */
  remind(title: string, body: string): void;
  /** The Uzbek speech model that works on this computer. */
  speech: {
    ready(): Promise<boolean>;
    /** Downloads and checks it; false when that failed. */
    fetch(): Promise<boolean>;
    read(): Promise<Uint8Array | null>;
    remove(): Promise<void>;
    onProgress(callback: (share: number) => void): () => void;
  };
  captions: {
    /** Answers with the event "captions-go", which counts as a click. */
    start(): void;
    open(on: boolean): void;
    say(caption: Caption): void;
    onCaption(callback: (caption: Caption) => void): () => void;
  };
  jarvis: {
    info(): Promise<{ home: string; folders: Record<string, string>; profile: JarvisProfile | null }>;
    learn(): Promise<JarvisProfile | null>;
    do(tool: string, args: unknown, free: boolean, approved: boolean): Promise<JarvisAnswer>;
    busy(on: boolean): void;
    back(): void;
    show(): void;
    /** Pauses the music for a conversation; true when there was some. Off: it goes on, unless the user wanted something else. */
    quiet(on: boolean): Promise<boolean>;
    bar(state: NovaBar): void;
    onAct(callback: (act: NovaAct) => void): () => void;
    stop(): void;
    onStopped(callback: () => void): () => void;
  };
  look: {
    info(): Promise<{ mouseSpeed: number; canUndo: boolean }>;
    wallpaper(jpeg: Uint8Array): Promise<boolean>;
    restoreWallpaper(): Promise<boolean>;
    gallery(): Promise<Array<{ id: string; name: string; width: number; thumb: string }>>;
    addPicture(name: string, width: number, jpeg: Uint8Array, thumb: Uint8Array): Promise<string>;
    removePicture(id: string): Promise<void>;
    readPicture(id: string): Promise<Uint8Array | null>;
    cursor(shape: { size: number; parts?: Record<string, PointerPart>; pack?: string } | null): Promise<boolean>;
    pointers(): Promise<Array<{ id: string; name: string; count: number; preview: string }>>;
    addPointers(name: string, files: Record<string, { ext: string; bytes: Uint8Array }>, preview: string): Promise<string>;
    removePointers(id: string): Promise<void>;
    mouseSpeed(v: number): void;
  };
  platform: string;
  captureScreen(): Promise<string>;
  listWindows(): Promise<Array<{ id: string; name: string; image: string }>>;
  ocr(image: Uint8Array, langs: string[]): Promise<OcrWord[][]>;
  typeIntoLastWindow(text: string): Promise<boolean>;
  syncSettings(settings: Record<string, unknown>): void;
/** Whether the main window is on the screen. */
  onSeen(callback: (seen: boolean) => void): () => void;
  onGlobalShortcut(cb: (name: string) => void): () => void;
  onScreenshot(cb: (image: string) => void): () => void;
  onPrivateMode(cb: (on: boolean) => void): () => void;
  onRunCommand(cb: (text: string) => void): () => void;
  onFileForModule(cb: (file: any) => void): () => void;
  onClipboardText(cb: (text: string) => void): () => void;
}

/** Undefined when the page runs in a plain browser (npm run dev). */
export const desktop = (): DesktopApi | undefined => (typeof window === 'undefined' ? undefined : (window as any).electronAPI);
