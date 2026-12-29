/** Pointer shapes on a 64×64 field; the tip is always at the top left. */
const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" stroke-linejoin="round" stroke-linecap="round">
<defs><linearGradient id="b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#8fa9c4"/></linearGradient>
<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff3b0"/><stop offset="1" stop-color="#e08a00"/></linearGradient>
<linearGradient id="n" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#00f0ff"/><stop offset="1" stop-color="#0066ff"/></linearGradient>
<linearGradient id="f" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff2a8"/><stop offset=".5" stop-color="#ff8a00"/><stop offset="1" stop-color="#e3002b"/></linearGradient>
<linearGradient id="p" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffd1f3"/><stop offset="1" stop-color="#a21caf"/></linearGradient></defs>${body}</svg>`;
const ARROW = 'M3 3 L3 47 L14 37 L21 54 L30 50 L23 34 L38 33 Z';

export const CURSORS: Record<string, string> = {
  sword: svg(`<path d="M2 2 L15 6 L43 34 L34 43 L6 15 Z" fill="url(#b)" stroke="#16202e" stroke-width="2.5"/><path d="M4 4 L38 38" stroke="#5c738c" stroke-width="2"/>
<path d="M27 47 L47 27 L51 31 L31 51 Z" fill="url(#g)" stroke="#16202e" stroke-width="2.5"/><path d="M42 42 L54 54" stroke="#16202e" stroke-width="9"/><path d="M42 42 L54 54" stroke="#8b1e2d" stroke-width="5"/><circle cx="56" cy="56" r="5" fill="url(#g)" stroke="#16202e" stroke-width="2.5"/>`),
  katana: svg(`<path d="M2 2 Q26 14 44 38 L39 43 Q18 24 2 2 Z" fill="url(#b)" stroke="#111827" stroke-width="2.2"/><ellipse cx="42" cy="42" rx="8" ry="3.6" transform="rotate(-45 42 42)" fill="url(#g)" stroke="#111827" stroke-width="2.2"/>
<path d="M45 45 L59 60" stroke="#111827" stroke-width="8.5"/><path d="M46 46 L58.500 59.500" stroke="#dc2626" stroke-width="4.500" stroke-dasharray="3 4"/>`),
  neon: svg(`<path d="${ARROW}" fill="#04122b" stroke="#00e5ff" stroke-opacity=".35" stroke-width="7"/><path d="${ARROW}" fill="url(#n)" fill-opacity=".55" stroke="#7ff6ff" stroke-width="2.6"/>`),
  gold: svg(`<path d="${ARROW}" fill="url(#g)" stroke="#4a2c00" stroke-width="3"/><path d="M8 13 L8 36" stroke="#fff" stroke-opacity=".8" stroke-width="2.5"/>`),
  crystal: svg(`<path d="M3 3 L34 18 L46 46 L18 34 Z" fill="url(#p)" stroke="#3b0764" stroke-width="2.800"/><path d="M3 3 L26 26 M34 18 L26 26 L18 34 M26 26 L46 46" stroke="#fff" stroke-opacity=".75" stroke-width="1.800" fill="none"/>`),
  flame: svg(`<path d="M2 2 C20 6 28 13 30 22 C34 19 35 16 34 11 C47 20 54 33 49 45 C44 58 25 60 17 48 C12 40 15 34 18 31 C11 26 5 15 2 2 Z" fill="url(#f)" stroke="#5b0a0a" stroke-width="2.800"/><path d="M28 34 C38 38 40 47 33 51 C25 53 21 45 28 34 Z" fill="#fff6c4"/>`),
  wand: svg(`<path d="M12 12 L56 56" stroke="#111827" stroke-width="9"/><path d="M12 12 L56 56" stroke="#3f2a5c" stroke-width="5"/><path d="M14 14 L22 22 M50 50 L56 56" stroke="#fff" stroke-width="5"/>
<path d="M3 3 L13 8 L22 4 L18 13 L23 22 L13 18 L4 22 L8 13 Z" fill="url(#g)" stroke="#4a2c00" stroke-width="2"/><circle cx="33" cy="10" r="2.500" fill="#7ff6ff"/><circle cx="10" cy="33" r="2.500" fill="#ff9de6"/>`),
  pencil: svg(`<path d="M2 2 L18 8 L58 48 L48 58 L8 18 Z" fill="#fbbf24" stroke="#1f2937" stroke-width="2.800"/><path d="M2 2 L18 8 L8 18 Z" fill="#fde7c3" stroke="#1f2937" stroke-width="2"/><path d="M2 2 L9 5 L5 9 Z" fill="#111827"/><path d="M50 40 L58 48 L48 58 L40 50 Z" fill="#fb7185" stroke="#1f2937" stroke-width="2.800"/><path d="M13 13 L45 45" stroke="#b45309" stroke-width="2"/>`),
};

/** The person's own shape, kept as a picture of 128 pixels. */
const OWN = 'nova_own_cursor';
interface OwnCursor { url: string; tip: [number, number] }
export const ownCursor = (): OwnCursor | null => {
  try {
    return JSON.parse(localStorage.getItem(OWN) ?? 'null');
  } catch {
    return null;
  }
};
export const cursorUrl = (id: string) => (CURSORS[id] ? `data:image/svg+xml;utf8,${encodeURIComponent(CURSORS[id])}` : ownCursor()?.url ?? '');

const draw = (size: number) => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  c.imageSmoothingQuality = 'high';
  return { canvas, c };
};

/** Takes a .cur or a picture with a clear background. */
export const importCursor = async (file: File) => {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const isCur = bytes[0] === 0 && bytes[1] === 0 && bytes[2] === 2 && bytes[3] === 0;
  const image = new Image();
  const source = URL.createObjectURL(new Blob([bytes], { type: isCur ? 'image/x-icon' : file.type || 'image/png' }));
  try {
    image.src = source;
    await image.decode();
    const w = image.naturalWidth;
    const h = image.naturalHeight;
    const k = 128 / Math.max(w, h);
    const { canvas, c } = draw(128);
    c.drawImage(image, 0, 0, w * k, h * k);
    let tip: [number, number] | null = null;
    if (isCur) {
      // The clicking point belongs to the largest picture in the file, which is the one shown.
      const view = new DataView(bytes.buffer);
      let best = -1;
      for (let i = 0; i < view.getUint16(4, true); i += 1) {
        const at = 6 + i * 16;
        const width = bytes[at] || 256;
        if (width === w && best < width) {
          best = width;
          tip = [(view.getUint16(at + 4, true) * k) / 128, (view.getUint16(at + 6, true) * k) / 128];
        }
      }
    }
    const { data } = c.getImageData(0, 0, 128, 128);
    let filled = 0;
    let nearest = Infinity;
    for (let i = 0; i < 128 * 128; i += 1) {
      const x = i % 128;
      const y = (i - x) / 128;
      if (data[i * 4 + 3] < 100) continue;
      filled += 1;
      if (!isCur && x + y < nearest) {
        nearest = x + y;
        tip = [x / 128, y / 128];
      }
    }
    if (!tip || filled > w * k * h * k * 0.9) throw new Error('not-clear');
    localStorage.setItem(OWN, JSON.stringify({ url: canvas.toDataURL('image/png'), tip }));
  } finally {
    URL.revokeObjectURL(source);
  }
};

/** Straight RGBA pixels of a picture. */
export const picturePixels = async (url: string, size: number) => {
  const image = new Image(size, size);
  image.src = url;
  await image.decode();
  const { c } = draw(size);
  c.drawImage(image, 0, 0, size, size);
  return new Uint8Array(c.getImageData(0, 0, size, size).data);
};
export const cursorPixels = async (id: string, size: number) => ({
  size, pixels: await picturePixels(cursorUrl(id), size), tip: CURSORS[id] ? undefined : ownCursor()?.tip,
});
