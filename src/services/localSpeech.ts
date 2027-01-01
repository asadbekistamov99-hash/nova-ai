import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { desktop } from './desktop';
import { putKept, readKept } from './useAiTask';
import { getLanguage } from '../stores/useLanguageStore';

/** none, share downloaded (0 to 1), ready or failed. */
export type SpeechModel = 'none' | number | 'ready' | 'failed';
export const SPEECH_MODEL = 'speech.model';
export interface Heard { text: string; /** 0 to 1 */ sure: number }

const RATE = 16000;
let worker: Promise<Worker> | null = null;
let id = 0;
const waiting = new Map<number, (answer: { text?: string; sure?: number; error?: string }) => void>();
const ask = (w: Worker, message: object, transfer: Transferable[] = []) => new Promise<{ text?: string; sure?: number; error?: string }>((done) => {
  id += 1;
  waiting.set(id, done);
  w.postMessage({ ...message, id }, transfer);
});

const start = async (): Promise<Worker> => {
  const model = await desktop()?.speech.read();
  if (!model) throw new Error('no model');
  const { default: SpeechWorker } = await import('./speech.worker?worker&inline');
  const w = new SpeechWorker();
  w.onmessage = ({ data }: MessageEvent) => {
    waiting.get(data.id)?.(data);
    waiting.delete(data.id);
  };
  const get = async (url: string) => (await fetch(url)).arrayBuffer();
  const [wasm, bank, vocabulary] = await Promise.all([get(wasmUrl), get('./speech/fb.bin'), get('./speech/vocab.json')]);
  const words = JSON.parse(new TextDecoder().decode(vocabulary)) as string[];
  const bytes = new Uint8Array(model).buffer;
  const { error } = await ask(w, { model: bytes, wasm, bank, words }, [bytes]);
  if (error) {
    w.terminate();
    throw new Error(error);
  }
  return w;
};

/** The model knows Uzbek only. */
export const canHearHere = () => readKept<SpeechModel>(SPEECH_MODEL, 'none') === 'ready' && getLanguage() === 'uz';

/** Cut in its quietest places into pieces that the model takes. */
export const pieces = (sound: Float32Array, longest = 14 * RATE): Float32Array[] => {
  const out: Float32Array[] = [];
  let at = 0;
  while (sound.length - at > longest) {
    let [cut, least] = [at + longest, Infinity];
    for (let i = at + longest / 2; i + 1600 <= at + longest; i += 800) {
      let sum = 0;
      for (let k = i; k < i + 1600; k += 1) sum += sound[k] * sound[k];
      if (sum < least) [least, cut] = [sum, i + 800];
    }
    out.push(sound.slice(at, cut));
    at = cut;
  }
  out.push(sound.slice(at));
  return out;
};

export const hearHere = async (sound: Float32Array): Promise<Heard> => {
  worker ??= start();
  let w: Worker;
  try {
    w = await worker;
  } catch (e) {
    worker = null;
    putKept(SPEECH_MODEL, 'failed');
    throw e;
  }
  const parts: Heard[] = [];
  for (const piece of pieces(sound)) {
    const { text = '', sure = 0, error } = await ask(w, { sound: piece }, [piece.buffer as ArrayBuffer]);
    if (error) throw new Error(error);
    parts.push({ text: text.replace(/[ʻʼ’‘]/g, "'"), sure });
  }
  const said = parts.filter((p) => p.text);
  return { text: said.map((p) => p.text).join(' '), sure: said.length ? Math.min(...said.map((p) => p.sure)) : 0 };
};

export const fetchSpeechModel = async () => {
  const api = desktop();
  if (!api || typeof readKept<SpeechModel>(SPEECH_MODEL, 'none') === 'number') return;
  putKept(SPEECH_MODEL, 0);
  putKept(SPEECH_MODEL, (await api.speech.fetch()) ? 'ready' : 'failed');
  if (canHearHere()) warm();
};
/** Loads it before it is needed; the first sentence then does not wait. */
const warm = () => hearHere(new Float32Array(RATE)).catch(() => undefined);

export const removeSpeechModel = async () => {
  worker?.then((w) => w.terminate()).catch(() => undefined);
  worker = null;
  await desktop()?.speech.remove();
  putKept(SPEECH_MODEL, 'none');
};

export const setUpSpeech = () => {
  const api = desktop();
  if (!api) return;
  api.speech.ready().then((ready) => {
    if (typeof readKept<SpeechModel>(SPEECH_MODEL, 'none') === 'number') return;
    putKept(SPEECH_MODEL, ready ? 'ready' : 'none');
    if (canHearHere()) setTimeout(warm, 4000); // after the window has come up
  });
  return api.speech.onProgress((share) => {
    if (typeof readKept<SpeechModel>(SPEECH_MODEL, 'none') === 'number') putKept(SPEECH_MODEL, share);
  });
};
