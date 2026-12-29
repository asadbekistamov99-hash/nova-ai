/** A .cur file from straight RGBA pixels; `tip` is the clicking point as parts of the size. */
export const cursorFile = (size: number, pixels: Uint8Array, tip: [number, number] = [0.04, 0.04]): Buffer => {
  const maskRow = Math.ceil(size / 32) * 4;
  const image = Buffer.alloc(40 + size * size * 4 + maskRow * size);
  image.writeUInt32LE(40, 0);
  image.writeInt32LE(size, 4);
  image.writeInt32LE(size * 2, 8);
  image.writeUInt16LE(1, 12);
  image.writeUInt16LE(32, 14);
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
    const from = ((size - 1 - y) * size + x) * 4;
    const to = 40 + (y * size + x) * 4;
    image[to] = pixels[from + 2];
    image[to + 1] = pixels[from + 1];
    image[to + 2] = pixels[from];
    image[to + 3] = pixels[from + 3];
  }
  const head = Buffer.alloc(22);
  const point = (v: number) => Math.min(size - 1, Math.max(0, Math.round(size * v)));
  [0, 2, 1].forEach((v, i) => head.writeUInt16LE(v, i * 2));
  head[6] = head[7] = size;
  head.writeUInt16LE(point(tip[0]), 10);
  head.writeUInt16LE(point(tip[1]), 12);
  head.writeUInt32LE(image.length, 14);
  head.writeUInt32LE(22, 18);
  return Buffer.concat([head, image]);
};
