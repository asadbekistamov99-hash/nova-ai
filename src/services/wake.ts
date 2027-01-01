import * as ort from 'onnxruntime-web/wasm';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';

import { STEP } from './utterance';

const SIZES = [1536, 128, 48, 3];

/** Weights and offsets of the last step, from 48 numbers to: neither, "Hey Nova", "Stop Nova". */
export interface Last { w: number[] | Float32Array; b: number[] | Float32Array }
const HIDDEN = SIZES[2];

/** Our own layers: mean, spread, then weights and offsets. */
export const readHead = (buffer: ArrayBuffer) => {
  const all = new Float32Array(buffer);
  let at = 0;
  const take = (n: number) => all.subarray(at, (at += n));
  const [mean, spread] = [take(96), take(96)];
  const layers = [0, 1, 2].map((i) => ({ w: take(SIZES[i] * SIZES[i + 1]), b: take(SIZES[i + 1]) }));
  /** What the first two layers make of a window of sound. */
  const hidden = (window: Float32Array): Float32Array => {
    let h = Float32Array.from(window, (v, i) => (v - mean[i % 96]) / spread[i % 96]);
    for (const { w, b } of layers.slice(0, 2)) {
      const out = Float32Array.from(b);
      for (let i = 0; i < h.length; i += 1) {
        if (h[i]) for (let j = 0; j < out.length; j += 1) out[j] += h[i] * w[i * out.length + j];
      }
      h = out.map((v) => Math.max(0, v));
    }
    return h;
  };
  return { hidden, last: layers[2] as Last };
};

/** How sure it is of: neither, "Hey Nova", "Stop Nova". */
export const judge = (h: ArrayLike<number>, { w, b }: Last, from = 0): [number, number, number] => {
  const z = [b[0], b[1], b[2]];
  for (let i = 0; i < HIDDEN; i += 1) {
    const v = h[from + i];
    if (v) for (let j = 0; j < 3; j += 1) z[j] += v * w[i * 3 + j];
  }
  const top = Math.max(...z);
  const e = z.map((v) => Math.exp(v - top));
  const sum = e[0] + e[1] + e[2];
  return [e[0] / sum, e[1] / sum, e[2] / sum];
};

/** general.bin: a scale, 8000 answers, then 8000 times 48 numbers of ordinary speech and other voices. */
export const readGeneral = (buffer: ArrayBuffer) => {
  const n = (buffer.byteLength - 4) / (HIDDEN + 1);
  const scale = new Float32Array(buffer.slice(0, 4))[0];
  return { y: new Uint8Array(buffer, 4, n), x: Float32Array.from(new Uint8Array(buffer, 4 + n), (v) => v * scale) };
};

/** Bends the last layer towards one voice, while ordinary speech and other voices hold it in place. */
export const fitLast = (last: Last, general: { x: Float32Array; y: Uint8Array }, own: Array<{ h: Float32Array; y: number }>, steps = 200): Last => {
  const SHARE = 0.1;
  const PULL = 0.002;
  const start = [...last.w, ...last.b];
  const p = [...start];
  const m = p.map(() => 0);
  const v = p.map(() => 0);
  const n = general.y.length;
  const x = new Float32Array((n + own.length) * HIDDEN);
  x.set(general.x);
  own.forEach((o, i) => x.set(o.h, (n + i) * HIDDEN));
  for (let t = 1; t <= steps; t += 1) {
    const now = { w: p.slice(0, HIDDEN * 3), b: p.slice(HIDDEN * 3) };
    const g = p.map((value, i) => (i < HIDDEN * 3 ? PULL * (value - start[i]) : 0));
    for (let k = 0; k < n + own.length; k += 1) {
      const from = k * HIDDEN;
      const e = judge(x, now, from);
      e[k < n ? general.y[k] : own[k - n].y] -= 1;
      const weight = k < n ? (1 - SHARE) / n : SHARE / own.length;
      for (let j = 0; j < 3; j += 1) {
        const d = e[j] * weight;
        if (Math.abs(d) < 1e-10) continue;
        for (let i = 0; i < HIDDEN; i += 1) g[i * 3 + j] += d * x[from + i];
        g[HIDDEN * 3 + j] += d;
      }
    }
    for (let i = 0; i < p.length; i += 1) {
      m[i] = 0.9 * m[i] + 0.1 * g[i];
      v[i] = 0.99 * v[i] + 0.01 * g[i] * g[i];
      p[i] -= (0.02 * (m[i] / (1 - 0.9 ** t))) / (Math.sqrt(v[i] / (1 - 0.99 ** t)) + 1e-6);
    }
  }
  return { w: p.slice(0, HIDDEN * 3), b: p.slice(HIDDEN * 3) };
};

/**
 * Listens for "Hey Nova" and "Stop Nova" on this computer; no sound leaves it.
 * Sound → spectrum → speech features (openWakeWord, Apache 2.0) → our own last layers.
 */
export const createWake = async (load: (name: string) => Promise<ArrayBuffer>) => {
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmBinary = await (await fetch(wasmUrl)).arrayBuffer();
  const open = async (name: string) => ort.InferenceSession.create(new Uint8Array(await load(name)), { executionProviders: ['wasm'] });
  const [mel, embed] = [await open('melspectrogram.onnx'), await open('embedding_model.onnx')];
  const head = readHead(await load('nova.bin'));
  /** A listener with a memory of its own for the last two seconds. */
  const listen = () => {
  const sound = new Float32Array(STEP + 480);
  const spectrum = new Float32Array(76 * 32).fill(1);
  const features = new Float32Array(16 * 96);
  let filled = 0;
  return {
    /** One step of sound (-1 to 1) → what the last layer needs; null until two seconds are in. */
    async push(step: Float32Array): Promise<Float32Array | null> {
      sound.copyWithin(0, STEP);
      for (let i = 0; i < STEP; i += 1) sound[480 + i] = step[i] * 32767;
      const m = Object.values(await mel.run({ [mel.inputNames[0]]: new ort.Tensor('float32', sound.slice(), [1, sound.length]) }))[0].data as Float32Array;
      spectrum.copyWithin(0, m.length);
      for (let i = 0; i < m.length; i += 1) spectrum[spectrum.length - m.length + i] = m[i] / 10 + 2;
      const f = Object.values(await embed.run({ [embed.inputNames[0]]: new ort.Tensor('float32', spectrum.slice(), [1, 76, 32, 1]) }))[0].data as Float32Array;
      features.copyWithin(0, 96);
      features.set(f, 15 * 96);
      filled += 1;
      return filled < 24 ? null : head.hidden(features);
    },
  };
  };
  return { listen, last: head.last };
};
