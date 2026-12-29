/** The app's own wallpapers: `public/walls/<id>.webp`, 3840×2160, with a small `<id>-s.webp` beside each. */
export const WALLPAPERS = ['crown', 'chrome', 'car', 'peak', 'knight', 'fuji', 'wave', 'greenCar'] as const;
export const wallThumb = (id: string) => `./walls/${id}-s.webp`;
export const wallFile = (id: string) => `./walls/${id}.webp`;

/** At least 3840 wide, in the shape of the screen. */
export const wallpaperSize = () => {
  const w = Math.max(3840, Math.round(screen.width * devicePixelRatio));
  return { w, h: Math.round((w * screen.height) / screen.width) };
};
export const toJpeg = async (canvas: HTMLCanvasElement) =>
  new Uint8Array(await (await new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('canvas'))), 'image/jpeg', 0.95))).arrayBuffer());

/** The app's own picture, ready to be drawn. */
export const wallImage = async (id: string) => {
  const image = new Image();
  image.src = wallFile(id);
  await image.decode();
  return image;
};

/** A picture cut to fill the screen, with the width it really had. */
export const fitPicture = async (source: Blob | HTMLImageElement) => {
  const image = await createImageBitmap(source);
  const { w, h } = wallpaperSize();
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const k = Math.max(w / image.width, h / image.height);
  const c = canvas.getContext('2d')!;
  c.imageSmoothingQuality = 'high';
  c.drawImage(image, (w - image.width * k) / 2, (h - image.height * k) / 2, image.width * k, image.height * k);
  const small = document.createElement('canvas');
  small.width = 384;
  small.height = Math.round((384 * h) / w);
  small.getContext('2d')!.drawImage(canvas, 0, 0, small.width, small.height);
  return { width: image.width, jpeg: await toJpeg(canvas), thumb: await toJpeg(small) };
};
