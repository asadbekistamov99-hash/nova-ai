import { AIError, transcribe } from './aiProviders';
import { getSpeechAccess, resolveModel } from './aiAccess';
import { getSettings } from '../stores/useSettingsStore';
import { canHearHere, hearHere } from './localSpeech';

const RATE = 16000;

/** Any recording the browser made → 16 kHz mono WAV, which both speech services accept. */
export const toWav = async (blob: Blob): Promise<Blob> => {
  const ctx = new AudioContext({ sampleRate: RATE });
  try {
    const audio = await ctx.decodeAudioData(await blob.arrayBuffer());
    const channels = Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i));
    const out = new DataView(new ArrayBuffer(44 + audio.length * 2));
    const ascii = (at: number, s: string) => [...s].forEach((c, i) => out.setUint8(at + i, c.charCodeAt(0)));
    ascii(0, 'RIFF');
    out.setUint32(4, 36 + audio.length * 2, true);
    ascii(8, 'WAVEfmt ');
    out.setUint32(16, 16, true);
    out.setUint16(20, 1, true);
    out.setUint16(22, 1, true);
    out.setUint32(24, RATE, true);
    out.setUint32(28, RATE * 2, true);
    out.setUint16(32, 2, true);
    out.setUint16(34, 16, true);
    ascii(36, 'data');
    out.setUint32(40, audio.length * 2, true);
    for (let i = 0; i < audio.length; i += 1) {
      const v = channels.reduce((sum, c) => sum + c[i], 0) / channels.length;
      out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 0x7fff, true);
    }
    return new Blob([out.buffer], { type: 'audio/wav' });
  } finally {
    ctx.close();
  }
};

export interface Recording {
  /** Ends the recording; resolves once the last part has been handed over. */
  stop(): Promise<void>;
}

interface Options {
  /** Also record what the computer plays, for online meetings. */
  systemAudio?: boolean;
  /** Hand over a part every so many minutes instead of one part at the end. */
  splitMinutes?: number;
  /** Called about 1.8 s after the speaker falls silent, or after 20 s. */
  onSilence?: () => void;
  onPart(blob: Blob): void;
}

let active = false;
export const isRecording = () => active;

/** Errors: 'mic' (no access or device), 'busy' (already recording), 'system' (no computer sound). */
export const startRecording = async (o: Options): Promise<Recording> => {
  if (active) throw new Error('busy');
  getSpeechAccess(getSettings()); // no key or private mode: say so before anyone speaks
  active = true;
  const streams: MediaStream[] = [];
  let ctx: AudioContext | null = null;
  const release = () => {
    streams.forEach((s) => s.getTracks().forEach((t) => t.stop()));
    ctx?.close();
    active = false;
  };
  try {
    streams.push(await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: !o.systemAudio } }).catch(() => {
      throw new Error('mic');
    }));
    if (o.systemAudio) {
      const system = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true }).catch(() => null);
      if (system) streams.push(system);
      system?.getVideoTracks().forEach((t) => (t.enabled = false)); // stopping it could end the sound too
      if (!system?.getAudioTracks().length) throw new Error('system');
    }
    ctx = new AudioContext();
    const mix = ctx.createMediaStreamDestination();
    const analyser = ctx.createAnalyser();
    streams.forEach((s) => {
      const source = ctx!.createMediaStreamSource(new MediaStream(s.getAudioTracks()));
      source.connect(mix);
      source.connect(analyser);
    });

    let stopping = false;
    let finished: () => void;
    const done = new Promise<void>((r) => (finished = r));
    let recorder: MediaRecorder;
    // A new MediaRecorder per part, because only the first chunk of one
    // recording has the header that makes it playable on its own.
    const nextPart = () => {
      const chunks: Blob[] = [];
      recorder = new MediaRecorder(mix.stream);
      recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      recorder.onstop = () => {
        if (!stopping) nextPart();
        if (chunks.length) o.onPart(new Blob(chunks, { type: 'audio/webm' }));
        if (stopping) finished();
      };
      recorder.start();
    };
    nextPart();

    const split = o.splitMinutes ? setInterval(() => recorder.stop(), o.splitMinutes * 60_000) : undefined;
    let watch: ReturnType<typeof setInterval> | undefined;
    if (o.onSilence) {
      const data = new Float32Array(analyser.fftSize);
      const began = Date.now();
      let lastVoice = 0;
      watch = setInterval(() => {
        analyser.getFloatTimeDomainData(data);
        const level = Math.sqrt(data.reduce((s, v) => s + v * v, 0) / data.length);
        const now = Date.now();
        if (level > 0.015) lastVoice = now;
        if ((lastVoice && now - lastVoice > 1800) || now - began > 20_000) {
          clearInterval(watch);
          o.onSilence!();
        }
      }, 100);
    }
    return {
      stop: async () => {
        if (!stopping) {
          stopping = true;
          clearInterval(split);
          clearInterval(watch);
          recorder.stop();
        }
        await done;
        release();
      },
    };
  } catch (e) {
    release();
    throw e;
  }
};

export type SpeechLang = 'uz' | 'en' | 'ru' | 'auto';
const SPOKEN = { uz: 'Uzbek, written in the Latin alphabet', en: 'English', ru: 'Russian', auto: 'the language that is spoken' };

/** Measured: the surer half of its sentences has one wrong word in ten, the rest four. */
const SURE = 0.9;

export const speechToText = async (
  blob: Blob, lang: SpeechLang, style: 'plain' | 'polished' | 'meeting' = 'polished',
  /** A text heard on this computer that is good enough although it was not sure of it. */
  clear: (text: string) => boolean = () => false,
): Promise<string> => {
  const wav = await toWav(blob);
  if (wav.size < 44 + RATE * 2 * 0.3) return ''; // under 0.3 s
  if (lang !== 'uz' || style === 'meeting' || !canHearHere()) return inCloud(wav, lang, style);
  const here = async () => hearHere(Float32Array.from(new Int16Array(await wav.slice(44).arrayBuffer()), (v) => v / 32768));
  // Exact words are wanted at once; for a polished text the service is better and this computer steps in.
  const heard = style === 'plain' ? await here().catch(() => null) : null;
  if (heard && (!heard.text || heard.sure >= SURE || clear(heard.text))) return heard.text;
  try {
    return await inCloud(wav, lang, style);
  } catch (e) {
    const text = (heard ?? (await here().catch(() => null)))?.text;
    if (!text) throw e;
    return text;
  }
};

const inCloud = async (wav: Blob, lang: SpeechLang, style: 'plain' | 'polished' | 'meeting'): Promise<string> => {
  const access = getSpeechAccess(getSettings());
  const how = {
    plain: 'Write exactly the words that are said.',
    polished:
      'Add punctuation and capital letters, leave out hesitations, and carry out spoken commands such as "comma", "vergul", "запятая", "new line", "yangi qator" and "новая строка".',
    meeting: 'Add punctuation. Start a new line for each change of speaker with a label such as "1:" or "2:", or the name if it is said.',
  }[style];
  const text = await transcribe(
    access,
    access.type === 'gemini' ? await resolveModel(access) : '',
    wav,
    access.type === 'gemini'
      ? `Transcribe this recording in ${SPOKEN[lang]}. ${how} Do not answer or translate what is said. Reply with the transcript alone; if nobody speaks, reply with [silence].`
      : // OpenAI treats this field as an example of style, not as an instruction.
        { uz: "Assalomu alaykum, bugungi yig'ilishni boshlaymiz.", en: 'Hello, let us begin.', ru: 'Здравствуйте, давайте начнём.', auto: '' }[lang],
  );
  return /^\[silence\]\.?$/i.test(text) ? '' : text;
};

export const recordError = (e: unknown): string | null => {
  const code = (e as Error)?.message;
  return !(e instanceof AIError) && ['mic', 'busy', 'system'].includes(code) ? `aiTools.record.${code}` : null;
};
