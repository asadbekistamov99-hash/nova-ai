import * as ort from 'onnxruntime-web/wasm';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';

import { STEP } from './utterance';

const SIZES = [1536, 128, 48, 3];

/** The last layers, trained for "Hey Nova" and "Stop Nova": mean, spread, then weights and offsets. */
export const readHead = (buffer: ArrayBuffer) => {
  const all = new Float32Array(buffer);
  let at = 0;
  const take = (n: number) => all.subarray(at, (at += n));
  const [mean, spread] = [take(96), take(96)];
  const layers = [0, 1, 2].map((i) => ({ w: take(SIZES[i] * SIZES[i + 1]), b: take(SIZES[i + 1]) }));
  return (window: Float32Array): [hey: number, stop: number] => {
    let h = Float32Array.from(window, (v, i) => (v - mean[i % 96]) / spread[i % 96]);
    layers.forEach(({ w, b }, layer) => {
      const out = Float32Array.from(b);
      for (let i = 0; i < h.length; i += 1) {
        if (h[i]) for (let j = 0; j < out.length; j += 1) out[j] += h[i] * w[i * out.length + j];
      }
      h = layer < 2 ? out.map((v) => Math.max(0, v)) : out;
    });
    const top = Math.max(...h);
    const e = Array.from(h, (v) => Math.exp(v - top));
    const sum = e[0] + e[1] + e[2];
    return [e[1] / sum, e[2] / sum];
  };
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
  let sound = new Float32Array(STEP + 480);
  const spectrum = new Float32Array(76 * 32).fill(1);
  const features = new Float32Array(16 * 96);
  let filled = 0;
  return {
    /** One step of sound (-1 to 1) → how sure it is of each phrase. */
    async push(step: Float32Array): Promise<[hey: number, stop: number]> {
      sound.copyWithin(0, STEP);
      for (let i = 0; i < STEP; i += 1) sound[480 + i] = step[i] * 32767;
      const m = Object.values(await mel.run({ [mel.inputNames[0]]: new ort.Tensor('float32', sound.slice(), [1, sound.length]) }))[0].data as Float32Array;
      spectrum.copyWithin(0, m.length);
      for (let i = 0; i < m.length; i += 1) spectrum[spectrum.length - m.length + i] = m[i] / 10 + 2;
      const f = Object.values(await embed.run({ [embed.inputNames[0]]: new ort.Tensor('float32', spectrum.slice(), [1, 76, 32, 1]) }))[0].data as Float32Array;
      features.copyWithin(0, 96);
      features.set(f, 15 * 96);
      filled += 1;
      return filled < 24 ? [0, 0] : head(features);
    },
  };
};
