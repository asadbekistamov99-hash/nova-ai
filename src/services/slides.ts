/** Presentations from a plain description of each slide. */
export interface Slide {
  title: string; points: string[]; text: string; table: string[][];
  left: { title: string; points: string[] } | null; right: { title: string; points: string[] } | null;
  number: { value: string; label: string } | null;
  picture: string; notes: string;
}
export interface Deck { title: string; subtitle: string; style: string; slides: Slide[] }

const STYLES: Record<string, { back: string; panel: string; text: string; soft: string; accent: string }> = {
  light: { back: 'FFFFFF', panel: 'EEF4FF', text: '14213D', soft: '5B6B88', accent: '2563EB' },
  dark: { back: '071126', panel: '0F2044', text: 'F4F8FF', soft: '9FB3D1', accent: '22D3EE' },
  medical: { back: 'FFFFFF', panel: 'E6F6F4', text: '12343B', soft: '55757A', accent: '0D9488' },
  warm: { back: 'FFFBF5', panel: 'FDEEDC', text: '3B2314', soft: '86695A', accent: 'D9580D' },
};
const s = (v: unknown, most = 400) => String(v ?? '').trim().slice(0, most);
const strings = (v: unknown, n = 12) => (Array.isArray(v) ? v : typeof v === 'string' ? v.split('\n') : []).map((x) => s(x).replace(/^[-•*]\s+/, '')).filter(Boolean).slice(0, n);
const column = (v: any) => (v && typeof v === 'object' && (v.title || v.points) ? { title: s(v.title, 80), points: strings(v.points, 8) } : null);

export const readSlides = (value: unknown): Slide[] =>
  (Array.isArray(value) ? value : []).filter((v) => v && typeof v === 'object').slice(0, 60).map((v: any) => ({
    title: s(v.title, 160), points: strings(v.points), text: s(v.text, 1200),
    table: (Array.isArray(v.table) ? v.table : []).filter(Array.isArray).slice(0, 12).map((r: unknown[]) => r.slice(0, 6).map((c) => s(c, 120))).filter((r: string[]) => r.length),
    left: column(v.left), right: column(v.right),
    number: v.number?.value !== undefined ? { value: s(v.number.value, 20), label: s(v.number.label, 200) } : null,
    picture: s(v.picture, 500), notes: s(v.notes, 3000),
  }));

export const outline = (deck: Deck) => [deck.title, ...deck.slides.map((x, i) => `${i + 2}. ${x.title}`)].join('\n');

/** The biggest letters with which the lines still fit into a box, in points; w and h in inches. */
export const fitSize = (lines: string[], w: number, h: number, most = 24, least = 11): number => {
  for (let size = most; size > least; size -= 1) {
    const inLine = (w * 72) / (size * 0.52);
    const rows = lines.reduce((n, l) => n + Math.max(1, Math.ceil(l.length / inLine)), 0);
    if ((rows * size * 1.2 + lines.length * size * 0.45) / 72 <= h) return size;
  }
  return least;
};

/** pictures: what was found under the "picture" of a slide, by its place in the list. */
export const buildDeck = async (deck: Deck, pictures: Record<number, { data: string; width: number; height: number }> = {}): Promise<Uint8Array> => {
  const { default: Pptx } = await import('pptxgenjs');
  const file = new Pptx();
  const c = STYLES[deck.style] ?? STYLES.light;
  const font = 'Segoe UI';
  file.layout = 'LAYOUT_WIDE'; // 13.33 x 7.5 inches
  file.title = deck.title;
  file.theme = { headFontFace: font, bodyFontFace: font };

  const first = file.addSlide();
  first.background = { color: c.back };
  first.addShape('rect', { x: 0, y: 0, w: 0.35, h: 7.5, fill: { color: c.accent } });
  first.addText(deck.title, { x: 1, y: 1.9, w: 11.3, h: 2.2, fontSize: fitSize([deck.title], 11.3, 2, 50, 26), bold: true, color: c.text, fontFace: font, valign: 'bottom', margin: 0 });
  first.addShape('rect', { x: 1, y: 4.35, w: 1.6, h: 0.07, fill: { color: c.accent } });
  if (deck.subtitle) first.addText(deck.subtitle, { x: 1, y: 4.6, w: 11.3, h: 1.1, fontSize: 20, color: c.soft, fontFace: font, valign: 'top', margin: 0 });

  deck.slides.forEach((slide, i) => {
    const page = file.addSlide();
    page.background = { color: c.back };
    page.addShape('rect', { x: 0.6, y: 0.55, w: 0.09, h: 0.8, fill: { color: c.accent } });
    page.addText(slide.title, { x: 0.9, y: 0.45, w: 11.8, h: 1, fontSize: fitSize([slide.title], 11.8, 0.95, 32, 18), bold: true, color: c.text, fontFace: font, valign: 'middle', margin: 0 });
    page.addText(String(i + 2), { x: 12.2, y: 6.95, w: 0.6, h: 0.3, fontSize: 11, color: c.soft, fontFace: font, align: 'right', margin: 0 });
    if (slide.notes) page.addNotes(slide.notes);

    const bullets = (points: string[], x: number, y: number, w: number, h: number, most = 24) => {
      const size = fitSize(points, w - 0.35, h, most);
      page.addText(points.map((text, n) => ({ text, options: { bullet: { indent: size }, breakLine: n < points.length - 1, paraSpaceAfter: size * 0.45 } })), {
        x, y, w, h, fontSize: size, color: c.text, fontFace: font, valign: 'top', margin: 0,
      });
    };
    const picture = pictures[i];
    let [x, y, w, h] = [0.9, 1.75, 11.5, 5];
    if (picture) {
      const room = { w: slide.points.length || slide.text || slide.table.length ? 5 : 11.5, h: 4.9 };
      const scale = Math.min(room.w / picture.width, room.h / picture.height);
      const [pw, ph] = [picture.width * scale, picture.height * scale];
      page.addImage({ data: picture.data, x: x + w - room.w + (room.w - pw) / 2, y: y + (room.h - ph) / 2, w: pw, h: ph });
      w -= room.w + 0.4;
      if (w < 1) return;
    }
    if (slide.number) {
      page.addText(slide.number.value, { x, y, w: 4.2, h: 1.7, fontSize: fitSize([slide.number.value], 4, 1.5, 72, 28), bold: true, color: c.accent, fontFace: font, valign: 'middle', margin: 0 });
      page.addText(slide.number.label, { x: x + 4.4, y, w: Math.max(2, w - 4.4), h: 1.7, fontSize: 20, color: c.soft, fontFace: font, valign: 'middle', margin: 0 });
      y += 1.95;
      h -= 1.95;
    }
    if (slide.left || slide.right) {
      const both = [slide.left, slide.right].filter((k) => !!k);
      const wide = (w - 0.4 * (both.length - 1)) / both.length;
      both.forEach((k, n) => {
        const at = x + n * (wide + 0.4);
        page.addShape('roundRect', { x: at, y, w: wide, h, fill: { color: c.panel }, rectRadius: 0.12 });
        page.addText(k.title, { x: at + 0.3, y: y + 0.2, w: wide - 0.6, h: 0.6, fontSize: 20, bold: true, color: c.accent, fontFace: font, valign: 'middle', margin: 0 });
        bullets(k.points, at + 0.3, y + 0.95, wide - 0.6, h - 1.15, 20);
      });
      return;
    }
    if (slide.table.length) {
      const columns = Math.max(...slide.table.map((r) => r.length));
      const size = Math.min(18, fitSize(slide.table.map((r) => r.reduce((a, b) => (a.length > b.length ? a : b), '')), w / columns - 0.25, h - slide.table.length * 0.16, 18, 10));
      page.addTable(slide.table.map((row, r) => Array.from({ length: columns }, (_, k) => ({
        text: row[k] ?? '', options: { bold: !r, color: r ? c.text : deck.style === 'dark' ? c.back : 'FFFFFF', fill: { color: r ? (r % 2 ? c.back : c.panel) : c.accent } },
      }))), { x, y, w, fontSize: size, fontFace: font, border: { type: 'solid', pt: 0.75, color: c.panel }, valign: 'middle', margin: [0.08, 0.12, 0.08, 0.12] });
      return;
    }
    if (slide.text && slide.points.length) {
      const part = Math.min(1.6, h / 3);
      page.addText(slide.text, { x, y, w, h: part, fontSize: fitSize([slide.text], w, part, 20), color: c.soft, fontFace: font, valign: 'top', margin: 0 });
      y += part + 0.2;
      h -= part + 0.2;
    } else if (slide.text) page.addText(slide.text, { x, y, w, h, fontSize: fitSize(slide.text.split('\n'), w, h, 26), color: c.text, fontFace: font, valign: 'top', margin: 0 });
    if (slide.points.length) bullets(slide.points, x, y, w, h);
  });
  return (await file.write({ outputType: 'uint8array' })) as Uint8Array;
};
