import type { NovaAct, NovaBar } from '../services/novaBar';

export interface Media { title: string; artist: string; app: string; playing: boolean; position: number; length: number; canSeek: boolean }
export interface AppSound { pid: number; name: string; volume: number; muted: boolean }
export interface PcState { volume: number; muted: boolean; mic: number; dark: boolean; fullscreen: boolean; /** The desktop is in front, no other program's window. */ desktop?: boolean; media: Media | null; apps?: AppSound[] }
export interface ShelfFile { path: string; name: string; size: number; icon: string }
export interface Load { cpu: number; memory: number; memoryTotal: number; disk: number; diskFree: number; uptime: number }
type Off = () => void;

export interface NotchApi {
  start(): Promise<{ state: PcState | null; art: string | null; shelf: ShelfFile[]; windows: boolean; awake: boolean }>;
  resize(size: { width: number; height: number; expanded: boolean }): void;
  command(c: Record<string, unknown>): void;
  load(): Promise<Load>;
  copy(text: string): void;
  awake(on: boolean): Promise<boolean>;
  lock(): void;
  alert(title: string, body: string): void;
  addFiles(files: File[]): void;
  removeFile(path: string | null): void;
  openFile(path: string): void;
  dragFile(path: string): void;
  sendFile(path: string, module: string): Promise<boolean>;
  runInMain(text: string): void;
  nova(act: NovaAct): void;
  onNova(cb: (bar: NovaBar) => void): Off;
  phone(on: boolean): Promise<string | null>;
  onState(cb: (s: PcState) => void): Off;
  onArt(cb: (data: string | null) => void): Off;
  onShelf(cb: (files: ShelfFile[]) => void): Off;
  onLeft(cb: () => void): Off;
  onToggle(cb: () => void): Off;
  onFlash(cb: (key: string) => void): Off;
  onPhoneClosed(cb: () => void): Off;
}
export const api: NotchApi = (window as any).electronAPI?.notch;
