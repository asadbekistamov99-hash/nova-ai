import { getSettings } from '../stores/useSettingsStore';
import { getLanguage } from '../stores/useLanguageStore';

const GEMINI = 'https://generativelanguage.googleapis.com/v1beta';
let model: string | undefined;
/** After a refusal (the free limit, mostly) the computer's own voices are used for a while. */
let resting = 0;
let hush: (() => void) | null = null;
let round = 0;

export const stopSpeaking = () => {
  round += 1;
  hush?.();
  hush = null;
};

const play = (samples: Float32Array, rate: number) => new Promise<void>((done) => {
  const ctx = new AudioContext();
  const buffer = ctx.createBuffer(1, samples.length, rate);
  buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(ctx.destination);
  source.onended = () => {
    ctx.close();
    done();
  };
  hush = () => source.stop();
  source.start();
});

const greetings = new Map<string, Promise<ArrayBuffer>>();
/** What Nova says when it is called ("Xizmat!"): kept in the app, so that it comes at once. */
export const greet = async () => {
  const lang = getLanguage();
  try {
    if (!greetings.has(lang)) greetings.set(lang, fetch(`./voice/${lang}.wav`).then((r) => r.arrayBuffer()));
    const wav = new DataView(await greetings.get(lang)!);
    await play(Float32Array.from({ length: (wav.byteLength - 44) >> 1 }, (_, i) => wav.getInt16(44 + i * 2, true) / 32768), wav.getUint32(24, true));
  } catch {
    greetings.delete(lang);
    await chime(true);
  }
};

/** Two short notes: up when it begins to listen, down when it stops. */
export const chime = (up: boolean) => {
  const [rate, n] = [24000, 4300];
  const notes = up ? [660, 880] : [660, 440];
  return play(Float32Array.from({ length: n }, (_, i) => {
    const t = (i % (n / 2)) / rate;
    return 0.16 * Math.sin(2 * Math.PI * notes[i < n / 2 ? 0 : 1] * t) * Math.min(1, t * 300) * Math.exp(-t * 28);
  }), rate);
};

const gemini = async (text: string): Promise<{ samples: Float32Array; rate: number } | null> => {
  const { gemini_api_key: key, privacyMode } = getSettings();
  if (!key.trim() || privacyMode || Date.now() < resting) return null;
  const headers = { 'x-goog-api-key': key.trim(), 'Content-Type': 'application/json' };
  try {
    if (!model) {
      const list = await (await fetch(`${GEMINI}/models?pageSize=1000`, { headers })).json();
      const names: string[] = (list.models ?? []).map((m: any) => String(m.name).replace(/^models\//, '')).filter((n: string) => /tts/.test(n));
      model = names.filter((n) => /flash/.test(n)).pop() ?? names.pop();
      if (!model) throw new Error('no voice');
    }
    const answer = await fetch(`${GEMINI}/models/${model}:generateContent`, {
      method: 'POST', headers, signal: AbortSignal.timeout(20_000),
      body: JSON.stringify({
        contents: [{ parts: [{ text }] }],
        generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } } },
      }),
    });
    if (!answer.ok) throw new Error(String(answer.status));
    const part = (await answer.json()).candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData ?? p.inline_data);
    const sound = part?.inlineData ?? part?.inline_data;
    const bytes = Uint8Array.from(atob(sound.data), (c) => c.charCodeAt(0));
    const pcm = new DataView(bytes.buffer);
    return {
      samples: Float32Array.from({ length: bytes.length >> 1 }, (_, i) => pcm.getInt16(i * 2, true) / 32768),
      rate: Number(/rate=(\d+)/.exec(sound.mimeType ?? sound.mime_type ?? '')?.[1] ?? 24000),
    };
  } catch {
    resting = Date.now() + 10 * 60_000;
    return null;
  }
};

/** Windows voices; Turkish is the nearest to Uzbek that Windows offers. */
const windowsVoice = (text: string) => new Promise<boolean>((done) => {
  const wanted = { uz: ['uz', 'tr'], en: ['en'], ru: ['ru'] }[getLanguage()];
  const voices = speechSynthesis.getVoices();
  const voice = wanted.map((l) => voices.find((v) => v.lang.toLowerCase().startsWith(l))).find(Boolean);
  if (!voice) return done(false);
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice;
  u.lang = voice.lang;
  u.onend = u.onerror = () => done(true);
  hush = () => {
    speechSynthesis.cancel();
    done(true);
  };
  speechSynthesis.speak(u);
});

/** Reads an answer aloud; long ones only in part, the rest is on the screen. False when there is no voice for it. */
export const speak = async (answer: string): Promise<boolean> => {
  stopSpeaking();
  const own = round;
  const text = answer.length > 500 ? `${answer.slice(0, 500).replace(/[^.!?\n]*$/, '') || answer.slice(0, 500)}` : answer;
  const sound = await gemini(text);
  if (own !== round) return true;
  if (!sound) return windowsVoice(text);
  await play(sound.samples, sound.rate);
  return true;
};
