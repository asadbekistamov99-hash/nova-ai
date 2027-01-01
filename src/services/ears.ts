import { putKept } from './useAiTask';
import { STEP, Utterance } from './utterance';
import type { createWake, Last } from './wake';

export type EarState = 'off' | 'starting' | 'on' | 'mic' | 'failed';
export const EARS = 'ears.state';
/** How sure it has to be, twice within three steps. Starting unasked is worse than stopping unasked, which is hardly noticed. */
const SURE = { hey: 0.7, stop: 0.5 };
const SURE_OWN = { hey: 0.9, stop: 0.7 };
const RATE = 16000;

let heard: (what: 'hey' | 'stop') => void = () => {};
export const onHeard = (callback: typeof heard) => {
  heard = callback;
};

let wanted = false;
let close: (() => void) | null = null;
let again: ReturnType<typeof setTimeout> | undefined;
let wake: ReturnType<typeof createWake> | null = null;
let collecting: { steps: Float32Array[]; end: Utterance; finish: (steps: Float32Array[] | null) => void } | null = null;

const OWN = 'nova_own_voice';
/** The last layer after "Adapt to my voice". */
let own: Last | null = null;
try {
  own = JSON.parse(localStorage.getItem(OWN) ?? 'null');
} catch {
  // The general one.
}
export const hasOwnVoice = () => !!own;
export const setOwnVoice = (last: Last | null) => {
  own = last;
  if (last) localStorage.setItem(OWN, JSON.stringify(last));
  else localStorage.removeItem(OWN);
};
/** While the phrases are practised they start nothing. */
let deaf = false;
export const setDeaf = (on: boolean) => {
  deaf = on;
};
export const wakeModel = () => wake;

export const toSound = (steps: Float32Array[]): Blob => {
  const n = steps.length * STEP;
  const out = new DataView(new ArrayBuffer(44 + n * 2));
  const ascii = (at: number, s: string) => [...s].forEach((c, i) => out.setUint8(at + i, c.charCodeAt(0)));
  ascii(0, 'RIFF');
  out.setUint32(4, 36 + n * 2, true);
  ascii(8, 'WAVEfmt ');
  [[16, 16, 4], [20, 1, 2], [22, 1, 2], [24, RATE, 4], [28, RATE * 2, 4], [32, 2, 2], [34, 16, 2], [40, n * 2, 4]].forEach(([at, v, size]) => (size === 4 ? out.setUint32(at, v, true) : out.setUint16(at, v, true)));
  ascii(36, 'data');
  steps.forEach((s, k) => s.forEach((v, i) => out.setInt16(44 + (k * STEP + i) * 2, Math.max(-1, Math.min(1, v)) * 0x7fff, true)));
  return new Blob([out.buffer], { type: 'audio/wav' });
};

/** What is said from now on, up to a pause; null when nobody speaks. Needs the ears to be open. */
export const hear = async (patience?: number): Promise<Blob | null> => {
  const steps = await hearSteps(patience);
  return steps && toSound(steps);
};
export const hearSteps = (patience?: number): Promise<Float32Array[] | null> => {
  stopHearing();
  if (!close) return Promise.resolve(null);
  return new Promise((finish) => (collecting = { steps: [], end: new Utterance(patience), finish }));
};
export const stopHearing = () => {
  const open = collecting;
  collecting = null;
  open?.finish(null);
};
/** What has been said of the sentence so far; null before its first word. */
export const soFar = (): Float32Array | null => {
  if (!collecting?.end.spoke) return null;
  const out = new Float32Array(collecting.steps.length * STEP);
  collecting.steps.forEach((s, i) => out.set(s, i * STEP));
  return out;
};
export const hasSpoken = () => !!collecting?.end.spoke;
export const isSpeaking = () => !!collecting?.end.going;

const collect = (step: Float32Array) => {
  if (!collecting) return;
  const open = collecting;
  open.steps.push(step);
  const now = open.end.push(step);
  if (now === 'go on') return;
  collecting = null;
  open.finish(now === 'done' ? open.steps : null);
};

const COLLECTOR = `registerProcessor('steps', class extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Float32Array(${STEP}); this.n = 0; }
  process([input]) {
    const x = input[0];
    if (x) for (let i = 0; i < x.length; i++) {
      this.b[this.n++] = x[i];
      if (this.n === ${STEP}) { this.port.postMessage(this.b); this.b = new Float32Array(${STEP}); this.n = 0; }
    }
    return true;
  }
});`;

/** Hands over a stream in steps of 80 ms at 16 kHz; the context has to run at that rate. */
export const inSteps = async (ctx: AudioContext, stream: MediaStream, onStep: (step: Float32Array) => void) => {
  const code = URL.createObjectURL(new Blob([COLLECTOR], { type: 'text/javascript' }));
  await ctx.audioWorklet.addModule(code);
  URL.revokeObjectURL(code);
  const node = new AudioWorkletNode(ctx, 'steps', { numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' });
  node.port.onmessage = (e: MessageEvent<Float32Array>) => onStep(e.data);
  ctx.createMediaStreamSource(stream).connect(node);
};

const open = async () => {
  clearTimeout(again);
  putKept(EARS, 'starting');
  const retry = (state: EarState) => {
    close?.();
    close = null;
    stopHearing();
    if (!wanted) return;
    putKept(EARS, state);
    again = setTimeout(open, 5000);
  };
  let stream: MediaStream;
  try {
    wake ??= import('./wake').then((m) => m.createWake(async (name) => (await fetch(`./wake/${name}`)).arrayBuffer()));
    await wake;
  } catch (e) {
    wake = null;
    console.error('wake word:', e);
    return retry('failed');
  }
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
  } catch {
    return retry('mic'); // none, or not allowed; one may be plugged in later
  }
  const ctx = new AudioContext({ sampleRate: RATE });
  close = () => {
    stream.getTracks().forEach((t) => t.stop());
    ctx.close();
  };
  if (!wanted) return void (close(), (close = null));
  const { listen, last: general } = await wake;
  const { judge } = await import('./wake');
  const detector = listen();

  // In a silent room nothing is worked out; the last second is kept and looked at once there is sound again.
  let silent = 0;
  const held: Float32Array[] = [];
  const queue: Float32Array[] = [];
  let working = false;
  let rest = 0;
  let last: Array<[number, number, number]> = [];
  const work = async () => {
    if (working) return;
    working = true;
    try {
      for (let step = queue.shift(); step; step = queue.shift()) {
        const h = await detector.push(step);
        rest -= 1;
        if (!h) continue;
        last = [...last.slice(-2), judge(h, own ?? general)];
        if (rest > 0 || deaf) continue;
        const enough = own ? SURE_OWN : SURE;
        const what = last.filter((s) => s[2] > enough.stop).length >= 2 ? 'stop' : last.filter((s) => s[1] > enough.hey).length >= 2 ? 'hey' : null;
        if (!what) continue;
        rest = 15;
        last = [];
        heard(what);
      }
    } finally {
      working = false;
    }
  };
  await inSteps(ctx, stream, (step) => {
    collect(step);
    let peak = 0;
    for (let i = 0; i < step.length; i += 1) peak = Math.max(peak, Math.abs(step[i]));
    silent = peak < 0.004 ? silent + 1 : 0;
    if (silent > 30) {
      held.push(step);
      if (held.length > 12) held.shift();
      return;
    }
    queue.push(...held.splice(0), step);
    if (queue.length > 40) queue.splice(0, queue.length - 15); // the computer was asleep or very busy
    work();
  });
  stream.getAudioTracks()[0].onended = () => retry('mic');
  putKept(EARS, 'on');
};

export const startEars = () => {
  if (wanted) return;
  wanted = true;
  open();
};
export const stopEars = () => {
  wanted = false;
  clearTimeout(again);
  stopHearing();
  close?.();
  close = null;
  putKept(EARS, 'off');
};
