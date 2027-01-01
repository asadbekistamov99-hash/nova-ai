import { hearSteps, setDeaf, setOwnVoice, wakeModel } from './ears';
import { STEP } from './utterance';
import { fitLast, readGeneral } from './wake';

const RATE = 16000;
/** Where the phrase ends in the window that is looked at, and how long that window is. */
const END = 41600;
const LENGTH = 51200;
export const TIMES = 5;

/** The phrase alone, without the silence around it; null when it is too short or too long to be one. */
export const trim = (steps: Float32Array[]): Float32Array | null => {
  const sound = new Float32Array(steps.length * STEP);
  steps.forEach((s, i) => sound.set(s, i * STEP));
  const part = 320;
  const levels = Array.from({ length: Math.floor(sound.length / part) }, (_, i) => Math.sqrt(sound.subarray(i * part, (i + 1) * part).reduce((n, v) => n + v * v, 0) / part));
  const loud = Math.max(0.006, Math.max(...levels) * 0.08);
  const first = levels.findIndex((l) => l > loud);
  const last = levels.length - 1 - [...levels].reverse().findIndex((l) => l > loud);
  const length = (last - first + 1) * part;
  return first < 0 || length < RATE * 0.35 || length > RATE * 2 ? null : sound.slice(first * part, (last + 1) * part);
};

/** Four versions of a phrase: as it is, quieter, and with two strengths of noise. */
const versions = (phrase: Float32Array) => [[1, 0], [0.4, 0.002], [0.7, 0.008], [1, 0.018]].map(([gain, noise]) => {
  const out = Float32Array.from({ length: LENGTH }, () => (Math.random() + Math.random() + Math.random() - 1.5) * 2 * (noise + 0.0006));
  const from = Math.max(0, END - phrase.length);
  for (let i = 0; i < phrase.length && from + i < LENGTH; i += 1) out[from + i] += phrase[i] * gain;
  return out;
});

/** Listens for one phrase; null when nothing usable was said. */
export const practise = async (): Promise<Float32Array | null> => {
  setDeaf(true);
  try {
    const steps = await hearSteps(8);
    return steps && trim(steps);
  } finally {
    setDeaf(false);
  }
};

/** Learns from the practised phrases. The sound itself is not kept. */
export const learnVoice = async (phrases: { hey: Float32Array[]; stop: Float32Array[] }): Promise<void> => {
  const model = await wakeModel();
  if (!model) throw new Error('mic');
  const general = readGeneral(await (await fetch('./wake/general.bin')).arrayBuffer());
  const own: Array<{ h: Float32Array; y: number }> = [];
  for (const [y, list] of [[1, phrases.hey], [2, phrases.stop]] as const) {
    for (const sound of list.flatMap(versions)) {
      const listener = model.listen();
      // The listener wants a second of quiet first; then the steps in which the phrase has just ended count.
      for (let i = 0; i < 8; i += 1) await listener.push(new Float32Array(STEP));
      for (let at = 0; at + STEP <= LENGTH; at += STEP) {
        const h = await listener.push(sound.slice(at, at + STEP));
        const end = at + STEP;
        if (h && end >= END && end <= END + 3600) own.push({ h, y });
      }
    }
  }
  setOwnVoice(fitLast(model.last, general, own));
};
