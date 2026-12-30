import type { RobotState } from '../../stores/useRobotStore';

/**
 * Brings the robot's picture to life: the shader bends the picture itself (head, arm, breathing),
 * and the face on its screen is drawn anew for every frame.
 * All places are pixels of the 1728×1760 picture.
 */
const SIZE = [1728, 1760];
const FACE = [740, 215, 580, 520]; // x, y, width, height of the screen's lively part

// ------------------------------------------------------------------ the face
/** Eye: half width, height above and below its corners, shift down. Mouth: half width, upper and lower curve. */
interface Eye { w: number; t: number; b: number; y: number }
interface Look {
  left: Eye; right: Eye;
  mouth: { w: number; t: number; b: number };
  brow: { ly: number; la: number; ry: number; ra: number };
  /** Direction of the eyes, tilt of the head, lift of the arm and turn of the hand, height of the whole robot. */
  pose: { gx: number; gy: number; tilt: number; arm: number; hand: number; lift: number };
}
const HAPPY: Eye = { w: 58, t: 48, b: -40, y: 34 };
const OPEN: Eye = { w: 42, t: 56, b: 56, y: 0 };
const WIDE: Eye = { w: 47, t: 66, b: 66, y: -4 };
const HALF: Eye = { w: 46, t: 24, b: 44, y: 4 };
const SHUT: Eye = { w: 50, t: -14, b: 18, y: 12 };
const SAD: Eye = { w: 42, t: 34, b: 48, y: 8 };
const SMILE = { w: 56, t: 12, b: 60 };
const base: Look = {
  left: OPEN, right: OPEN, mouth: SMILE, brow: { ly: 0, la: -0.25, ry: 0, ra: 0.12 },
  pose: { gx: 0, gy: 0, tilt: 0, arm: 0, hand: 0, lift: 0 },
};
type Change = { [K in keyof Look]?: Partial<Look[K]> };
const look = (c: Change): Look => ({
  left: { ...base.left, ...c.left }, right: { ...base.right, ...c.right }, mouth: { ...base.mouth, ...c.mouth },
  brow: { ...base.brow, ...c.brow }, pose: { ...base.pose, ...c.pose },
});

export type Mood = 'calm' | 'happy' | 'wink' | 'curious' | 'greet' | 'sleep' | 'listen' | 'think' | 'work' | 'speak' | 'joy' | 'sorry';
const MOODS: Record<Mood, Look> = {
  calm: look({}),
  happy: look({ left: HAPPY, right: HAPPY, brow: { ly: -10, ry: -10 } }),
  wink: look({ right: HAPPY, mouth: { w: 50, t: 16, b: 58 }, brow: { ly: -14, ry: 6 }, pose: { tilt: 0.05 } }),
  curious: look({ left: WIDE, mouth: { w: 20, t: -16, b: 18 }, brow: { ly: -24, la: -0.35, ry: 8 }, pose: { tilt: -0.07 } }),
  greet: look({ left: HAPPY, right: HAPPY, mouth: { w: 60, t: 8, b: 76 }, brow: { ly: -16, ry: -16 }, pose: { tilt: 0.04, arm: 0.07 } }),
  sleep: look({ left: SHUT, right: SHUT, mouth: { w: 16, t: -8, b: 10 }, brow: { ly: 12, ry: 12 }, pose: { tilt: 0.06, gy: 0.5, arm: -0.05 } }),
  listen: look({ left: WIDE, right: WIDE, mouth: { w: 30, t: 6, b: 26 }, brow: { ly: -20, ry: -20 }, pose: { tilt: -0.05 } }),
  think: look({ left: HALF, right: OPEN, mouth: { w: 24, t: 2, b: 6 }, brow: { ly: 10, la: 0.1, ry: -24, ra: 0 }, pose: { gx: 0.7, gy: -0.8, tilt: 0.05, arm: 0.03 } }),
  work: look({ left: HALF, right: HALF, mouth: { w: 30, t: 0, b: 8 }, brow: { ly: 6, la: 0, ry: 6, ra: 0 } }),
  speak: look({ mouth: { w: 46, t: -4, b: 24 }, brow: { ly: -8, ry: -8 } }),
  joy: look({ left: HAPPY, right: HAPPY, mouth: { w: 66, t: 4, b: 88 }, brow: { ly: -22, ry: -22 }, pose: { arm: 0.08 } }),
  sorry: look({ left: SAD, right: SAD, mouth: { w: 40, t: -34, b: -28 }, brow: { ly: 0, la: -0.65, ry: 0, ra: 0.6 }, pose: { gy: 0.35, tilt: 0.05, arm: -0.04 } }),
};
const OF_STATE: Record<RobotState, Mood | null> = {
  IDLE: null, LISTENING: 'listen', THINKING: 'think', PROCESSING: 'work', SPEAKING: 'speak', SUCCESS: 'joy', ERROR: 'sorry',
};
const COLOR: Partial<Record<RobotState, [number, number, number]>> = {
  THINKING: [190, 140, 255], PROCESSING: [90, 170, 255], SUCCESS: [70, 240, 170], ERROR: [255, 120, 110],
};
const CYAN: [number, number, number] = [88, 240, 255];

const drawFace = (c: CanvasRenderingContext2D, l: Look, color: number[], blink: number, time: number, mood: Mood) => {
  const k = c.canvas.width / FACE[2];
  c.setTransform(k, 0, 0, k, 0, 0);
  c.clearRect(0, 0, FACE[2], FACE[3]);
  c.translate(1036 - FACE[0], 462 - FACE[1]);
  c.rotate(-0.27);
  const css = `rgb(${color.map(Math.round).join()})`;
  c.fillStyle = c.strokeStyle = css;
  c.shadowColor = css;
  c.shadowBlur = 26 * k; // shadows are not scaled with the rest
  c.lineJoin = c.lineCap = 'round';
  const gx = l.pose.gx * 26;
  const gy = l.pose.gy * 20;
  const eye = (x: number, e: Eye, size: number) => {
    const t = e.t * blink + 3 * (1 - blink);
    const b = e.b * blink + 3 * (1 - blink);
    c.save();
    c.translate(x + gx, e.y + gy);
    c.scale(size, size);
    c.lineWidth = 18;
    c.beginPath();
    c.moveTo(-e.w, 0);
    c.bezierCurveTo(-e.w * 0.92, -t * 1.33, e.w * 0.92, -t * 1.33, e.w, 0);
    c.bezierCurveTo(e.w * 0.92, b * 1.33, -e.w * 0.92, b * 1.33, -e.w, 0);
    c.fill();
    c.stroke();
    // A glint in the open eye.
    const open = Math.min(1, Math.max(0, (t + b - 60) / 50));
    if (open > 0) {
      c.shadowBlur = 0;
      c.globalAlpha = open * 0.85;
      c.fillStyle = '#fff';
      c.beginPath();
      c.ellipse(e.w * 0.34, -t * 0.42, 10, 13, 0.3, 0, 7);
      c.fill();
    }
    c.restore();
  };
  eye(-157, l.left, 1.06);
  eye(159, l.right, 0.94);
  const brow = (x: number, y: number, angle: number, size: number) => {
    c.save();
    c.translate(x + gx * 0.7, y + gy * 0.7);
    c.rotate(angle);
    c.lineWidth = 10;
    c.beginPath();
    c.moveTo(-36 * size, 8);
    c.quadraticCurveTo(0, -14, 36 * size, 8);
    c.stroke();
    c.restore();
  };
  brow(-187, -122 + l.brow.ly, l.brow.la, 1.05);
  brow(165, -122 + l.brow.ry, l.brow.ra, 0.95);
  const m = l.mouth;
  c.save();
  c.translate(-8 + gx * 0.8, 128 + gy * 0.8);
  c.lineWidth = 13;
  c.beginPath();
  c.moveTo(-m.w, 0);
  c.bezierCurveTo(-m.w * 0.6, m.t * 1.33, m.w * 0.6, m.t * 1.33, m.w, 0);
  c.bezierCurveTo(m.w * 0.75, m.b * 1.33, -m.w * 0.75, m.b * 1.33, -m.w, 0);
  c.fill();
  c.stroke();
  c.restore();
  if (mood === 'think' || mood === 'work') {
    for (let i = 0; i < 3; i += 1) {
      c.globalAlpha = 0.25 + 0.75 * Math.max(0, Math.sin(time * 5 - i * 0.9));
      c.beginPath();
      c.arc(-26 + i * 28, 190, 7, 0, 7);
      c.fill();
    }
  } else if (mood === 'sleep') {
    c.font = '700 44px Inter, sans-serif';
    for (let i = 0; i < 2; i += 1) {
      const rise = (time * 0.35 + i * 0.5) % 1;
      c.globalAlpha = Math.sin(rise * Math.PI) * 0.9;
      c.fillText('z', 30 + rise * 40, -60 - rise * 90);
    }
  }
  c.globalAlpha = 1;
};

// --------------------------------------------------------------- the picture
const VERTEX = 'attribute vec2 a; varying vec2 v; void main(){ v = vec2(a.x * .5 + .5, .5 - a.y * .5); gl_Position = vec4(a, 0., 1.); }';
const FRAGMENT = `precision highp float;
varying vec2 v;
uniform sampler2D body, face;
uniform vec2 look;
uniform vec3 tone;
uniform float tilt, arm, hand, breath, pulse, tint;
const vec2 SIZE = vec2(${SIZE[0]}., ${SIZE[1]}.);
vec2 turn(vec2 p, vec2 at, float angle, float part) {
  float s = sin(-angle), c = cos(angle);
  vec2 d = p - at;
  return p + part * (vec2(c * d.x - s * d.y, s * d.x + c * d.y) - d);
}
float spot(vec2 p, vec2 at, vec2 r) { return 1. - smoothstep(.75, 1., length((p - at) / r)); }
void main() {
  vec2 p = v * SIZE;
  // Breathing: the chest rises, the glowing ring on the floor stays.
  p.y += breath * (1. - smoothstep(900., 1500., p.y));
  // Forearm round the elbow, then the hand round the wrist; the shoulder in front of them stays.
  // The ear above it and the ring on the floor below it stay too.
  float top = mix(700., 850., smoothstep(330., 440., p.x));
  float own = smoothstep(top, top + 70., p.y) * (1. - smoothstep(1530., 1600., p.y));
  float clear = smoothstep(165., 290., length(p - vec2(715., 985.))) * own;
  p = turn(p, vec2(720., 1340.), arm, smoothstep(20., 330., dot(p - vec2(720., 1340.), vec2(-.88, -.475))) * clear);
  p = turn(p, vec2(560., 1190.), hand, smoothstep(0., 230., dot(p - vec2(560., 1190.), vec2(-.94, -.34))) * own);
  // The head on its neck, then the turn towards what it looks at: the middle moves further than the rim.
  float head = (1. - smoothstep(815., 925., p.y)) * smoothstep(330., 430., p.x);
  p = turn(p, vec2(1000., 860.), tilt, head);
  p -= look * (6. + 26. * max(0., 1. - dot((p - vec2(900., 440.)) / vec2(490., 400.), (p - vec2(900., 440.)) / vec2(490., 400.)))) * head;
  vec4 color = texture2D(body, p / SIZE);
  // Lamps: ear, chest, side strip and floor take the colour of the state and pulse with it.
  float lamp = max(max(spot(p, vec2(508., 600.), vec2(120., 200.)), spot(p, vec2(1288., 1165.), vec2(110., 130.))), max(spot(p, vec2(1070., 1530.), vec2(110., 230.)), smoothstep(1560., 1640., p.y)));
  lamp *= smoothstep(.12, .45, min(color.g, color.b) - color.r);
  float light = max(color.g, color.b);
  color.rgb = mix(color.rgb, tone * light, lamp * tint);
  color.rgb = min(color.rgb * (1. + lamp * pulse), vec3(1.));
  vec2 f = (p - vec2(${FACE[0]}., ${FACE[1]}.)) / vec2(${FACE[2]}., ${FACE[3]}.);
  if (f.x > 0. && f.x < 1. && f.y > 0. && f.y < 1.) {
    vec4 l = texture2D(face, f);
    color = l + color * (1. - l.a);
  }
  gl_FragColor = color;
}`;

const compile = (gl: WebGLRenderingContext) => {
  const program = gl.createProgram()!;
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'shader');
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.bindAttribLocation(program, 0, 'a');
  gl.linkProgram(program);
  gl.useProgram(program);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  return program;
};

export interface RobotStage {
  setState(state: RobotState): void;
  /** Where the pointer is from the robot's face, each way from -1 to 1. */
  pointer(x: number, y: number): void;
  greet(): void;
  stop(): void;
}

export const startRobot = (canvas: HTMLCanvasElement, picture: HTMLImageElement, calm = false): RobotStage => {
  const gl = canvas.getContext('webgl', { alpha: true, antialias: false, powerPreference: 'low-power' });
  if (!gl) throw new Error('no-webgl');
  const program = compile(gl);
  const at = (name: string) => gl.getUniformLocation(program, name);
  const u = Object.fromEntries(['look', 'tone', 'tilt', 'arm', 'hand', 'breath', 'pulse', 'tint', 'body', 'face'].map((n) => [n, at(n)]));
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const texture = (unit: number, source: TexImageSource) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [k, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, value);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  };
  // Drawn small in steps first: a picture four times too big would flicker while it moves.
  const small = document.createElement('canvas');
  const fit = Math.min(1, Math.max(0.35, (canvas.clientWidth * devicePixelRatio * 1.35) / picture.naturalWidth));
  small.width = Math.round(picture.naturalWidth * fit);
  small.height = Math.round(picture.naturalHeight * fit);
  const s = small.getContext('2d')!;
  s.imageSmoothingQuality = 'high';
  s.drawImage(picture, 0, 0, small.width, small.height);
  texture(0, small);
  const paper = document.createElement('canvas');
  const part = small.width / SIZE[0];
  paper.width = Math.round(FACE[2] * part);
  paper.height = Math.round(FACE[3] * part);
  const c = paper.getContext('2d')!;
  texture(1, paper);
  gl.uniform1i(u.body, 0);
  gl.uniform1i(u.face, 1);

  const now: Look = JSON.parse(JSON.stringify(MOODS.happy));
  const color = [...CYAN];
  const gaze = { x: 0, y: 0, until: 0 };
  let state: RobotState = 'IDLE';
  let since = performance.now();
  let scene: { mood: Mood; until: number } = { mood: 'greet', until: performance.now() + 2600 };
  let nextScene = 0;
  let nextBlink = performance.now() + 3000;
  let lastTouch = performance.now();
  let last = performance.now();
  let talk = 0;
  let frame = 0;
  let tint = 0;
  let drawn = '';

  const tick = (t: number) => {
    frame = requestAnimationFrame(tick);
    if (document.documentElement.classList.contains('unseen')) return;
    // Smooth enough, and easy on a laptop's battery; slower still while the person works in another window.
    if (t - last < 1000 / (document.hasFocus() ? 30 : 15) - 4) return;
    const dt = Math.min(0.1, (t - last) / 1000);
    last = t;
    const width = Math.round(canvas.clientWidth * devicePixelRatio);
    const height = Math.round(canvas.clientHeight * devicePixelRatio);
    if (!width || !height) return;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const time = t / 1000;

    // While nothing happens it plays small scenes of its own, and at last falls asleep.
    let mood = OF_STATE[state];
    if (!mood) {
      if (t < scene.until) mood = scene.mood;
      else if (t - lastTouch > 120000) mood = 'sleep';
      else {
        mood = 'calm';
        if (!nextScene) nextScene = t + 4000 + Math.random() * 5000;
        if (t > nextScene) {
          const scenes: Mood[] = ['happy', 'happy', 'wink', 'curious', 'greet'];
          scene = { mood: scenes[Math.floor(Math.random() * scenes.length)], until: t + 1800 + Math.random() * 1200 };
          nextScene = 0;
        }
      }
    }
    const goal = MOODS[mood];
    const ease = 1 - Math.exp(-dt * 9);
    for (const part of Object.keys(now) as Array<keyof Look>) {
      const from = now[part] as unknown as Record<string, number>;
      const to = goal[part] as unknown as Record<string, number>;
      for (const k of Object.keys(from)) if (k !== 'gx' && k !== 'gy') from[k] += (to[k] - from[k]) * ease;
    }
    // The eyes follow the pointer; without one they wander.
    if (t > gaze.until && (mood === 'calm' || mood === 'curious')) {
      gaze.x = (Math.random() - 0.5) * 1.3;
      gaze.y = (Math.random() - 0.5) * 0.8;
      gaze.until = t + 1500 + Math.random() * 2500;
    }
    const own = mood === 'think' || mood === 'sleep' || mood === 'sorry';
    const gx = mood === 'work' ? Math.sin(time * 3.2) * 0.9 : own ? goal.pose.gx : gaze.x;
    const gy = mood === 'work' ? 0.25 : own ? goal.pose.gy : gaze.y;
    now.pose.gx += (gx - now.pose.gx) * ease * 0.7;
    now.pose.gy += (gy - now.pose.gy) * ease * 0.7;

    let blink = 1;
    if (t > nextBlink) {
      const k = (t - nextBlink) / 190;
      blink = Math.abs(1 - Math.min(2, k * 2));
      if (k >= 1) nextBlink = t + (Math.random() < 0.2 ? 160 : 2200 + Math.random() * 3600);
    }
    const speaking = mood === 'speak';
    if (speaking) talk += (Math.max(0, Math.sin(time * 17) * 0.6 + Math.sin(time * 11.3) * 0.5 + Math.sin(time * 5.1) * 0.35) - talk) * Math.min(1, dt * 26);
    else talk += -talk * ease;
    const shown: Look = { ...now, mouth: { ...now.mouth, b: now.mouth.b + talk * 58, w: now.mouth.w - talk * 8 } };
    const tone = COLOR[state] ?? CYAN;
    for (let i = 0; i < 3; i += 1) color[i] += (tone[i] - color[i]) * ease * 0.6;
    tint += ((COLOR[state] ? 1 : 0) - tint) * ease * 0.6;
    const happyEyes = Math.min(shown.left.b, shown.right.b) < 0;
    const lid = happyEyes || mood === 'sleep' ? 1 : blink;
    // The face is drawn and sent to the graphics card only when it has changed.
    const moving = mood === 'think' || mood === 'work' || mood === 'sleep';
    const face = JSON.stringify([shown, color, lid], (_k, v) => (typeof v === 'number' ? Math.round(v * 50) / 50 : v)) + (moving ? t : '');
    const changed = face !== drawn;
    drawn = face;
    if (changed) drawFace(c, shown, color, lid, time, mood);

    const lively = calm ? 0 : 1;
    const wave = mood === 'greet' || mood === 'joy' ? 1 : speaking ? 0.45 : 0;
    const shake = mood === 'sorry' ? Math.sin(time * 9) * Math.exp(-(t - since) / 450) : 0;
    const nod = mood === 'joy' ? Math.abs(Math.sin(time * 6)) * Math.exp(-(t - since) / 1200) : 0;
    const slow = mood === 'sleep' ? 0.55 : 1;
    gl.viewport(0, 0, width, height);
    if (changed) {
      gl.activeTexture(gl.TEXTURE1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, paper);
    }
    gl.uniform2f(u.look, (now.pose.gx + shake * 1.4) * lively, now.pose.gy * lively);
    gl.uniform3f(u.tone, color[0] / 255, color[1] / 255, color[2] / 255);
    gl.uniform1f(u.tilt, (now.pose.tilt + Math.sin(time * 0.9) * 0.014 + now.pose.gx * 0.018 + (speaking ? Math.sin(time * 2.7) * 0.02 : 0)) * lively);
    gl.uniform1f(u.arm, (now.pose.arm + Math.sin(time * 1.25) * 0.018 + wave * Math.sin(time * 4.6) * 0.035) * lively);
    gl.uniform1f(u.hand, (Math.sin(time * 1.25 - 0.6) * 0.025 + wave * Math.sin(time * 9.2) * 0.11) * lively);
    gl.uniform1f(u.breath, (Math.sin(time * 1.9 * slow) * 7 + nod * 34) * lively);
    gl.uniform1f(u.pulse, 0.12 + 0.16 * Math.sin(time * (state === 'IDLE' ? 2 : 6)) + (speaking ? talk * 0.4 : 0));
    gl.uniform1f(u.tint, tint);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };
  frame = requestAnimationFrame(tick);
  return {
    setState: (next) => {
      if (next === state) return;
      state = next;
      since = lastTouch = performance.now();
      scene = { mood: 'calm', until: 0 };
    },
    pointer: (x, y) => {
      if (performance.now() - lastTouch > 120000) scene = { mood: 'curious', until: performance.now() + 1500 };
      Object.assign(gaze, { x, y, until: performance.now() + 3500 });
      lastTouch = performance.now();
    },
    greet: () => {
      scene = { mood: 'greet', until: performance.now() + 2200 };
      lastTouch = performance.now();
    },
    stop: () => {
      cancelAnimationFrame(frame);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
};
