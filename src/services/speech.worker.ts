import * as ort from 'onnxruntime-web/wasm';

/** Uzbek speech to text on this computer. Sound → spectrum → model → letters; one piece of up to 15 seconds at a time. */
let session: ort.InferenceSession;
let bank: Float32Array;
let words: string[] = [];
const [N, HOP, WIN, MELS, BINS] = [512, 160, 400, 80, 257];
const hann = Float32Array.from({ length: WIN }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (WIN - 1)));
const cos = Float32Array.from({ length: N / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / N));
const sin = Float32Array.from({ length: N / 2 }, (_, i) => -Math.sin((2 * Math.PI * i) / N));

const fft = (re: Float32Array, im: Float32Array) => {
  for (let i = 1, j = 0; i < N; i += 1) {
    let bit = N >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [re[i], re[j]] = [re[j], re[i]];
  }
  for (let size = 2; size <= N; size *= 2) {
    const [half, step] = [size / 2, N / size];
    for (let i = 0; i < N; i += size) {
      for (let k = 0; k < half; k += 1) {
        const [a, b] = [i + k, i + k + half];
        const r = re[b] * cos[k * step] - im[b] * sin[k * step];
        const m = re[b] * sin[k * step] + im[b] * cos[k * step];
        re[b] = re[a] - r;
        im[b] = im[a] - m;
        re[a] += r;
        im[a] += m;
      }
    }
  }
};

const spectrum = (sound: Float32Array) => {
  const frames = Math.floor(sound.length / HOP);
  const out = new Float32Array(MELS * frames);
  const at = (i: number) => (i < 0 || i >= sound.length ? 0 : sound[i] - (i ? 0.97 * sound[i - 1] : 0));
  const [re, im, power] = [new Float32Array(N), new Float32Array(N), new Float32Array(BINS)];
  for (let f = 0; f < frames; f += 1) {
    re.fill(0);
    im.fill(0);
    for (let i = 0; i < WIN; i += 1) re[i + 56] = at(f * HOP - N / 2 + 56 + i) * hann[i];
    fft(re, im);
    for (let k = 0; k < BINS; k += 1) power[k] = re[k] * re[k] + im[k] * im[k];
    for (let m = 0; m < MELS; m += 1) {
      let sum = 0;
      for (let k = 0; k < BINS; k += 1) sum += bank[m * BINS + k] * power[k];
      out[m * frames + f] = Math.log(sum + 2 ** -24);
    }
  }
  for (let m = 0; m < MELS; m += 1) {
    const line = out.subarray(m * frames, (m + 1) * frames);
    const mean = line.reduce((a, b) => a + b, 0) / frames;
    const spread = Math.sqrt(line.reduce((a, b) => a + (b - mean) ** 2, 0) / (frames - 1)) + 1e-5;
    for (let f = 0; f < frames; f += 1) line[f] = (line[f] - mean) / spread;
  }
  return { out, frames };
};

const read = async (sound: Float32Array) => {
  const { out, frames } = spectrum(sound);
  if (frames < 20) return { text: '', sure: 0 };
  const [a, b] = session.inputNames;
  const result = (await session.run({ [a]: new ort.Tensor('float32', out, [1, MELS, frames]), [b]: new ort.Tensor('int64', [BigInt(frames)], [1]) }))[session.outputNames[0]];
  const [, steps, size] = result.dims as number[];
  const odds = result.data as Float32Array;
  let [text, before, sum, count] = ['', -1, 0, 0];
  for (let t = 0; t < steps; t += 1) {
    let best = 0;
    for (let k = 1; k < size; k += 1) if (odds[t * size + k] > odds[t * size + best]) best = k;
    if (best !== size - 1 && best !== before) {
      text += words[best] ?? '';
      sum += odds[t * size + best];
      count += 1;
    }
    before = best;
  }
  return { text: text.trim(), sure: count ? Math.exp(sum / count) : 0 };
};

let queue: Promise<unknown> = Promise.resolve();
self.onmessage = ({ data }: MessageEvent) => {
  queue = queue.then(async () => {
    try {
      if (data.model) {
        ort.env.wasm.numThreads = 1;
        ort.env.wasm.wasmBinary = data.wasm;
        bank = new Float32Array(data.bank);
        words = data.words;
        session = await ort.InferenceSession.create(new Uint8Array(data.model), { executionProviders: ['wasm'] });
        self.postMessage({ id: data.id });
      } else self.postMessage({ id: data.id, ...(await read(data.sound)) });
    } catch (e) {
      self.postMessage({ id: data.id, error: String(e) });
    }
  });
};
