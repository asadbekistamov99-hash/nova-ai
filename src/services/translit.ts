/** Uzbek Latin <-> Cyrillic. */
const L2C: Record<string, string> = {
  "o'": 'ў', "g'": 'ғ', sh: 'ш', ch: 'ч', yo: 'ё', yu: 'ю', ya: 'я', ye: 'е',
  a: 'а', b: 'б', c: 'с', d: 'д', f: 'ф', g: 'г', h: 'ҳ', i: 'и', j: 'ж', k: 'к', l: 'л', m: 'м', n: 'н',
  o: 'о', p: 'п', q: 'қ', r: 'р', s: 'с', t: 'т', u: 'у', v: 'в', w: 'в', x: 'х', y: 'й', z: 'з', "'": 'ъ',
};
const C2L: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', ғ: "g'", д: 'd', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'y', к: 'k', қ: 'q', л: 'l',
  м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ў: "o'", ф: 'f', х: 'x', ҳ: 'h', ц: 'ts', ч: 'ch',
  ш: 'sh', щ: 'sh', ъ: "'", ы: 'i', ь: '', э: 'e', ю: 'yu', я: 'ya',
};
const isUpper = (c: string | undefined) => !!c && c !== c.toLowerCase();
const isLetter = (c: string | undefined) => !!c && c.toLowerCase() !== c.toUpperCase();

export const latinToCyrillic = (input: string): string => {
  const s = input.replace(/[‘’ʻʼ`´]/g, "'");
  let out = '';
  for (let i = 0; i < s.length; ) {
    const prev = s[i - 1];
    const pair = s.slice(i, i + 2);
    const low = pair.toLowerCase();
    if (/^s'h$/i.test(s.slice(i, i + 3))) { // Is'hoq: the apostrophe only separates s and h
      out += (isUpper(s[i]) ? 'С' : 'с') + (isUpper(s[i + 2]) ? 'Ҳ' : 'ҳ');
      i += 3;
    } else if (pair.length === 2 && L2C[low]) {
      out += isUpper(pair[0]) ? L2C[low].toUpperCase() : L2C[low];
      i += 2;
    } else {
      const c = s[i].toLowerCase();
      let r = L2C[c];
      if (c === "'" && !(isLetter(prev) && isLetter(s[i + 1]))) r = "'"; // a quotation mark, not a letter
      if (c === 'e') r = !isLetter(prev) || /[aeiou]/i.test(prev) ? 'э' : 'е';
      out += r === undefined ? s[i] : isUpper(s[i]) ? r.toUpperCase() : r;
      i += 1;
    }
  }
  return out;
};

export const cyrillicToLatin = (s: string): string => {
  let out = '';
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i].toLowerCase();
    const prev = s[i - 1];
    let r = C2L[c];
    if (c === 'е') r = !isLetter(prev) || /[аеёиоуўэюяъь]/i.test(prev) ? 'ye' : 'e';
    if (c === 'ц') r = isLetter(prev) && /[аеёиоуўэюя]/i.test(prev) ? 'ts' : 's';
    if (r === undefined) out += s[i];
    else if (!isUpper(s[i])) out += r;
    else out += isUpper(s[i + 1]) || (!isLetter(s[i + 1]) && isUpper(prev)) ? r.toUpperCase() : r.charAt(0).toUpperCase() + r.slice(1);
  }
  return out;
};
