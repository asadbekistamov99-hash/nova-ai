/** 80 ms at 16 kHz: how much sound one step takes. */
export const STEP = 1280;

/** Finds where a sentence begins and ends in steps of sound, above whatever noise the room has. */
export class Utterance {
  private floor = 0.006;
  private quiet = 0;
  private loud = 0;
  private steps = 0;
  spoke = false;
  /** Someone is in the middle of a sentence. */
  get going() {
    return this.spoke && this.quiet < 3;
  }
  /** patience: seconds to wait for the first word; pause: seconds of silence that end a sentence. */
  constructor(private patience = 8, private pause = 1.3, private longest = 30, private seconds = 0.08) {}

  push(step: Float32Array): 'go on' | 'done' | 'nobody' {
    let sum = 0;
    for (let i = 0; i < step.length; i += 1) sum += step[i] * step[i];
    const level = Math.sqrt(sum / step.length);
    const voice = level > Math.max(0.008, this.floor * 2.5);
    // Falls to the quietest level at once and rises slowly, so that speech does not count as noise.
    this.floor = level < this.floor ? level : Math.min(this.floor * 1.015, 0.05);
    this.steps += 1;
    this.loud = voice ? this.loud + 1 : 0;
    this.quiet = voice ? 0 : this.quiet + 1;
    if (this.loud >= 3) this.spoke = true;
    if (this.spoke && this.quiet * this.seconds >= this.pause) return 'done';
    if (this.steps * this.seconds >= this.longest) return this.spoke ? 'done' : 'nobody';
    return !this.spoke && this.steps * this.seconds >= this.patience ? 'nobody' : 'go on';
  }
}

export const STOP_WORDS = /^\W*(?:(?:stop|stap|стоп)(?:\W*(?:nova|нова))?|(?:nova\W+)?(?:to['‘’ʻʼ`]?xta(?:t|ting)?|bas|bo['‘’ʻʼ`]?ldi|yetarli|хватит|остановись))\W*$/i;
/** A spoken answer to a question; anything else counts as neither. */
export const yesOrNo = (text: string): boolean | null => {
  const s = text.toLowerCase().replace(/[‘’ʻʼ`]/g, "'").trim();
  if (/^\W*(yo'q|yoq|kerak emas|qilma|yuborma|no|don't|нет|не надо|не отправляй)(?![a-zа-я'])/i.test(s)) return false;
  return /^\W*(ha|xa|hа|mayli|xo'p|albatta|ruxsat|roziman|yubor|bajar|to'g'ri|yes|yeah|ok|okay|sure|да|конечно|разрешаю|отправляй|хорошо)(?![a-zа-я'])(?!.*\b(emas|lekin|но|but|not)\b)/i.test(s) ? true : null;
};
