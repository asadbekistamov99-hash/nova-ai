/** Complete pointer sets of our own design: every role Windows has, in any colour. */
export const ROLES = ['arrow', 'hand', 'ibeam', 'wait', 'appstarting', 'help', 'cross', 'no', 'ns', 'we', 'nwse', 'nesw', 'all', 'up'] as const;
export type Role = (typeof ROLES)[number];
export const SETS = ['neon', 'pulsar', 'contour', 'blade'] as const;
export type SetName = (typeof SETS)[number];
export const COLORS = ['#00e5ff', '#3b82f6', '#a78bfa', '#ff5fc4', '#ff4055', '#ff9a3c', '#ffe14d', '#3ee68a', '#ffffff'];

/** The clicking point of a role on the 64×64 field. */
export const TIPS: Record<Role, [number, number]> = {
  arrow: [6, 6], appstarting: [6, 6], help: [6, 6], hand: [22, 5], up: [32, 5],
  ibeam: [32, 32], wait: [32, 32], cross: [32, 32], no: [32, 32], ns: [32, 32], we: [32, 32], nwse: [32, 32], nesw: [32, 32], all: [32, 32],
};

const HAND = 'M18 10 Q18 5 22 5 Q26 5 26 10 L26 26 Q30 23 33 27 Q37 24 40 29 Q45 27 47 33 L47 42 Q47 56 34 57 L28 57 Q22 57 18 50 L9 37 Q8 32 13 32 L18 37 Z';
const HEADS = 'M5 32 L20 21 L17 32 L20 43 Z M59 32 L44 21 L47 32 L44 43 Z';
const BEAM = 'M25 11 Q32 11 32 17 L32 47 Q32 53 25 53 M39 11 Q32 11 32 17 M32 47 Q32 53 39 53';
const ARROWS: Record<SetName, string> = {
  neon: 'M6 6 L45 29 L27 33 L18 49 Z',
  pulsar: 'M6 6 L48 33 Q31 33 23 52 Z',
  contour: 'M6 6 L6 46 Q13 37 23 37 L41 36 Z',
  blade: 'M6 6 L47 24 L53 42 L33 35 L34 55 L18 46 Z',
};

export const pointerSvg = (set: SetName, color: string, role: Role): string => {
  const shape = (d: string, extra = '') => {
    const under = `<path d="${d}" fill="none" stroke="#02060f" stroke-opacity=".75" stroke-width="${set === 'pulsar' ? 6 : 5}" ${extra}/>`;
    if (set === 'neon') return `${under}<path d="${d}" fill="${color}" ${extra}/>`;
    if (set === 'pulsar') return `<path d="${d}" fill="${color}" stroke="${color}" stroke-width="6" filter="url(#g)" ${extra}/>${under}<path d="${d}" fill="url(#d)" stroke="${color}" stroke-width="2.4" ${extra}/>`;
    if (set === 'contour') return `<path d="${d}" fill="none" stroke="#02060f" stroke-opacity=".8" stroke-width="7" ${extra}/><path d="${d}" fill="#141a26" stroke="#fff" stroke-width="3.4" ${extra}/>`;
    return `${under}<path d="${d}" fill="url(#s)" stroke="#0a1222" stroke-width="1.6" ${extra}/>`;
  };
  const line = (d: string, width = 3) =>
    `${set === 'pulsar' ? `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width + 3}" filter="url(#g)"/>` : ''}<path d="${d}" fill="none" stroke="#02060f" stroke-opacity=".8" stroke-width="${width + 3.4}"/><path d="${d}" fill="none" stroke="${set === 'contour' ? '#fff' : set === 'blade' ? 'url(#s)' : color}" stroke-width="${width}"/>`;
  const dot = (x: number, y: number, r: number) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}" stroke="#02060f" stroke-width="1.6"/>`;
  const arrow = shape(ARROWS[set]) + {
    neon: '<path d="M15 17 L32 27.500 L23.500 29.500 L19 37 Z" fill="#04101f"/>',
    pulsar: `<path d="M13 15 L24 33" stroke="${color}" stroke-width="2.4"/><circle cx="25" cy="34" r="3.400" fill="${color}"/>`,
    contour: `<path d="M13 47 Q18 42 26 42 L22 55 Z" fill="${color}" stroke="#fff" stroke-width="2"/>`,
    blade: `<path d="M27 26 L47 24 L53 42 L33 35 Z M27 26 L18 46 L34 55 L33 35 Z" fill="url(#c)" stroke="#0a1222" stroke-width="1.4"/><path d="M6 6 L27 26" stroke="#0a1222" stroke-opacity=".5" stroke-width="1.4"/><circle cx="29" cy="29" r="6.500" fill="#0a1222"/><circle cx="29" cy="29" r="3.600" fill="none" stroke="${color}" stroke-width="2.4"/>`,
  }[set];
  const ring = (x: number, y: number, r: number, width: number) =>
    `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="#02060f" stroke-opacity=".8" stroke-width="${width + 3}"/><circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${color}" stroke-opacity=".25" stroke-width="${width}"/><path d="M${x} ${y - r} A${r} ${r} 0 1 1 ${x - r} ${y}" fill="none" stroke="${color}" stroke-width="${width}"/>`;
  const turned = (angle: number) => `<g transform="rotate(${angle} 32 32)">${shape(HEADS)}</g>`;
  const bodies: Record<Role, () => string> = {
    arrow: () => arrow,
    hand: () => shape(HAND) + (set === 'neon' ? '' : `<path d="M26 38 L26 47 M33 38 L33 47 M40 38 L40 47" stroke="${color}" stroke-width="2.400"/>`),
    ibeam: () => line(BEAM) + (set === 'neon' ? '' : dot(32, 32, 3)),
    wait: () => ring(32, 32, 20, 5) + (set === 'neon' ? '' : shape('M32 22 L42 32 L32 42 L22 32 Z')) + dot(32, 32, 4),
    appstarting: () => arrow + ring(49, 17, 9, 3.4),
    help: () => arrow + line('M43 13 Q43 6 50 6 Q57 6 57 12 Q57 16 50 19 L50 22', 3.4) + dot(50, 29, 2.8),
    cross: () => line('M32 6 L32 25 M32 39 L32 58 M6 32 L25 32 M39 32 L58 32', 2.6) + dot(32, 32, 2.2),
    no: () => `<circle cx="32" cy="32" r="20" fill="none" stroke="#02060f" stroke-opacity=".8" stroke-width="9"/><path d="M18 18 L46 46" stroke="#02060f" stroke-opacity=".8" stroke-width="9"/><circle cx="32" cy="32" r="20" fill="none" stroke="#ff3b4e" stroke-width="5"/><path d="M18 18 L46 46" stroke="#ff3b4e" stroke-width="5"/>`,
    we: () => turned(0) + dot(32, 32, 4),
    ns: () => turned(90) + dot(32, 32, 4),
    nwse: () => turned(45) + dot(32, 32, 4),
    nesw: () => turned(-45) + dot(32, 32, 4),
    all: () => turned(0) + turned(90) + dot(32, 32, 4),
    up: () => shape('M32 5 L47 45 L32 36 L17 45 Z') + (set === 'neon' ? '' : dot(32, 29, 3.4)),
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" stroke-linejoin="round" stroke-linecap="round"><defs>
<filter id="g" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.600"/></filter>
<linearGradient id="d" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0a101c"/><stop offset="1" stop-color="#4a566b"/></linearGradient>
<linearGradient id="s" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".5" stop-color="#c3cedd"/><stop offset="1" stop-color="#76869d"/></linearGradient>
<linearGradient id="c" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${color}"/><stop offset="1" stop-color="#0a1a3a"/></linearGradient></defs>${bodies[role]()}</svg>`;
};
export const pointerUrl = (set: SetName, color: string, role: Role) => `data:image/svg+xml;utf8,${encodeURIComponent(pointerSvg(set, color, role))}`;

// ------------------------------------------------- sets made by other people
export type PackFiles = Partial<Record<Role, { ext: 'cur' | 'ani'; bytes: Uint8Array }>>;
/** The order in which Windows lists a scheme; the handwriting pen cannot be replaced from outside. */
const SCHEME: Array<Role | null> = ['arrow', 'help', 'appstarting', 'wait', 'cross', 'ibeam', null, 'no', 'ns', 'we', 'nwse', 'nesw', 'all', 'up', 'hand'];
const NAMES: Array<[RegExp, Role | null]> = [
  [/person|location|(^|[^a-z])pin([^a-z]|$)|handwrit|nwpen|(^|[^a-z])pen([^a-z]|$)|рукоп/, null],
  [/help|справк/, 'help'], [/app.?start|work|background|фонов/, 'appstarting'], [/busy|wait|loading|занят/, 'wait'],
  [/cross|precis|точн/, 'cross'], [/text|beam|текст/, 'ibeam'], [/unavail|forbid|not.?allow|(^|[^a-z])no([^a-z]|$)|недоступ/, 'no'],
  [/nwse|(dgn|diag\w*)[ _-]?1/, 'nwse'], [/nesw|(dgn|diag\w*)[ _-]?2/, 'nesw'],
  [/vert|size_?ns|(^|[^a-z])ns([^a-z]|$)|вертик/, 'ns'], [/hori?z|size_?we|(^|[^a-z])(we|ew)([^a-z]|$)|горизон/, 'we'],
  [/move|size_?all|перемещ/, 'all'], [/alternat|(^|[^a-z])up/, 'up'], [/link|hand|ссыл/, 'hand'], [/arrow|normal|pointer|default|обычн|основн/, 'arrow'],
];
const base = (p: string) => p.replace(/^.*[\\/]/, '').toLowerCase();

/** What each file is for, by the installer's own list or else by the names. */
export const matchPack = (names: string[], inf = ''): Partial<Record<Role, string>> => {
  const found: Partial<Record<Role, string>> = {};
  const strings = new Map<string, string>();
  for (const m of inf.matchAll(/^[ \t]*([\w.-]+)[ \t]*=[ \t]*"?([^"\r\n;]*)"?/gm)) strings.set(m[1].toLowerCase(), m[2].trim());
  const scheme = /^.*Control Panel\\Cursors\\Schemes.*$/im.exec(inf)?.[0];
  if (scheme) {
    const files = [...scheme.replace(/%([\w.-]+)%/g, (all, k) => strings.get(k.toLowerCase()) ?? all).split(/Schemes"?\s*,/i)[1].matchAll(/([^,"]*)(?=,|"|$)/g)]
      .map((m) => m[1].trim()).filter((x) => /[\\/]/.test(x));
    files.forEach((f, i) => {
      const role = SCHEME[i];
      const name = names.find((n) => base(n) === base(f));
      if (role && name) found[role] = name;
    });
    if (found.arrow) return found;
  }
  for (const name of names) {
    const hit = NAMES.find(([re]) => re.test(base(name).replace(/\.\w+$/, '')));
    if (hit?.[1] && !found[hit[1]]) found[hit[1]] = name;
  }
  if (!found.arrow && names.length === 1) found.arrow = names[0];
  return found;
};

const kind = (b: Uint8Array): 'cur' | 'ani' | null => {
  if (b[0] === 0 && b[1] === 0 && b[2] === 2 && b[3] === 0) return 'cur';
  const text = (from: number) => String.fromCharCode(...b.subarray(from, from + 4));
  return text(0) === 'RIFF' && text(8) === 'ACON' ? 'ani' : null;
};
/** The first picture of an animated pointer, itself a .cur file. */
export const firstFrame = (b: Uint8Array): Uint8Array | null => {
  if (kind(b) === 'cur') return b;
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  for (let i = 12; i + 8 <= b.length; ) {
    const id = String.fromCharCode(...b.subarray(i, i + 4));
    const size = view.getUint32(i + 4, true);
    if (id === 'icon') return b.slice(i + 8, i + 8 + size);
    i += id === 'LIST' ? 12 : 8 + size + (size % 2);
  }
  return null;
};

const decode = (b: Uint8Array) => {
  const utf16 = (b[0] === 0xff && b[1] === 0xfe) || b[1] === 0;
  return new TextDecoder(utf16 ? 'utf-16le' : 'utf-8').decode(b);
};
export const readPack = (all: Array<{ name: string; bytes: Uint8Array }>): PackFiles => {
  const good = all.filter((f) => f.bytes.length < 8 * 1024 ** 2 && kind(f.bytes)).slice(0, 100);
  const inf = all.find((f) => /\.inf$/i.test(f.name));
  // A download may hold several sizes or colours; the folder with the most roles is the set.
  const folders = new Map<string, typeof good>();
  for (const f of good) {
    const folder = f.name.replace(/[^\\/]*$/, '');
    folders.set(folder, [...(folders.get(folder) ?? []), f]);
  }
  let best: PackFiles = {};
  for (const files of folders.values()) {
    const roles = matchPack(files.map((f) => f.name), inf ? decode(inf.bytes) : '');
    if (Object.keys(roles).length <= Object.keys(best).length) continue;
    best = {};
    for (const [role, name] of Object.entries(roles)) {
      const { bytes } = files.find((f) => f.name === name)!;
      best[role as Role] = { ext: kind(bytes)!, bytes };
    }
  }
  return best;
};
