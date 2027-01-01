/** Everyday commands understood without an AI service: opening, playing, pausing, volume. Everything else is null. */
export interface Quick { tool: 'open' | 'close' | 'play' | 'music' | 'volume'; args: Record<string, unknown>; name: string; /** The name of something not known here, which may have been misheard. */ guess?: true }

const CYRILLIC: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u',
  ф: 'f', х: 'x', ц: 's', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'i', ь: '', э: 'e', ю: 'yu', я: 'ya', ў: 'o', қ: 'q', ғ: 'g', ҳ: 'h',
};
/** One word without what speech to text writes now this way and now that. */
const plain = (word: string) => word.toLowerCase().replace(/[а-яёўқғҳ]/g, (c) => CYRILLIC[c] ?? c).replace(/[^a-z0-9]/g, '').replace(/w/g, 'v');

export const distance = (a: string, b: string): number => {
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    let p = d[0];
    d[0] = i;
    for (let j = 1; j <= b.length; j += 1) [p, d[j]] = [d[j], Math.min(d[j] + 1, d[j - 1] + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1))];
  }
  return d[b.length];
};

const PLACES: Array<[name: string, target: string, ...spoken: string[]]> = [
  ['YouTube', 'https://www.youtube.com/', 'youtube', 'yutub', 'yutube', 'utub', 'yutyub', 'yutup'],
  ['Telegram', 'Telegram', 'telegram', 'telegramm', 'tilgram'],
  ['Instagram', 'https://www.instagram.com/', 'instagram', 'instagramm', 'insta'],
  ['Google', 'https://www.google.com/', 'google', 'gugl', 'gugil', 'brauzer', 'brovser', 'internet'],
  ['Gmail', 'https://mail.google.com/', 'gmail', 'jimeyl', 'pochta'],
  ['Facebook', 'https://www.facebook.com/', 'facebook', 'feysbuk'],
  ['TikTok', 'https://www.tiktok.com/', 'tiktok'],
  ['ChatGPT', 'https://chatgpt.com/', 'chatgpt', 'chatjipiti'],
  ['Chrome', 'Chrome', 'chrome', 'xrom', 'xrome', 'krom'],
  ['Word', 'Word', 'vord'], ['Excel', 'Excel', 'excel', 'eksel'], ['PowerPoint', 'PowerPoint', 'poverpoint', 'paverpoint'],
];
const CASES = /(?:ning|dan|ini|ga|qa|ka|ni|da)$/;
const near = (word: string, name: string) => distance(word, name) <= (name.length >= 7 ? 2 : name.length >= 5 ? 1 : 0) || (name.length >= 6 && word.startsWith(name) && word.length <= name.length + 5);
const placeOf = (word: string) => {
  const bare = word.replace(CASES, '');
  return PLACES.find(([, , ...spoken]) => spoken.some((s) => near(word, s) || (bare.length >= 3 && near(bare, s))));
};

const any = (...parts: string[]) => new RegExp(`^(?:${parts.join('|')})$`);
const OPEN = any('o(?:ch|sh|chib|chip|chgin|ching|chish|chvor|chaqol)', 'kir(?:ib|ip|gin|ing|ish|vor)?', 'yurgiz\\w*', 'tushir\\w*', 'open', 'otkroy', 'zapusti', 'start');
const PLAY = any('top(?:ib|ip|gin|ing|vor)?', 'qoy(?:ib|ip|gin|ing|vor)?', 'qoʻy', 'qidir\\w*', 'chal(?:ib|gin|ing)?', 'eshittir\\w*', 'korsat\\w*', 'yoq(?:ib|gin|ing)?', 'play', 'vklyuchi', 'postav', 'naydi', 'find');
const CLOSE = any('yop(?:ib|ip|gin|ing|vor)?', 'close', 'zakroy');
const HELP = any('ber(?:gin|ing|chi)?', 'qoy(?:gin|ing)?', 'yubor(?:gin|ing)?', 'tashla', 'kerak', 'chi', 'iltimos', 'pojaluysta', 'please');
const FILLER = any('iltimos', 'endi', 'menga', 'qani', 'hozir', 'xozir', 'mana', 'please', 'mne', 'pojaluysta', 'nova');
const MEDIA = /^(?:musiq|muzik|muziq|qoshi[qg]|ashula|video|kino|film|klip|multfilm|multik|trek|pesn|song|music|movie)/;
const FILES = /^(?:papka|fayl|file|hujjat|slayd|taqdimot|prezentats|rasm|test|kitob|darslik|vazifa|eslatma|budilnik|taymer|rejim|sozlama|folder|document)/;
/** More than one thing at a time, or a condition: that takes thinking. */
const COMPLEX = any('keyin', 'song', 'sung', 'agar', 'qachon', 'nima', 'nega', 'qanday', 'haqida', 'then', 'if', 'potom', 'esli');

const NUMBERS: Record<string, number> = {
  nol: 0, bir: 1, ikki: 2, uch: 3, tort: 4, besh: 5, olti: 6, yetti: 7, sakkiz: 8, toqqiz: 9, on: 10, yigirma: 20, ottiz: 30, qirq: 40, ellik: 50, oltmish: 60, yetmish: 70, sakson: 80, toqson: 90, yuz: 100, yarim: 50, yarmi: 50, maksimum: 100, maksimal: 100, max: 100,
};

/** The commonest sentences, for when one was heard a little wrong: one letter in five may differ. */
const PHRASES: Array<[phrase: string, quick: Quick]> = [
  ...PLACES.flatMap(([name, target, ...spoken]) => (spoken[0].length < 5 ? [] : [`${spoken[0]}gakir`, `${spoken[0]}nioch`])
    .map((phrase): [string, Quick] => [phrase, { tool: 'open', args: { target }, name }])),
  ...([['pause', 'musiqanitoxtat', 'qoshiqnitoxtat', 'videonitoxtat'], ['play', 'davomettir'], ['next', 'keyingiqoshiq', 'keyingimusiqa', 'keyingisigaotkaz'], ['previous', 'oldingiqoshiq', 'oldingimusiqa']] as const)
    .flatMap(([what, ...phrases]) => phrases.map((phrase): [string, Quick] => [phrase, { tool: 'music', args: { do: what }, name: what }])),
  ...([[-20, 'ovoznipasaytir'], [20, 'ovoznibalandlat'], [20, 'ovoznikotar']] as const).map(([change, phrase]): [string, Quick] => [phrase, { tool: 'volume', args: { change }, name: 'volume' }]),
];

export const quickCommand = (sentence: string): Quick | null => {
  const exact = understand(sentence);
  if (exact && !exact.guess) return exact;
  const heard = plain(sentence);
  if (heard.length < 8 || sentence.trim().split(/\s+/).length > 4) return exact;
  const [best] = PHRASES.map(([phrase, quick]) => ({ quick, off: distance(heard, phrase) / phrase.length })).sort((a, b) => a.off - b.off);
  return best.off <= 0.2 ? best.quick : exact;
};

const understand = (sentence: string): Quick | null => {
  const raw = sentence.replace(/you\s+tube/gi, 'YouTube').replace(/[.,!?;:"«»()]/g, ' ').replace(/(\p{L})[’'ʻ‘`-]\s+(ga|ni|da|dan)(?=\s|$)/giu, '$1$2').split(/\s+/).filter(Boolean);
  // "YouTube ga": the ending written as a word of its own.
  const words: Array<{ raw: string; p: string }> = [];
  for (const r of raw) {
    const p = plain(r);
    if (!p) continue;
    const before = words.at(-1);
    if (before && /^e?(?:ga|ni|da|dan)$/.test(p) && words.length === 1) {
      before.raw += r;
      before.p += p;
    } else words.push({ raw: r, p });
  }
  while (words.length && FILLER.test(words[0].p)) words.shift();
  while (words.length > 1 && /^(?:iltimos|please|pojaluysta)$/.test(words.at(-1)!.p)) words.pop();
  const p = words.map((w) => w.p);
  if (!p.length || p.length > 12 || p.some((w) => COMPLEX.test(w))) return null;
  const media = (w: string) => MEDIA.test(w);

  // Music
  const rest = p.filter((w) => !media(w) && !HELP.test(w));
  const all = (r: RegExp) => rest.length > 0 && rest.length <= 2 && rest.every((w) => r.test(w));
  if (p.length <= 4) {
    if (all(/^(?:t[ou]xta\w*|pauza\w*|pause|stop|ostanovi)$/) && (p.some(media) || /^pau[sz]/.test(rest[0]))) return { tool: 'music', args: { do: 'pause' }, name: 'pause' };
    if (all(/^(?:davom|et|ettir\w*|etsin|etaver|resume|continue|prodolji\w*)$/) && /^(?:davom|resume|continue|prod)/.test(rest[0])) return { tool: 'music', args: { do: 'play' }, name: 'play' };
    if (/^(?:keyingi|navbatdagi|next$|sledu)/.test(rest[0] ?? '') && (p.some(media) || rest.length === 1 || /^(?:otkaz|ot|qoy|ottir)/.test(rest[1]))) return { tool: 'music', args: { do: 'next' }, name: 'next' };
    if (/^(?:oldingi|avvalgi|previous|predidu)/.test(rest[0] ?? '') && (p.some(media) || rest.length === 1 || /^(?:otkaz|ot|qoy|ottir|qaytar)/.test(rest[1]))) return { tool: 'music', args: { do: 'previous' }, name: 'previous' };
  }

  // Volume
  if (p.length <= 5 && p.some((w) => /^(?:ovoz|tovush|volume|gromkost|zvuk|gromche|tishe)/.test(w))) {
    const number = p.map((w) => (/^\d{1,3}$/.test(w) ? Number(w) : NUMBERS[w.replace(/(?:ga|ta)$/, '')])).filter((n) => n !== undefined);
    if (number.length) return number[0]! <= 100 ? { tool: 'volume', args: { level: Math.min(100, number.reduce((a, b) => a! + b!, 0)!) }, name: 'volume' } : null;
    if (p.some((w) => /^(?:pas|kamay|sekin|down|tishe|ubav)/.test(w))) return { tool: 'volume', args: { change: -20 }, name: 'volume' };
    if (p.some((w) => /^(?:baland|kotar|kuchay|oshir|up|gromche|pribav)/.test(w))) return { tool: 'volume', args: { change: 20 }, name: 'volume' };
    if (p.some((w) => /^(?:ochir|off|mute|vikl)/.test(w))) return { tool: 'volume', args: { level: 0 }, name: 'volume' };
    return null;
  }

  // The verb stands at the end in Uzbek and at the beginning in English and Russian.
  let list = words.slice();
  while (list.length > 2 && HELP.test(list.at(-1)!.p) && [OPEN, PLAY, CLOSE].some((v) => v.test(list.at(-2)!.p))) list.pop();
  const first = /^(?:open|otkroy|zapusti|start|play|vklyuchi|postav|naydi|find|close|zakroy)$/.test(list[0].p);
  const verb = (first ? list[0] : list.at(-1)!).p;
  list = first ? list.slice(1) : list.slice(0, -1);
  if (!list.length) return null;

  const site = placeOf(list[0].p);
  const youtube = site?.[0] === 'YouTube';
  const play = PLAY.test(verb);
  if (play || (youtube && OPEN.test(verb) && list.length > 1)) {
    let what = list;
    if (youtube) {
      what = what.slice(1);
      while (what.length && (OPEN.test(what[0].p) || /^(?:va|u|dan|ichidan)$/.test(what[0].p))) what = what.slice(1);
    }
    what = what.filter((w, i) => !(i === 0 && /^(?:menga|shu|shuni|bitta|biror|qandaydir)$/.test(w.p)));
    if (!what.length) return youtube ? { tool: 'open', args: { target: site[1] }, name: site[0] } : null;
    if (what.some((w) => FILES.test(w.p)) || (!youtube && (site || !what.some((w) => media(w.p))))) return null;
    const text = what.map((w) => w.raw).join(' ').replace(/(?<=\S{3})[’'ʻ‘]?ni$/u, '');
    return { tool: 'play', args: { what: text, site: 'youtube' }, name: text };
  }
  if (list.length > 2 || list.some((w) => FILES.test(w.p))) return null;
  const close = CLOSE.test(verb);
  if (!close && !OPEN.test(verb)) return null;
  if (site && list.length === 1) {
    // Closing a site would take the whole browser with it.
    return close && site[1].startsWith('https') ? null : { tool: close ? 'close' : 'open', args: { target: site[1] }, name: site[0] };
  }
  // The name of some program: the computer says whether there is one.
  const name = list.map((w) => w.raw).join(' ').replace(/[’'ʻ‘]?(?:ni|ga|qa)$/u, '');
  return name.length >= 3 && !/[\\/:]/.test(name) ? { tool: close ? 'close' : 'open', args: { target: name }, name, guess: true } : null;
};
