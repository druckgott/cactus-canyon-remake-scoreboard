// Prepares the picture of a phone camera: finds the display at any angle, straightens it and evens out the light, so
// that the dots look like those of the HDMI picture. Reading stays with dmd.ts; what is compared here with drawn
// digits only tells where the raster lies, never a score. REQ:FR-68
import { brightness, COLS, read, ROWS, type Frame } from './dmd.ts';
import * as glyphs from './glyphs.ts';

const W = 128; // big dots
const H = 32;
/** Maps big dots to pixels of the camera picture, row by row; the last number is 1. */
export type Raster = number[];
export type Point = [x: number, y: number];
/** Brightest colour of every pixel. */
export interface Light {
  width: number;
  height: number;
  v: Uint8Array | Float32Array;
}
/** How well a raster lies on the dots. */
export interface Look {
  fit: number; // 0 to 1: how well the scores agree with a clean drawing
  ball: number; // 0 to 1: how well the word BALL is seen
  contrast: number; // lit against dark dots, 0 to 255
  drawn: Float32Array;
  whole: boolean; // every score shows, also the blinking one of whoever plays
}

/** From here on all scores are in the picture; measured: complete ones 0.95 to 0.99, half changed ones up to 0.77. */
export const COMPLETE = 0.92;
const FOUND = 0.95;
const FREE_X = 85;

interface Shape {
  w: number;
  h: number;
  on: Float32Array;
  lit: number;
}
function shape(text: string): Shape {
  const rows = text.split(' ');
  const on = Float32Array.from(rows.join(''), (c) => +(c === '#'));
  return { w: rows[0]!.length, h: rows.length, on, lit: on.reduce((a, b) => a + b, 0) };
}
const BALL = shape(glyphs.BALL);
const FREE = shape(
  '####.###..####.####....###..#....##..#...# #....#..#.#....#.......#..#.#...#..#..#.#. ###..###..###..###.....###..#...####...#.. #....#..#.#....#.......#....#...#..#...#.. #....#..#.####.####....#....###.#..#...#..',
);

interface Font {
  w: number;
  h: number;
  comma: Shape;
  digits: Shape[]; // index = digit, each as wide as its place
}
/** The digits of one width. The 1 is narrower and stands a little right of the middle. */
function font(rows: glyphs.Rows, w: number, one: number): Font {
  const digits = Array.from({ length: 10 }, (_, d) => {
    const s = shape(rows.find(([c, t]) => c === String(d) && t.indexOf(' ') === (d === 1 ? one : w))![1]);
    const left = s.w < w ? (w - s.w + 1) >> 1 : 0;
    const on = new Float32Array(w * s.h);
    for (let i = 0; i < s.on.length; i++) on[Math.floor(i / s.w) * w + left + (i % s.w)] = s.on[i]!;
    return { ...s, w, on };
  });
  return { w, h: digits[0]!.h, digits, comma: shape(w > 9 ? '..## ..## ...# ..#.' : '.# .# #.') };
}
// Narrower digits make room for longer numbers: up to 7, 8 and 9 digits (all measured from tests/screens.npz).
const SMALL = [font(glyphs.SMALL, 6, 3), font(glyphs.SMALL, 5, 3), font(glyphs.SMALL, 4, 3)];
const BIG = [font(glyphs.BIG, 9, 7), font(glyphs.BIG, 8, 7), font(glyphs.BIG, 7, 5)];
const SINGLE = font(glyphs.SINGLE, 11, 9);

// --- the straightened picture ---------------------------------------------------------------------------------------

/** Takes back the light that a blurred lens spreads to the neighbours. */
function sharpen(raw: Float32Array, leak: number): Float32Array {
  let out = raw;
  for (let round = 0; round < 4; round++) {
    const next = new Float32Array(raw.length);
    for (let i = 0; i < raw.length; i++) {
      const x = (i >> 2) % W;
      const y = Math.floor((i >> 2) / W);
      const near = out[x ? i - 4 : i]! + out[x < W - 1 ? i + 4 : i]! + out[y ? i - 4 * W : i]! + out[y < H - 1 ? i + 4 * W : i]!;
      next[i] = Math.max(0, out[i]! + raw[i]! - (1 - 4 * leak) * out[i]! - leak * near);
    }
    out = next;
  }
  return out;
}

export function light({ width, height, data }: Frame): Light {
  const v = new Uint8Array(width * height);
  for (let i = 0, j = 0; i < v.length; i++, j += 4) v[i] = Math.max(data[j]!, data[j + 1]!, data[j + 2]!);
  return { width, height, v };
}
/** A little out of focus: neighbours pull the raster from further away. */
function soft({ width, height, v }: Light): Light {
  const pass = (from: ArrayLike<number>, step: number) => {
    const to = new Float32Array(from.length);
    for (let i = 0; i < to.length; i++) {
      const at = (k: number) => from[Math.min(Math.max(i + k * step, 0), to.length - 1)]!;
      to[i] = 0.32 * at(0) + 0.24 * (at(-1) + at(1)) + 0.1 * (at(-2) + at(2));
    }
    return to;
  };
  return { width, height, v: pass(pass(v, 1), width) };
}
const at = (r: Raster, x: number, y: number): Point => {
  const z = r[6]! * x + r[7]! * y + r[8]!;
  return [(r[0]! * x + r[1]! * y + r[2]!) / z, (r[3]! * x + r[4]! * y + r[5]!) / z];
};
/** Brightness of the big dots of a part of the display, each averaged over k by k points. */
function dots(l: Light, r: Raster, k = 3, x0 = 0, y0 = 0, w = W, h = H): Float32Array {
  const out = new Float32Array(w * h);
  const { width, height, v } = l;
  for (let y = 0; y < h * k; y++) {
    const dy = y0 + (y + 0.5) / k;
    const row = Math.floor(y / k) * w;
    for (let x = 0; x < w * k; x++) {
      const dx = x0 + (x + 0.5) / k;
      const z = r[6]! * dx + r[7]! * dy + r[8]!;
      const px = (r[0]! * dx + r[1]! * dy + r[2]!) / z;
      const py = (r[3]! * dx + r[4]! * dy + r[5]!) / z;
      if (!(px >= 0 && py >= 0 && px < width - 1 && py < height - 1)) continue;
      const ix = px | 0;
      const iy = py | 0;
      const fx = px - ix;
      const i = iy * width + ix;
      const top = v[i]! * (1 - fx) + v[i + 1]! * fx;
      out[row + ((x / k) | 0)]! += top + (v[i + width]! * (1 - fx) + v[i + width + 1]! * fx - top) * (py - iy);
    }
  }
  for (let i = 0; i < out.length; i++) out[i]! /= k * k;
  return out;
}
const CUTS = [0.35, 0.28, 0.42]; // from which part of the full brightness a dot is lit, the best measured first
const LEAKS = [0, 0.05, 0.08]; // how much light of a dot falls on each of its four neighbours; 0 first, a sharp picture needs nothing
const LIT = 90; // the same limit as for the HDMI picture
/** Colours of all 256x64 dots like sampleColors() gives them for HDMI: dark ones black, the others full. */
function level(raw: Float32Array, part: number): Uint8Array {
  const out = new Uint8Array(3 * COLS * ROWS);
  for (const [from, to] of [[0, 27], [27, H]] as const) {
    // the line at the bottom is darker than the scores
    const all = sorted(raw.slice(from * W * 4, to * W * 4).filter((_, i) => i % 4 === 3));
    const dark = all[all.length >> 1]!;
    const full = Math.max(20, all[Math.floor(all.length * 0.97)]! - dark);
    for (let y = 2 * from; y < 2 * to; y++) {
      for (let x = 0; x < COLS; x++) {
        const i = 4 * ((y >> 1) * W + (x >> 1));
        const v = raw[i + 3]!;
        const gain = (Math.max(0, v - dark) * LIT) / (part * full) / Math.max(1, v);
        for (let c = 0; c < 3; c++) out[3 * (y * COLS + x) + c] = Math.min(255, raw[i + c]! * gain);
      }
    }
  }
  return out;
}
/** The dots of a phone picture for the reader of dmd.ts. Of a few limits the first one counts that gives a score. */
export function straighten({ width, height, data }: Frame, r: Raster): Uint8Array {
  const raw = new Float32Array(4 * W * H); // red, green, blue, brightest
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = 4 * (y * W + x);
      // only the middle of a dot, its edge already has light of the next one
      for (const dy of [0.37, 0.5, 0.63]) {
        for (const dx of [0.37, 0.5, 0.63]) {
          const [px, py] = at(r, x + dx, y + dy);
          if (!(px >= 0 && py >= 0 && px < width - 1 && py < height - 1)) continue;
          const i = 4 * (Math.floor(py) * width + Math.floor(px));
          const fx = px % 1;
          const fy = py % 1;
          const mix = (c: number) => (data[i + c]! * (1 - fx) + data[i + c + 4]! * fx) * (1 - fy) + (data[i + c + 4 * width]! * (1 - fx) + data[i + c + 4 * width + 4]! * fx) * fy;
          for (let c = 0; c < 3; c++) raw[o + c]! += mix(c) / 9;
        }
      }
      raw[o + 3] = Math.max(raw[o]!, raw[o + 1]!, raw[o + 2]!);
    }
  }
  const first = level(raw, CUTS[0]!);
  let found: Uint8Array | null = null;
  for (const leak of LEAKS) {
    const clear = leak ? sharpen(raw, leak) : raw;
    for (const part of CUTS) {
      const colors = !leak && part === CUTS[0] ? first : level(clear, part);
      const reading = read(brightness(colors));
      if (reading?.ball) return colors;
      if (reading) found ??= colors;
    }
    if (found) break;
  }
  return found ?? first;
}

const sorted = (a: Float32Array) => a.slice().sort();
const clip = (v: number) => Math.min(Math.max(v, 0), 1);
/** How alike two pictures are, -1 to 1, whatever their brightness. */
function alike(a: ArrayLike<number>, b: ArrayLike<number>, inside: (i: number) => boolean = () => true): number {
  let n = 0;
  let sa = 0;
  let sb = 0;
  let aa = 0;
  let bb = 0;
  let ab = 0;
  for (let i = 0; i < a.length; i++) {
    if (!inside(i)) continue;
    const x = a[i]!;
    const y = b[i]!;
    n++;
    sa += x;
    sb += y;
    aa += x * x;
    bb += y * y;
    ab += x * y;
  }
  const spread = (aa - (sa * sa) / n) * (bb - (sb * sb) / n);
  return spread > 1e-6 ? (ab - (sa * sb) / n) / Math.sqrt(spread) : 0;
}
function draw(to: Float32Array, s: Shape, x: number, y: number) {
  for (let i = 0; i < s.on.length; i++) if (s.on[i]) to[(y + Math.floor(i / s.w)) * W + x + (i % s.w)] = 1;
}

// --- comparing with drawn digits --------------------------------------------------------------------------------------------------------

interface Number_ {
  count: number;
  put: [Shape, number, number][];
  gain: number; // how much of the light it explains
}
/** The digits that fit best, from right to left until a place is empty. */
function number(p: Float32Array, f: Font, places: number[], top: number): Number_ {
  const n: Number_ = { count: 0, put: [], gain: 0 };
  for (const x of places) {
    let empty = 0;
    const off = f.digits.map(() => 0);
    for (let r = 0; r < f.h; r++) {
      for (let c = 0; c < f.w; c++) {
        const v = p[(top + r) * W + x + c]!;
        empty += v;
        for (let d = 0; d < 10; d++) off[d]! += Math.abs(v - f.digits[d]!.on[r * f.w + c]!);
      }
    }
    let best = 0;
    for (let d = 1; d < 10; d++) if (off[d]! < off[best]!) best = d;
    const s = f.digits[best]!;
    if (empty <= off[best]!) break;
    n.count++;
    n.put.push([s, x, top]);
    if (n.count % 3 === 1 && n.count > 1) n.put.push([f.comma, x + f.w, top + f.h - 2]);
    n.gain += empty - off[best]!;
  }
  return n;
}
/** Places of a right-aligned number, from the right, with room for the commas. */
function places(end: number, w: number, count: number, comma = 2): number[] {
  return Array.from({ length: count }, (_, i) => end - w - i * (w + 1) - Math.floor(i / 3) * comma);
}
const ENDS = { small: [52, 128], big: [75, 128] };
const COUNT = [7, 8, 9]; // digits that fit in each width
const SMALL_AT = ENDS.small.map((end) => SMALL.map((f, i) => places(end, f.w, COUNT[i]!).filter((x) => x >= (end > 100 ? 76 : 0))));
const BIG_AT = ENDS.big.map((end, s) => BIG.map((f, i) => places(end, f.w, COUNT[i]!).filter((x) => x >= (s ? 53 : 0))));
const SINGLE_AT = Array.from({ length: 8 }, (_, i) => {
  const n = i + 2;
  const width = 12 * n - 1 + 4 * Math.floor((n - 1) / 3);
  return places(Math.floor(66.5 - width / 2) + width, 11, n, 4);
});
const best = (all: Number_[]) => all.reduce((a, b) => (b.gain > a.gain ? b : a));
const WORD = (x0: number, x1: number) => (i: number) => i % W >= x0 && i % W < x1;

/** The scores from 0 (dark) to 1 (lit). */
function head(a: Float32Array): { p: Float32Array; dark: number; contrast: number } {
  const all = sorted(a);
  const dark = all[all.length >> 1]!;
  const contrast = all[Math.floor(all.length * 0.98)]! - dark;
  return { p: a.map((v) => clip((v - dark - 0.15 * contrast) / (0.6 * contrast + 1e-6))), dark, contrast };
}
const smallOf = (p: Float32Array, q: number) => best(SMALL.map((f, i) => number(p, f, SMALL_AT[q % 2]![i]!, q > 1 ? 17 : 0)));
const bigOf = (p: Float32Array, q: number) => best(BIG.map((f, i) => number(p, f, BIG_AT[q % 2]![i]!, q > 1 ? 11 : 0)));
const singleOf = (p: Float32Array) => best(SINGLE_AT.map((x) => number(p, SINGLE, x, 5)));

/** How well the score at the left (0) or right (1) end fits, whatever the other one does. */
function halfFit(l: Light, r: Raster, s: 0 | 1): number {
  const x0 = s ? 76 : 0; // a big score at the left reaches up to here, a small one leaves room for a long one beside it
  const w = s ? 52 : 76;
  const { p: q } = head(dots(l, r, 2, x0, 0, w, 26));
  const p = new Float32Array(26 * W);
  for (let i = 0; i < q.length; i++) p[Math.floor(i / w) * W + x0 + (i % w)] = q[i]!;
  const [small, big, small3, big3] = [smallOf(p, s), bigOf(p, s), smallOf(p, s + 2), bigOf(p, s + 2)];
  return Math.max(
    ...[[small], [big], [small, small3], [small, big3], [big, small3], [singleOf(p)]].map((numbers, i) => {
      const drawn = new Float32Array(26 * W);
      for (const n of numbers) for (const [g, x, y] of n.put) draw(drawn, g, x, y);
      return alike(p, drawn, WORD(x0, !s && (i === 0 || i === 2) ? 53 : x0 + w));
    }),
  );
}

/** Compares the straightened picture with every kind of score screen. */
export function look(a: Float32Array): Look {
  const { p, dark, contrast } = head(a.slice(0, 26 * W));
  const lower = a.slice(27 * W);
  const words = Math.max(20, sorted(lower)[Math.floor(lower.length * 0.93)]! - dark);
  const foot = lower.map((v) => clip((v - dark) / words));

  // two scores per row; the big one is the active player's
  const small = [0, 1, 2, 3].map((q) => smallOf(p, q));
  const big = [0, 1, 2, 3].map((q) => bigOf(p, q));
  let fit = -1;
  let drawn = new Float32Array(W * H);
  let whole = false;
  const consider = (numbers: Number_[], active: number) => {
    const next = new Float32Array(W * H);
    for (const n of numbers) for (const [s, x, y] of n.put) draw(next, s, x, y);
    const value = alike(p, next);
    if (value > fit) [fit, drawn, whole] = [value, next, active > 0 && numbers.every((n) => n.put.length)];
  };
  for (const players of [2, 3, 4]) {
    for (let active = 0; active <= players; active++) consider(small.slice(0, players).map((n, i) => (i + 1 === active ? big[i]! : n)), active);
  }
  consider([singleOf(p)], 1);

  const word = new Float32Array(foot.length);
  draw(word, BALL, 0, 0);
  const ball = alike(foot, word, WORD(0, BALL.w + 1));
  draw(word, FREE, FREE_X, 0);
  drawn.set(word, 27 * W);
  return { fit, ball, contrast, drawn, whole };
}
export const lookAt = (l: Light, r: Raster) => look(dots(l, r));

// --- quality --------------------------------------------------------------------------------------------------------

export interface Check {
  id: 'whole' | 'size' | 'angle' | 'light' | 'sharp'; // the most important first
  ok: boolean;
  value: number;
}
/** What decides whether the dots can be read, each measured. REQ:FR-69 */
export function checks({ width, height }: { width: number; height: number }, r: Raster, { contrast, fit }: Pick<Look, 'contrast' | 'fit'>): Check[] {
  const c = corners(r);
  const side = (i: number) => Math.hypot(c[i]![0] - c[(i + 1) % 4]![0], c[i]![1] - c[(i + 1) % 4]![1]);
  const inside = c.filter(([x, y]) => x >= 0 && y >= 0 && x < width && y < height).length;
  const size = Math.round(Math.min(side(0), side(2)));
  const slant = Math.max(side(1) / side(3), side(3) / side(1));
  return [
    { id: 'whole', ok: inside === 4, value: inside },
    { id: 'size', ok: size >= 330, value: size }, // measured: 331 reads 88 %, 255 is not found
    { id: 'angle', ok: slant <= 1.8, value: Math.round((slant - 1) * 100) }, // measured: 77 % reads as well as 27 %, 91 % is not found
    { id: 'light', ok: contrast >= 50, value: Math.round(contrast) },
    { id: 'sharp', ok: fit >= 0.95, value: Math.round(fit * 100) },
  ];
}

// --- finding --------------------------------------------------------------------------------------------------------

/** Solves a linear system; null if it has no single answer. */
function solve(m: number[][], b: number[]): number[] | null {
  const n = b.length;
  const a = m.map((row, i) => [...row, b[i]!]);
  for (let c = 0; c < n; c++) {
    let top = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r]![c]!) > Math.abs(a[top]![c]!)) top = r;
    if (Math.abs(a[top]![c]!) < 1e-12) return null;
    [a[c], a[top]] = [a[top]!, a[c]!];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = a[r]![c]! / a[c]![c]!;
      for (let k = c; k <= n; k++) a[r]![k]! -= f * a[c]![k]!;
    }
  }
  return a.map((row, i) => row[n]! / row[i]!);
}
/** The raster that brings the dots onto the pixels, as well as eight numbers can. */
function through(pairs: [from: Point, to: Point][]): Raster | null {
  const rows = pairs.flatMap(([[x, y], [u, v]]) => [
    [x / W, y / W, 1, 0, 0, 0, (-x / W) * u, (-y / W) * u, u],
    [0, 0, 0, x / W, y / W, 1, (-x / W) * v, (-y / W) * v, v],
  ]);
  const m = Array.from({ length: 8 }, (_, i) => Array.from({ length: 8 }, (_, j) => rows.reduce((s, r) => s + r[i]! * r[j]!, 0)));
  const s = solve(m, Array.from({ length: 8 }, (_, i) => rows.reduce((t, r) => t + r[i]! * r[8]!, 0)));
  return s && [s[0]! / W, s[1]! / W, s[2]!, s[3]! / W, s[4]! / W, s[5]!, s[6]! / W, s[7]! / W, 1];
}
const EDGE: Point[] = [[0, 0], [W, 0], [W, H], [0, H]];
/** Corners of the display in the picture: top left, top right, bottom right, bottom left. */
export const corners = (r: Raster): Point[] => EDGE.map(([x, y]) => at(r, x, y));
const fromCorners = (c: Point[]) => through(EDGE.map((e, i) => [e, c[i]!]));

/** Halves the picture until a dot is about `size` pixels, so one search step is worth the same everywhere. */
function shrink(l: Light, f: number): Light {
  if (f >= 1) return l;
  const width = Math.floor(l.width * f);
  const height = Math.floor(l.height * f);
  const v = new Uint8Array(width * height);
  const n = Math.max(1, Math.round(1 / f));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      const x0 = Math.min(Math.floor(x / f), l.width - n);
      const y0 = Math.min(Math.floor(y / f), l.height - n);
      for (let dy = 0; dy < n; dy++) for (let dx = 0; dx < n; dx++) sum += l.v[(y0 + dy) * l.width + x0 + dx]!;
      v[y * width + x] = sum / (n * n);
    }
  }
  return { width, height, v };
}
/** The best places of a word drawn with the steps u (one dot right) and d (one dot down). */
function match(l: Light, s: Shape, u: Point, d: Point, box: [number, number, number, number], stride: number, keep: (value: number, x: number, y: number) => void) {
  const { width, v } = l;
  const lit: number[] = [];
  const off: number[] = [];
  const xs: number[] = [];
  const ys: number[] = [];
  for (let r = -1; r <= s.h; r++) {
    for (let c = -1; c <= s.w; c++) {
      const x = Math.round((c + 0.5) * u[0] + (r + 0.5) * d[0]);
      const y = Math.round((c + 0.5) * u[1] + (r + 0.5) * d[1]);
      xs.push(x);
      ys.push(y);
      (r >= 0 && c >= 0 && r < s.h && c < s.w && s.on[r * s.w + c] ? lit : off).push(y * width + x);
    }
  }
  const n = lit.length + off.length;
  // a few points first: most places are neither bright on the word nor dark beside it
  const some = (a: number[]) => Array.from({ length: 10 }, (_, i) => a[Math.floor(((i + 0.5) * a.length) / 10)]!);
  const few = some(lit);
  const none = some(off);
  const x0 = Math.max(box[0], -Math.min(...xs));
  const y0 = Math.max(box[1], -Math.min(...ys));
  const x1 = Math.min(box[2], width - 1 - Math.max(...xs));
  const y1 = Math.min(box[3], l.height - 1 - Math.max(...ys));
  for (let y = Math.ceil(y0); y <= y1; y += stride) {
    for (let x = Math.ceil(x0); x <= x1; x += stride) {
      const o = y * width + x;
      let quick = 0;
      for (let i = 0; i < 10; i++) quick += v[o + few[i]!]! - v[o + none[i]!]!;
      if (quick < 250) continue;
      let a = 0;
      let b = 0;
      let q = 0;
      for (const i of lit) {
        const p = v[o + i]!;
        a += p;
        q += p * p;
      }
      for (const i of off) {
        const p = v[o + i]!;
        b += p;
        q += p * p;
      }
      const mean = (a + b) / n;
      const spread = q - n * mean * mean;
      if (spread < 1) continue;
      keep((a - lit.length * mean) / Math.sqrt(spread * (lit.length - (lit.length * lit.length) / n)), x, y);
    }
  }
}
interface Spot {
  value: number;
  raster: Raster;
}
interface Try {
  s: Shape;
  l: Light;
  f: number; // size of l against the picture
  u: Point;
  d: Point;
  from: Point; // first dot of the word on the display
}
/** Every second pixel first, then the ones around the best places. */
function search(tries: Try[], box: (t: Try) => [number, number, number, number], least: number, apart: number, most: number): Spot[] {
  const rough: { value: number; x: number; y: number; t: Try }[] = [];
  for (const t of tries) {
    match(t.l, t.s, t.u, t.d, box(t), 2, (value, x, y) => {
      if (value < least) return;
      const near = rough.findIndex((o) => Math.hypot(o.x / o.t.f - x / t.f, o.y / o.t.f - y / t.f) < apart);
      if (near >= 0 && rough[near]!.value >= value) return;
      if (near >= 0) rough[near] = { value, x, y, t };
      else rough.push({ value, x, y, t });
    });
  }
  const spots = rough.sort((a, b) => b.value - a.value).slice(0, most).map((o): Spot => {
    let top = o;
    for (const t of tries) {
      if (Math.abs(Math.log(t.u[0] / t.f / (o.t.u[0] / o.t.f))) > 0.2) continue;
      const x = (o.x * t.f) / o.t.f;
      const y = (o.y * t.f) / o.t.f;
      match(t.l, t.s, t.u, t.d, [x - 3, y - 3, x + 3, y + 3], 1, (value, px, py) => {
        if (value > top.value) top = { value, x: px, y: py, t };
      });
    }
    const { u, d, f, from } = top.t;
    return { value: top.value, raster: [u[0] / f, d[0] / f, (top.x - from[0] * u[0] - from[1] * d[0]) / f, u[1] / f, d[1] / f, (top.y - from[0] * u[1] - from[1] * d[1]) / f, 0, 0, 1] };
  });
  return spots.sort((a, b) => b.value - a.value);
}

/** Places that look like the word BALL, best first. */
function balls(l: Light): Spot[] {
  const tries: Try[] = [];
  for (let size = 1.9; size < 9; size *= 1.1) {
    const f = Math.min(1, 2.4 / size);
    const small = shrink(l, f);
    for (const tall of [0.85, 1, 1.15, 1.32, 1.52]) {
      for (const angle of [-12, -8, -4, 0, 4, 8, 12]) {
        const turn = (angle * Math.PI) / 180;
        tries.push({ s: BALL, l: small, f, u: [size * f * Math.cos(turn), size * f * Math.sin(turn)], d: [0, size * f * tall], from: [0, 27] });
      }
    }
  }
  return search(tries, () => [0, 0, 1e9, 1e9], 0.4, 25, 3).filter((s) => s.value > 0.7); // measured: the word from 0.87, others up to 0.73. Without it no search for the rest, that takes seconds
}
/** The words at the right end of the same line; their size and slope give the perspective. */
function free(l: Light, r: Raster): Spot | null {
  const f = Math.min(1, 3.2 / Math.hypot(r[0]!, r[3]!));
  const small = shrink(l, f);
  const u: Point = [r[0]! * f, r[3]! * f];
  const d: Point = [r[1]! * f, r[4]! * f];
  const o = at(r, 0, 27);
  const high = 24 * Math.hypot(...d);
  const tries: Try[] = [];
  for (const kx of [0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.12, 1.25, 1.4, 1.6, 1.8, 2.05, 2.3, 2.6]) {
    for (const ky of [0.85, 1, 1.15, 1.35]) {
      for (const slope of [-0.24, -0.16, -0.08, 0, 0.08, 0.16, 0.24]) {
        tries.push({ s: FREE, l: small, f, u: [u[0] * kx + d[0] * slope, u[1] * kx + d[1] * slope], d: [d[0] * kx * ky, d[1] * kx * ky], from: [FREE_X, 27] });
      }
    }
  }
  const y = o[1] * f + u[1] * 86;
  return search(tries, () => [o[0] * f + u[0] * 55, y - high, o[0] * f + u[0] * 150, y + high], 0.25, 1e9, 1)[0] ?? null;
}

const FOOT = (() => {
  const f = new Float32Array(9 * W);
  draw(f, BALL, 0, 2);
  draw(f, FREE, FREE_X, 2);
  return f;
})();
/** Moves corners in ever smaller steps while the value rises. */
function climb(c: Point[], value: (c: Point[]) => number, moves: [corner: number[], factor: number][], unit: number): Point[] {
  let now = value(c);
  for (const step of [1, 0.5, 0.25, 0.12]) {
    for (let round = 0; round < 12; round++) {
      const before = now;
      for (const [which, factor] of moves) {
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as Point[]) {
          const next = c.map((p, i): Point => (which.includes(i) ? [p[0] + dx * step * unit * factor, p[1] + dy * step * unit * factor] : p));
          const v = value(next);
          if (v > now) [c, now] = [next, v];
        }
      }
      if (now - before < 1e-4) break;
    }
  }
  return c;
}
function settleFoot(l: Light, c: Point[]): Point[] {
  const value = (q: Point[]) => {
    const r = fromCorners(q);
    if (!r) return -2;
    const a = dots(l, r, 2, 0, 25, W, 9);
    return alike(a, FOOT, WORD(0, BALL.w + 1)) + alike(a, FOOT, WORD(FREE_X - 1, W));
  };
  return climb(c, value, [[[2], 1], [[3], 1], [[0], 3], [[1], 3], [[1, 2], 1], [[0, 3], 1]], Math.hypot(c[1]![0] - c[0]![0], c[1]![1] - c[0]![1]) / W);
}
/** Moves one upper corner over a net of places until the scores fit. */
function settleTop(l: Light, c: Point[], i: 0 | 1, step: number, wide: number): Point[] {
  const down: Point = [(c[3 - i]![0] - c[i]![0]) / H, (c[3 - i]![1] - c[i]![1]) / H];
  const along: Point = [(c[1]![0] - c[0]![0]) / W, (c[1]![1] - c[0]![1]) / W];
  let found = c;
  let top = -1;
  for (let y = -9; y <= 9; y++) {
    for (let x = -wide; x <= wide; x++) {
      const q = c.map((p, k): Point => (k === i ? [p[0] + (down[0] * y + along[0] * x) * step, p[1] + (down[1] * y + along[1] * x) * step] : p));
      const r = fromCorners(q);
      const fit = r ? halfFit(l, r, i) : -1;
      if (fit > top) [found, top] = [q, fit];
    }
  }
  return found;
}
const worth = (k: Look) => 0.7 * k.fit + 0.3 * k.ball;
const COUNTS = Array.from({ length: W * H }, (_, i) => {
  const y = Math.floor(i / W);
  return y < 26 || (y > 26 && (i % W <= BALL.w || i % W >= FREE_X - 1));
});
const NUDGE = [0.002, 0.008, 0.25, 0.002, 0.008, 0.25, 1.5e-5, 6e-5]; // each moves the far edge by a quarter of a dot
function times(a: Raster, b: Raster): Raster {
  const m = Array.from({ length: 9 }, (_, i) => a[i - (i % 3)]! * b[i % 3]! + a[i - (i % 3) + 1]! * b[(i % 3) + 3]! + a[i - (i % 3) + 2]! * b[(i % 3) + 6]!);
  return m.map((v) => v / m[8]!);
}
const ALL = NUDGE.map((_, i) => i);
const SHIFT = [2, 5]; // only left, right, up and down
/** Pulls the raster onto the dots: compares with the clean drawing of what fits and moves until both agree. */
function pull(l: Light, r: Raster, rounds = 14, free = ALL): { raster: Raster; look: Look } {
  const count = free.length;
  let now = lookAt(l, r);
  for (let round = 0; round < rounds; round++) {
    const a = dots(l, r);
    const moved = free.map((i) => dots(l, times(r, [1, 0, 0, 0, 1, 0, 0, 0, 1].map((v, k) => v + (k === i ? NUDGE[i]! : 0)))));
    const m = Array.from({ length: count }, () => new Array<number>(count).fill(0));
    const b = new Array<number>(count).fill(0);
    for (const [from, to] of [[0, 26 * W], [27 * W, H * W]] as const) {
      // head and foot are lit differently: brightness = dark + strength * drawing
      let n = 0;
      let sa = 0;
      let sd = 0;
      let dd = 0;
      let ad = 0;
      for (let i = from; i < to; i++) {
        if (!COUNTS[i]) continue;
        const d = now.drawn[i]!;
        n++;
        sa += a[i]!;
        sd += d;
        dd += d * d;
        ad += a[i]! * d;
      }
      const strength = (ad - (sa * sd) / n) / (dd - (sd * sd) / n || 1);
      const dark = (sa - strength * sd) / n;
      const scale = Math.max(15, Math.abs(strength));
      for (let i = from; i < to; i++) {
        if (!COUNTS[i]) continue;
        const rest = (a[i]! - dark - strength * now.drawn[i]!) / scale;
        const slope = moved.map((g, k) => (g[i]! - a[i]!) / NUDGE[free[k]!]! / scale);
        for (let j = 0; j < count; j++) {
          b[j]! -= slope[j]! * rest;
          for (let k = 0; k < count; k++) m[j]![k]! += slope[j]! * slope[k]!;
        }
      }
    }
    const size = m.map((row, i) => Math.sqrt(row[i]!) || 1);
    const step = solve(m.map((row, i) => row.map((v, j) => v / (size[i]! * size[j]!) + (i === j ? 1e-3 : 0))), b.map((v, i) => v / size[i]!));
    if (!step) break;
    let better = false;
    for (const f of [1.5, 1, 0.5, 0.25]) {
      const next = times(r, [1, 0, 0, 0, 1, 0, 0, 0, 1].map((v, k) => v + (free.includes(k) ? (step[free.indexOf(k)]! / size[free.indexOf(k)]!) * f : 0)));
      const seen = lookAt(l, next);
      if (worth(seen) <= worth(now) + 1e-4) continue;
      [r, now, better] = [next, seen, true];
      break;
    }
    if (!better) break;
  }
  return { raster: r, look: now };
}

/** Follows a display that has slipped by up to about one dot. */
export function follow(l: Light, r: Raster): { raster: Raster; look: Look } {
  const near = pull(l, r);
  return near.look.fit > 0.97 ? near : pull(l, pull(soft(l), r, 8).raster);
}

const JOLT = 5; // dots in every direction
const FEET = (() => {
  const all = new Float32Array(W * H);
  draw(all, BALL, 0, 27);
  draw(all, FREE, FREE_X, 27);
  const cells = Array.from({ length: 5 * W }, (_, i) => i).filter((i) => i % W <= BALL.w || (i % W >= FREE_X - 1 && i % W <= FREE_X + FREE.w));
  return { cells, on: cells.map((i) => all[27 * W + i]!) };
})();
/** After a jolt: looks for BALL and FREE PLAY next to their old place, then offers the moved raster and the one pulled into shape. Nothing while they do not show. */
export function* regain(l: Light, r: Raster): Generator<{ raster: Raster; look: Look }> {
  const places = FEET.cells.map((i) => at(r, (i % W) + 0.5, 27.5 + Math.floor(i / W)));
  const c = corners(r);
  const far = (JOLT * Math.hypot(c[2]![0] - c[3]![0], c[2]![1] - c[3]![1])) / W;
  const step = Math.max(1, Math.hypot(r[0]!, r[3]!) / 2); // half a dot at the left end
  let top = 0.4;
  let move: Point | null = null;
  // a jolt moves the picture, not the display: in a slanted view that is not the same number of dots everywhere
  for (let y = -far; y <= far; y += step) {
    for (let x = -far; x <= far; x += step) {
      const value = alike(places.map(([px, py]) => l.v[Math.floor(py + y) * l.width + Math.floor(px + x)] ?? 0), FEET.on);
      if (value > top) [top, move] = [value, [x, y]];
    }
  }
  if (!move) return;
  const next = pull(l, times([1, 0, move[0], 0, 1, move[1], 0, 0, 1], r), 6, SHIFT);
  yield next;
  yield follow(l, next.raster);
}

/** Finds the display while it shows scores; takes seconds. Null unless a whole score screen fits there. */
export function find(frame: Frame): Raster | null {
  const l = light(frame);
  const blurred = soft(l);
  for (const spot of balls(l)) {
    const end = free(l, spot.raster);
    if (!end) continue;
    const ends: [Raster, number, number][] = [[spot.raster, 0, 18], [end.raster, FREE_X, W]];
    const start = through(ends.flatMap(([r, a, b]) => [a, b].flatMap((x) => [27, 32].map((y): [Point, Point] => [[x, y], at(r, x, y)]))));
    if (!start) continue;
    let c = settleFoot(blurred, corners(start));
    for (const [step, wide] of [[0.8, 12], [0.8, 7], [0.28, 7]] as const) for (const i of [0, 1] as const) c = settleTop(blurred, c, i, step, wide);
    const rough = fromCorners(c);
    if (!rough) continue;
    const { raster, look: seen } = follow(l, rough);
    if (seen.fit > FOUND) return raster;
  }
  return null;
}

const ASIDE = [[-0.15, 0], [0.15, 0], [0, -0.15], [0, 0.15]] as const; // dots

/** Holds the display from picture to picture. REQ:FR-68 */
export class Tracker {
  raster: Raster;
  constructor(raster: Raster) {
    this.raster = raster;
  }
  /** The dots for the reader. mayPull: also correct the position, takes about 100 ms. */
  next(frame: Frame, mayPull: boolean): { colors: Uint8Array; reads: boolean; look: Look } {
    const l = light(frame);
    const colors = straighten(frame, this.raster);
    const reads = !!read(brightness(colors));
    let look = lookAt(l, this.raster);
    const blinks = look.fit > COMPLETE && !look.whole; // nothing to read, wherever the display is
    if (!reads && mayPull && !blinks) {
      let best = look.fit > COMPLETE ? this.raster : null;
      const tries = function* (l: Light, r: Raster) {
        for (const next of regain(l, r)) {
          if (next.look.fit <= COMPLETE) continue;
          [best, look] = [next.raster, next.look];
          yield best;
        }
        // the best fit of the whole display can still be a fraction of a dot off at one small digit
        if (best && look.whole) for (const [x, y] of ASIDE) yield times(best, [1, 0, x, 0, 1, y, 0, 0, 1]);
      };
      for (const raster of tries(l, this.raster)) {
        const better = straighten(frame, raster);
        if (!read(brightness(better))) continue;
        // only a position that reads is kept: from any other one the raster could drift away for good
        this.raster = raster;
        return { colors: better, reads: true, look };
      }
    }
    return { colors, reads, look };
  }
}
