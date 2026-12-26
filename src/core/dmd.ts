// Read scores off the Cactus Canyon display: sample its dots, then match digit shapes exactly.
import * as glyphs from './glyphs.ts';

/** A picture as a canvas gives it: 4 bytes per pixel, red, green, blue, alpha. */
export interface Frame {
  width: number;
  height: number;
  data: Uint8Array | Uint8ClampedArray;
}
/** Where the dots are, as parts of the picture: left, top, width, height. */
export type Area = [left: number, top: number, width: number, height: number];
export interface Reading {
  screen: 'play' | 'skill' | 'final'; // "skill" comes before a ball, "final" after the game
  scores: Record<number, number>; // player number -> score
  active: number | null;
  ball: number | null;
}
/**
 * Whether the picture comes from the machine. Its display is always at least 59 % black (1110 pictures of all own
 * recordings); without a signal the MS2130 card keeps sending a green still with 15 %, others send one colour. REQ:FR-55
 */
export function isMachine({ width, height, data }: Frame): boolean {
  let all = 0;
  let dark = 0;
  let lit = 0;
  for (let y = 4; y < height; y += 8) {
    for (let x = 4; x < width; x += 8) {
      const i = (y * width + x) * 4;
      const v = Math.max(data[i]!, data[i + 1]!, data[i + 2]!);
      all++;
      dark += +(v < 40);
      lit += +(v > ON);
    }
  }
  return dark > 0.4 * all && lit > 0;
}
interface Grid {
  w: number;
  h: number;
  on: Uint8Array;
}
type Font = { char: string; shape: Grid }[];

export const COLS = 256;
export const ROWS = 64;
const W = COLS / 2; // text is drawn with dots of double size
const H = ROWS / 2;
// The machine has two layouts (both measured): one with a logo below the dots, and one it uses when the screen or
// capture card reports 1280x768.
export const AREAS: Area[] = [
  [0, 30 / 720, 1, 0.4],
  [0, 150 / 768, 1, 320 / 768],
];
// Brightness: score screens, grey digits, white digits of the active player
const ON = 90;
const ON_SKILL = 70;
const ACTIVE_SKILL = 170;
const NUDGES = [-2, -1, 0, 1, 2].map((n) => n * 0.15); // parts of a big dot tried around a hit
const GAP = 5; // widest blank inside a number is 4 dots ("11"); two numbers of one size are further apart
const SCORE = /^([1-9]\d{0,2}(,\d{3})*|00)$/;

function shape(rows: string): Grid {
  const lines = rows.split(' ');
  return { w: lines[0]!.length, h: lines.length, on: Uint8Array.from(lines.join(''), (c) => (c === '#' ? 1 : 0)) };
}

/** Digit shapes as they stand on the line, with the rows below it that the comma reaches into. */
function font(rows: [string, string][], height: number, below = 1): Font {
  return rows.map(([char, text]) => {
    const s = shape(text);
    const h = height + below;
    const on = new Uint8Array(s.w * h);
    on.set(s.on, (char === ',' ? h - s.h : 0) * s.w);
    return { char, shape: { w: s.w, h, on } };
  });
}

const SMALL = font(glyphs.SMALL, 7);
const BIG = font(glyphs.BIG, 13);
const SKILL = font(glyphs.SKILL, 5);
const SINGLE = font(glyphs.SINGLE, 17, 2);
const DIGITS = glyphs.SKILL.filter(([c]) => c !== ',').map(([char, text]) => ({ char, shape: shape(text) }));
const BALL = shape(glyphs.BALL);
const SKILL_TITLE = shape(glyphs.SKILL_TITLE);
const ROPE = glyphs.ROPE.map(shape);

const clip = (v: number, low: number, high: number) => Math.min(Math.max(Math.trunc(v), low), high);

/** Red, green and blue of every dot: 3x3 pixels in its middle, averaged. */
export function sampleColors({ width, height, data }: Frame, [left, top, w, h]: Area = AREAS[0]!): Uint8Array {
  const dots = new Uint8Array(3 * COLS * ROWS);
  const xs = Array.from({ length: COLS }, (_, i) => clip((left + ((i + 0.5) * w) / COLS) * width, 1, width - 2));
  for (let r = 0; r < ROWS; r++) {
    const y = clip((top + ((r + 0.5) * h) / ROWS) * height, 1, height - 2);
    for (let c = 0; c < COLS; c++) {
      let red = 0;
      let green = 0;
      let blue = 0;
      for (let dy = -1; dy <= 1; dy++) {
        let i = ((y + dy) * width + xs[c]! - 1) * 4;
        for (let dx = 0; dx < 3; dx++, i += 4) {
          red += data[i]!;
          green += data[i + 1]!;
          blue += data[i + 2]!;
        }
      }
      dots.set([red / 9, green / 9, blue / 9], 3 * (r * COLS + c));
    }
  }
  return dots;
}

/** Brightness of every dot: its brightest colour counts. */
export const brightness = (colors: Uint8Array) => Uint8Array.from({ length: colors.length / 3 }, (_, i) => Math.max(colors[3 * i]!, colors[3 * i + 1]!, colors[3 * i + 2]!));
export const sample = (frame: Frame, area?: Area) => brightness(sampleColors(frame, area));

/** Brightness of the double-size dots. */
function level(dots: Uint8Array, rows = ROWS): Uint8Array {
  const out = new Uint8Array((rows / 2) * W);
  for (let i = 0; i < out.length; i++) {
    const d = Math.floor(i / W) * 2 * COLS + (i % W) * 2;
    out[i] = Math.max(dots[d]!, dots[d + 1]!, dots[d + COLS]!, dots[d + COLS + 1]!);
  }
  return out;
}

/** Cut out a part and keep which dots are brighter than the limit. */
function cut(lv: Uint8Array, x: number, y: number, w: number, h: number, limit: number): Grid {
  const on = new Uint8Array(w * h);
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) on[r * w + c] = lv[(y + r) * W + x + c]! > limit ? 1 : 0;
  return { w, h, on };
}

const any = (g: Grid) => g.on.includes(1);
/** How much of the shape is found at a place, 0 to 1. */
function likeness(lv: Uint8Array, x: number, y: number, s: Grid, limit: number): number {
  let same = 0;
  for (let i = 0; i < s.on.length; i++) same += +((lv[(y + Math.floor(i / s.w)) * W + x + (i % s.w)]! > limit ? 1 : 0) === s.on[i]);
  return same / s.on.length;
}
const isSkill = (lv: Uint8Array, row = 0, match = 0.97) => likeness(lv, 74, row + 2, SKILL_TITLE, ON_SKILL) > match;

function fits(g: Grid, s: Grid, x: number, top: number): boolean {
  if (x + s.w > g.w || top + s.h > g.h) return false;
  for (let r = 0; r < s.h; r++) for (let c = 0; c < s.w; c++) if (g.on[(top + r) * g.w + x + c] !== s.on[r * s.w + c]) return false;
  return true;
}

/** Find the numbers on one text line and erase them from the grid. A malformed number has the score null. */
function takeNumbers(g: Grid, lines: [Font, number][]): { score: number | null; right: number; line: number }[] {
  const groups: { text: string; right: number; line: number }[] = [];
  for (let x = 0; x < g.w; x++) {
    for (let line = 0; line < lines.length; line++) {
      const [letters, top] = lines[line]!;
      let lit = false;
      for (let r = top; r < top + letters[0]!.shape.h; r++) lit ||= g.on[r * g.w + x] === 1;
      const hit = lit && letters.find((l) => fits(g, l.shape, x, top));
      if (!hit) continue;
      const { w, h } = hit.shape;
      for (let r = 0; r < h; r++) g.on.fill(0, (top + r) * g.w + x, (top + r) * g.w + x + w);
      const last = groups.at(-1);
      // The comma looks the same in both sizes, so it belongs to whatever number it follows.
      if (last && x - last.right <= GAP && (hit.char === ',' || last.line === line)) {
        last.text += hit.char;
        last.right = x + w;
      } else groups.push({ text: hit.char, right: x + w, line });
      x += w - 1;
      break;
    }
  }
  return groups.map(({ text, right, line }) => ({ score: SCORE.test(text) ? Number(text.replaceAll(',', '')) : null, right, line }));
}

function complete(scores: Record<number, number | null>): scores is Record<number, number> {
  const players = Object.keys(scores);
  return players.length > 0 && players.every((p, i) => Number(p) === i + 1 && scores[i + 1] !== null);
}

/** The scores on the display, or null unless every lit dot belongs to a complete, well-formed score screen. REQ:FR-4 */
export const read = (dots: Uint8Array): Reading | null => readLevel(level(dots));

/** With CODE = EXTENDED or ORIGINAL the machine shows the awards of the skill shot until the launch, without any score. REQ:FR-27 */
export function isWaiting(dots: Uint8Array): boolean {
  const lv = level(dots);
  return ROPE.every((s, i) => likeness(lv, W - s.w, i ? ROWS / 2 - s.h : 0, s, ON) > 0.97);
}

function readLevel(lv: Uint8Array): Reading | null {
  if (isSkill(lv)) return readSkill(lv);
  const foot = cut(lv, 0, 27, W, 5, ON);
  const area = cut(lv, 0, 0, W, 27, ON);
  let lit = 0;
  for (const v of lv) lit += +(v > ON);
  if (!any(foot) || lit / lv.length > 0.4) return null;
  const ballLine = fits(foot, BALL, 0, 0);
  const ball = () => readBall(cut(lv, 18, 27, 10, 5, ON));
  if (ballLine) {
    const copy = { ...area, on: area.on.slice() };
    const numbers = takeNumbers(copy, [[SINGLE, 5]]);
    const score = numbers.length === 1 && !any(copy) ? numbers[0]!.score : null;
    if (score !== null) return { screen: 'play', scores: { 1: score }, active: 1, ball: ball() };
  }
  const scores: Record<number, number | null> = {};
  let active: number | null = null;
  for (const [small, big, players] of [[0, 0, [1, 2]], [17, 11, [3, 4]]] as [number, number, number[]][]) {
    for (const { score, right, line } of takeNumbers(area, [[SMALL, small], [BIG, big]])) {
      const player = players[right > 100 ? 1 : 0]!;
      if (player in scores || (line && active)) return null;
      scores[player] = score;
      if (line) active = player;
    }
  }
  if (any(area) || !complete(scores)) return null;
  // Without a big score the active one is blinking: not a complete picture.
  if (ballLine) return active ? { screen: 'play', scores, active, ball: ball() } : null;
  return active || any(cut(lv, 0, 27, 18, 5, ON)) ? null : { screen: 'final', scores, active: null, ball: null };
}

function readBall(g: Grid): number | null {
  const lit = Array.from({ length: g.w }, (_, x) => x).filter((x) => [0, 1, 2, 3, 4].some((r) => g.on[r * g.w + x]));
  const hit = lit.length && DIGITS.find(({ shape: s }) => s.w === lit.at(-1)! - lit[0]! + 1 && fits(g, s, lit[0]!, 0));
  return hit ? Number(hit.char) : null;
}

function readSkill(lv: Uint8Array): Reading | null {
  const scores: Record<number, number | null> = {};
  let active: number | null = null;
  for (let player = 1; player <= 4; player++) {
    const top = 7 * player - 4;
    const g = cut(lv, 0, top, 56, 6, ON_SKILL);
    if (!any(g)) continue;
    const numbers = takeNumbers(g, [[SKILL, 0]]);
    if (numbers.length !== 1 || any(g)) return null;
    scores[player] = numbers[0]!.score;
    if (any(cut(lv, 0, top, 56, 6, ACTIVE_SKILL))) {
      if (active) return null;
      active = player;
    }
  }
  return active && complete(scores) ? { screen: 'skill', scores, active, ball: null } : null;
}

/** The most likely distances between two dots along one axis, in pixels. */
function pitches(profile: Float64Array, longest: number): number[] {
  const n = profile.length;
  const size = 16 * n;
  const mean = profile.reduce((a, b) => a + b, 0) / n;
  const cos = Float64Array.from({ length: size }, (_, i) => Math.cos((2 * Math.PI * i) / size));
  const from = Math.trunc(size / longest);
  const to = Math.trunc((3 * size) / longest);
  const power = new Float64Array(size / 2 + 2);
  for (let k = from; k < Math.min(to, size / 2 + 1); k++) {
    let re = 0;
    let im = 0;
    for (let i = 0, a = 0; i < n; i++, a = (a + k) % size) {
      const v = profile[i]! - mean;
      re += v * cos[a]!;
      im += v * cos[(a + size / 4) % size]!;
    }
    power[k] = Math.hypot(re, im);
  }
  const peaks: number[] = [];
  for (let k = 1; k < size / 2; k++) if (power[k]! >= power[k - 1]! && power[k]! > power[k + 1]!) peaks.push(k);
  return peaks.sort((a, b) => power[b]! - power[a]!).slice(0, 6).map((k) => size / k);
}

/** Find the area of the dots by their raster. Null unless a score can really be read there. REQ:FR-22 */
export function locate(frame: Frame): Area | null {
  const { width: w, height: h, data } = frame;
  for (const area of AREAS) if (read(sample(frame, area))) return area;
  const light = new Uint8Array(w * h);
  const rows = new Float64Array(h);
  const cols = new Float64Array(w);
  let brightest = 0;
  for (let i = 0; i < light.length; i++) {
    const v = Math.max(data[4 * i]!, data[4 * i + 1]!, data[4 * i + 2]!);
    light[i] = v;
    brightest = Math.max(brightest, v);
    rows[Math.floor(i / w)]! += v / w;
    cols[i % w]! += v / h;
  }
  if (brightest < ON) return null;
  const wide = new Set([w / W, ...pitches(cols, (1.01 * w) / W)]);
  for (const pitchY of pitches(rows, h / H)) {
    let re = 0;
    let im = 0;
    rows.forEach((v, i) => {
      const a = (-2 * Math.PI * (i + 0.5)) / pitchY;
      re += v * Math.cos(a);
      im += v * Math.sin(a);
    });
    const turn = -Math.atan2(im, re) / (2 * Math.PI) - 0.15;
    const top = (turn - Math.floor(turn) - 0.35) * pitchY; // may start slightly above the picture
    const count = Math.trunc((h - top) / pitchY + 0.3);
    if (count < H) continue;
    for (const pitchX of wide) {
      const width = (W * pitchX) / w;
      const left = 0.5 - width / 2;
      const xs = Array.from({ length: COLS }, (_, i) => clip((left + ((i + 0.5) * width) / COLS) * w, 0, w - 1));
      const dots = new Uint8Array(2 * count * COLS);
      for (let r = 0; r < 2 * count; r++) {
        const y = clip(top + ((r + 0.5) * pitchY) / 2, 0, h - 1) * w;
        for (let c = 0; c < COLS; c++) dots[r * COLS + c] = light[y + xs[c]!]!;
      }
      const lv = level(dots, 2 * count);
      for (let row = 0; row <= count - H; row++) {
        if (!isSkill(lv, row, 0.9) && likeness(lv, 0, row + 27, BALL, ON) <= 0.9) continue;
        // Several positions fit; the middle of them leaves the most room for noise.
        const height = (H * pitchY) / h;
        const hits = NUDGES.flatMap((nx) => NUDGES.map((ny): Area => [left + (nx * pitchX) / w, (top + (row + ny) * pitchY) / h, width, height])).filter((a) => read(sample(frame, a)));
        if (!hits.length) continue;
        const middle = (i: 0 | 1) => Math.max(0, hits.reduce((sum, a) => sum + a[i], 0) / hits.length);
        return [middle(0), middle(1), width, height];
      }
    }
  }
  return null;
}
