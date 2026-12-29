/** Wallpapers drawn by the program itself, so they are sharp at any size and free of anyone's rights. */
type Ctx = CanvasRenderingContext2D;
type Draw = (c: Ctx, w: number, h: number, r: () => number) => void;

const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const down = (c: Ctx, h: number, ...stops: string[]) => {
  const g = c.createLinearGradient(0, 0, 0, h);
  stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s));
  return g;
};
const sky = (c: Ctx, w: number, h: number, ...stops: string[]) => {
  c.fillStyle = down(c, h, ...stops);
  c.fillRect(0, 0, w, h);
};
/** Soft round light; the colour is "r,g,b". */
const glow = (c: Ctx, x: number, y: number, radius: number, rgb: string, alpha: number) => {
  const g = c.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, `rgba(${rgb},${alpha})`);
  g.addColorStop(0.4, `rgba(${rgb},${alpha * 0.4})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  c.fillStyle = g;
  c.fillRect(x - radius, y - radius, radius * 2, radius * 2);
};
const stars = (c: Ctx, w: number, h: number, r: () => number, n: number) => {
  for (let i = 0; i < n; i += 1) {
    const s = r() ** 5;
    c.fillStyle = `rgba(${210 + r() * 45},${220 + r() * 35},255,${0.25 + r() * 0.7})`;
    c.beginPath();
    c.arc(r() * w, r() * h, (0.5 + s * 1.8) * (h / 1080), 0, 7);
    c.fill();
  }
};
/** A smooth line made of waves, from 0 to 1. */
const line = (r: () => number, rough: number) => {
  const parts = Array.from({ length: 7 }, (_, i) => ({ f: (i + 1) ** 1.6 * (0.7 + r() * 0.6), p: r() * 7, a: rough ** i }));
  const sum = parts.reduce((s, p) => s + p.a, 0);
  return (x: number) => 0.5 + parts.reduce((s, p) => s + Math.sin(x * p.f * 3 + p.p) * p.a, 0) / sum / 2;
};
const ridge = (c: Ctx, w: number, h: number, top: number, height: number, f: (x: number) => number, fill: string | CanvasGradient) => {
  c.fillStyle = fill;
  c.beginPath();
  c.moveTo(0, h);
  for (let i = 0; i <= 600; i += 1) c.lineTo((i / 600) * w, (top + (1 - f(i / 600)) * height) * h);
  c.lineTo(w, h);
  c.fill();
};
const star8 = (c: Ctx, x: number, y: number, radius: number) => {
  c.beginPath();
  for (let i = 0; i < 16; i += 1) {
    const a = (i * Math.PI) / 8;
    const d = i % 2 ? radius * 0.765 : radius;
    c[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  c.closePath();
};

const silk = (base: string[], hues: number[]): Draw => (c, w, h, r) => {
  sky(c, w, h, ...base);
  c.globalCompositeOperation = 'lighter';
  const a = line(r, 0.35);
  const b = line(r, 0.35);
  for (let k = 0; k < 90; k += 1) {
    const q = k / 90;
    c.strokeStyle = `hsla(${hues[0] + (hues[1] - hues[0]) * q},95%,60%,${0.05 + 0.16 * Math.sin(q * Math.PI)})`;
    c.lineWidth = (1 + 5 * q) * (h / 1080);
    c.beginPath();
    for (let i = 0; i <= 240; i += 1) {
      const x = i / 240;
      c.lineTo(x * w, (0.15 + 0.7 * (a(x) * (1 - q) + b(x * 0.8 + 0.1) * q)) * h);
    }
    c.stroke();
  }
  c.globalCompositeOperation = 'source-over';
};

export const WALLPAPERS: Record<string, Draw> = {
  aurora: (c, w, h, r) => {
    sky(c, w, h, '#020617', '#06142e', '#0b2a4a');
    stars(c, w, h * 0.8, r, 500);
    c.globalCompositeOperation = 'lighter';
    [[150, 0.3], [170, 0.22], [275, 0.26]].forEach(([hue, y]) => {
      const f = line(r, 0.45);
      const step = Math.ceil(w / 960); // whole pixels, or the seams between columns show
      for (let px = 0; px < w; px += step) {
        const x = px / w;
        const top = (y + f(x) * 0.28) * h;
        const tall = (0.16 + 0.2 * f(x * 3 + 2)) * h;
        const g = c.createLinearGradient(0, top - tall, 0, top + tall * 0.25);
        g.addColorStop(0, `hsla(${hue + 40},90%,55%,0)`);
        g.addColorStop(0.75, `hsla(${hue},90%,55%,${0.16 + 0.22 * f(x * 6)})`);
        g.addColorStop(1, `hsla(${hue},90%,60%,0)`);
        c.fillStyle = g;
        c.fillRect(px, top - tall, step, tall * 1.25);
      }
    });
    c.globalCompositeOperation = 'source-over';
    ridge(c, w, h, 0.68, 0.18, line(r, 0.6), '#04101f');
    ridge(c, w, h, 0.8, 0.14, line(r, 0.6), '#020812');
  },
  mountains: (c, w, h, r) => {
    sky(c, w, h, '#1e1b4b', '#7c3aed', '#fb7185', '#fed7aa');
    glow(c, w * 0.68, h * 0.5, h * 0.55, '255,240,200', 0.75);
    c.fillStyle = '#fff7e0';
    c.beginPath();
    c.arc(w * 0.68, h * 0.5, h * 0.055, 0, 7);
    c.fill();
    ['#b45a86', '#8a4380', '#5f3173', '#3b2160', '#1d1340', '#0c0924'].forEach((color, i) => {
      ridge(c, w, h, 0.42 + i * 0.085, 0.26 - i * 0.015, line(r, 0.62), down(c, h, color, color, i < 4 ? '#d5809a' : color));
    });
  },
  nebula: (c, w, h, r) => {
    sky(c, w, h, '#03020c', '#0a0620', '#03020c');
    c.globalCompositeOperation = 'lighter';
    const f = line(r, 0.5);
    ['88,28,220', '14,116,220', '219,39,119', '6,182,212'].forEach((rgb, k) => {
      for (let i = 0; i < 60; i += 1) {
        const x = r();
        glow(c, x * w, (0.2 + f(x) * 0.6 + (r() - 0.5) * (0.2 + k * 0.08)) * h, (0.08 + r() * 0.22) * h, rgb, 0.1);
      }
    });
    stars(c, w, h, r, 1600);
    for (let i = 0; i < 9; i += 1) glow(c, r() * w, r() * h, (0.01 + r() * 0.03) * h, '225,235,255', 0.9);
    c.globalCompositeOperation = 'source-over';
  },
  planet: (c, w, h, r) => {
    sky(c, w, h, '#02030a', '#061029');
    stars(c, w, h, r, 900);
    const x = w * 0.7;
    const y = h * 0.62;
    const R = h * 0.36;
    glow(c, x, y, R * 1.9, '0,170,255', 0.35);
    const g = c.createRadialGradient(x - R * 0.5, y - R * 0.55, R * 0.05, x, y, R);
    ['#d9fbff', '#38bdf8', '#1d4ed8', '#0b1550', '#02030f'].forEach((s, i) => g.addColorStop(i / 4, s));
    const ring = (from: number, to: number) => {
      for (let i = 0; i < 46; i += 1) {
        c.strokeStyle = `hsla(${195 + i},80%,${60 + r() * 25}%,${0.12 + r() * 0.4})`;
        c.lineWidth = R * 0.012;
        c.beginPath();
        c.ellipse(x, y, R * (1.3 + i * 0.012), R * (0.3 + i * 0.0035), -0.32, from, to);
        c.stroke();
      }
    };
    ring(Math.PI, Math.PI * 2);
    c.fillStyle = g;
    c.beginPath();
    c.arc(x, y, R, 0, 7);
    c.fill();
    ring(0, Math.PI);
  },
  silkBlue: silk(['#020617', '#0a1a44', '#020617'], [185, 270]),
  silkFire: silk(['#12030a', '#3b0a1e', '#0b0208'], [-30, 45]),
  girih: (c, w, h) => {
    // The eight-pointed star of Samarkand's tiles.
    sky(c, w, h, '#063b63', '#04507a', '#032c50');
    const s = h / 6;
    const u = h / 1080;
    for (let j = -1; j < 8; j += 1) for (let i = -1; i < w / s + 1; i += 1) {
      const x = i * s + (j % 2 ? s / 2 : 0);
      const y = j * s;
      star8(c, x, y, s * 0.5);
      c.fillStyle = (i + j) % 2 ? '#0e7fa8' : '#0a5f94';
      c.fill();
      c.strokeStyle = '#f2d58a';
      c.lineWidth = 3 * u;
      c.stroke();
      star8(c, x, y, s * 0.33);
      c.fillStyle = '#f6f1df';
      c.fill();
      c.lineWidth = 1.5 * u;
      c.stroke();
      star8(c, x, y, s * 0.2);
      c.fillStyle = '#12a5b8';
      c.fill();
      star8(c, x, y, s * 0.08);
      c.fillStyle = '#f2c14e';
      c.fill();
    }
    const g = c.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, w * 0.65);
    g.addColorStop(0, 'rgba(0,15,35,0.1)');
    g.addColorStop(1, 'rgba(0,10,25,0.75)');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  },
  neonGrid: (c, w, h, r) => {
    sky(c, w, h, '#0b0221', '#2a0a55', '#8a1577', '#ff6a88');
    stars(c, w, h * 0.45, r, 260);
    const y = h * 0.6;
    const R = h * 0.24;
    glow(c, w / 2, y - R * 0.5, R * 2.4, '255,90,160', 0.5);
    c.save();
    c.beginPath();
    for (let i = 0; i < 9; i += 1) c.rect(0, y - R * 1.6 + (i ? R * (0.75 + i * 0.105) : 0), w, i ? R * (0.092 - i * 0.007) : R * 0.84);
    c.clip();
    const g = c.createLinearGradient(0, y - R * 1.5, 0, y);
    g.addColorStop(0, '#ffe66d');
    g.addColorStop(1, '#ff2e88');
    c.fillStyle = g;
    c.beginPath();
    c.arc(w / 2, y - R * 0.55, R, 0, 7);
    c.fill();
    c.restore();
    ridge(c, w, h, 0.5, 0.12, line(r, 0.7), '#1a0638');
    c.fillStyle = down(c, h, '#12032c', '#12032c', '#05010f');
    c.fillRect(0, y, w, h - y);
    c.strokeStyle = '#ff3fd0';
    c.shadowColor = '#ff3fd0';
    c.shadowBlur = h * 0.008;
    c.lineWidth = h * 0.0017;
    for (let i = 0; i < 16; i += 1) {
      const q = y + (h - y) * (i / 15) ** 2.2;
      c.beginPath();
      c.moveTo(0, q);
      c.lineTo(w, q);
      c.stroke();
    }
    for (let i = -24; i <= 24; i += 1) {
      c.beginPath();
      c.moveTo(w / 2 + i * w * 0.022, y);
      c.lineTo(w / 2 + i * w * 0.16, h);
      c.stroke();
    }
    c.shadowBlur = 0;
  },
  dunes: (c, w, h, r) => {
    sky(c, w, h, '#0f2747', '#3f6d95', '#f3b27a', '#ffe0b0');
    glow(c, w * 0.28, h * 0.4, h * 0.5, '255,236,190', 0.7);
    [['#e8a35e', '#a85a2f'], ['#d98746', '#7d3b20'], ['#b9652f', '#552315'], ['#8a4320', '#2f110c']].forEach(([a, b], i) => {
      const f = line(r, 0.22);
      const g = c.createLinearGradient(0, h * (0.45 + i * 0.12), w * 0.35, h * (0.85 + i * 0.1));
      g.addColorStop(0, a);
      g.addColorStop(1, b);
      ridge(c, w, h, 0.46 + i * 0.125, 0.2, f, g);
    });
  },
  forest: (c, w, h, r) => {
    sky(c, w, h, '#0c2a33', '#2f6a69', '#a8d5c2');
    glow(c, w * 0.55, h * 0.36, h * 0.5, '235,255,235', 0.55);
    ['#5d9c91', '#3a786f', '#1f544f', '#0f3634', '#061b1c'].forEach((color, i) => {
      const f = line(r, 0.5);
      const base = 0.46 + i * 0.1;
      ridge(c, w, h, base, 0.14, f, color);
      for (let k = 0; k < 170 - i * 22; k += 1) {
        const x = r();
        const tall = (0.035 + r() * 0.03) * (1 + i * 0.75) * h;
        const y = (base + (1 - f(x)) * 0.14) * h + tall * 0.12;
        for (let q = 0; q < 5; q += 1) {
          const t = y - tall + (tall * q) / 5.5;
          const wide = tall * (0.07 + q * 0.045);
          c.beginPath();
          c.moveTo(x * w, t);
          c.lineTo(x * w - wide, t + tall * 0.3);
          c.lineTo(x * w + wide, t + tall * 0.3);
          c.fill();
        }
      }
      if (i < 4) sky2(c, w, h, base);
    });
  },
  crystal: (c, w, h, r) => {
    const n = 9;
    const p = Array.from({ length: n + 1 }, (_, j) => Array.from({ length: 17 }, (_, i) => ({
      x: ((i + (r() - 0.5) * 0.75) / 15 - 0.03) * w, y: ((j + (r() - 0.5) * 0.75) / (n - 1) - 0.06) * h,
    })));
    for (let j = 0; j < n; j += 1) for (let i = 0; i < 16; i += 1) {
      [[p[j][i], p[j][i + 1], p[j + 1][i]], [p[j][i + 1], p[j + 1][i + 1], p[j + 1][i]]].forEach((t) => {
        const x = (t[0].x + t[1].x + t[2].x) / 3 / w;
        const y = (t[0].y + t[1].y + t[2].y) / 3 / h;
        c.fillStyle = `hsl(${188 + x * 95 + y * 20},${70 + r() * 15}%,${14 + (1 - y) * 24 + r() * 11}%)`;
        c.strokeStyle = c.fillStyle;
        c.lineWidth = h / 700;
        c.beginPath();
        t.forEach((q, k) => c[k ? 'lineTo' : 'moveTo'](q.x, q.y));
        c.closePath();
        c.fill();
        c.stroke();
      });
    }
  },
  nova: (c, w, h, r) => {
    sky(c, w, h, '#030611', '#071a3a', '#030611');
    const x = w / 2;
    const y = h * 0.52;
    c.globalCompositeOperation = 'lighter';
    glow(c, x, y, h * 0.8, '0,136,255', 0.45);
    for (let i = 0; i < 260; i += 1) {
      const a = r() * Math.PI * 2;
      const from = h * (0.17 + r() * 0.03);
      const to = from + h * (0.04 + r() ** 3 * 0.6);
      const g = c.createLinearGradient(x + Math.cos(a) * from, y + Math.sin(a) * from, x + Math.cos(a) * to, y + Math.sin(a) * to);
      g.addColorStop(0, `hsla(${185 + r() * 40},100%,65%,0.55)`);
      g.addColorStop(1, 'hsla(200,100%,60%,0)');
      c.strokeStyle = g;
      c.lineWidth = (0.6 + r() * 1.8) * (h / 1080);
      c.beginPath();
      c.moveTo(x + Math.cos(a) * from, y + Math.sin(a) * from);
      c.lineTo(x + Math.cos(a) * to, y + Math.sin(a) * to);
      c.stroke();
    }
    [[0.17, 5, 0.95], [0.185, 1.5, 0.5], [0.24, 1, 0.3], [0.33, 1, 0.18]].forEach(([radius, width, alpha]) => {
      c.strokeStyle = `rgba(0,229,255,${alpha})`;
      c.lineWidth = width * (h / 1080);
      c.beginPath();
      c.arc(x, y, radius * h, 0, 7);
      c.stroke();
    });
    glow(c, x, y, h * 0.17, '0,229,255', 0.6);
    c.globalCompositeOperation = 'source-over';
  },
};
/** Mist between rows of trees. */
function sky2(c: Ctx, w: number, h: number, base: number) {
  const g = c.createLinearGradient(0, (base + 0.03) * h, 0, (base + 0.2) * h);
  g.addColorStop(0, 'rgba(190,230,215,0)');
  g.addColorStop(1, 'rgba(190,230,215,0.3)');
  c.fillStyle = g;
  c.fillRect(0, (base + 0.03) * h, w, h);
}

export const drawWallpaper = (id: string, w: number, h: number): HTMLCanvasElement => {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext('2d')!;
  WALLPAPERS[id](c, w, h, random(id.length * 7919 + id.charCodeAt(0)));
  if (w > 1000) {
    // Fine grain keeps wide gradients from showing steps.
    const grain = document.createElement('canvas');
    grain.width = grain.height = 256;
    const g = grain.getContext('2d')!;
    const data = g.createImageData(256, 256);
    const r = random(5);
    for (let i = 0; i < data.data.length; i += 4) {
      data.data.fill(r() < 0.5 ? 0 : 255, i, i + 3);
      data.data[i + 3] = r() * 7;
    }
    g.putImageData(data, 0, 0);
    c.fillStyle = c.createPattern(grain, 'repeat')!;
    c.fillRect(0, 0, w, h);
  }
  return canvas;
};

/** At least 3840 wide, in the shape of the screen. */
export const wallpaperSize = () => {
  const w = Math.max(3840, Math.round(screen.width * devicePixelRatio));
  return { w, h: Math.round((w * screen.height) / screen.width) };
};
export const toJpeg = async (canvas: HTMLCanvasElement) =>
  new Uint8Array(await (await new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('canvas'))), 'image/jpeg', 0.95))).arrayBuffer());

/** The person's own picture, cut to fill the screen, with the width it really had. */
export const ownPicture = async (file: File) => {
  const image = await createImageBitmap(file);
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
