// Recognition against pictures of real games.
import { expect, test } from 'vitest';
import { AREAS, COLS, ROWS, isMachine, isWaiting, locate, read, sample, type Area, type Frame } from '../src/core/dmd.ts';
import { ROPE } from '../src/core/glyphs.ts';
import { EXPECTED, SCREENS, SIZE, type Expected } from './screens.ts';

const screen = (name: string) => SCREENS.get(name)!;
const result = (d: Uint8Array): Expected => {
  const r = read(d);
  return r && [r.screen, Object.values(r.scores), r.active, r.ball];
};
/** Noise that is the same in every run. */
function noise(seed = 1): () => number {
  return () => (seed = (seed * 48271) % 2147483647) / 2147483647;
}

/** The dots as round lights on black, the way the display draws them. */
function picture(name: string, width: number, height: number, [left, top, w, h]: Area, spread = 0): Frame {
  const data = new Uint8ClampedArray(width * height * 4);
  const random = noise();
  const d = screen(name);
  for (let y = 0; y < height; y++) {
    const row = (((y + 0.5) / height - top) / h) * ROWS;
    for (let x = 0; x < width; x++) {
      const col = (((x + 0.5) / width - left) / w) * COLS;
      // A big dot spans 2x2 dots; its last tenth is the dark gap to the next one.
      const lit = row >= 0 && row < ROWS && col >= 0 && col < COLS && (row / 2) % 1 < 0.9 && (col / 2) % 1 < 0.9;
      const v = lit ? d[Math.floor(row) * COLS + Math.floor(col)]! : 0;
      for (let c = 0; c < 3; c++) data[(y * width + x) * 4 + c] = v + (spread ? Math.round((random() * 2 - 1) * spread) : 0);
    }
  }
  return { width, height, data };
}

// REQ:FR-4
test.each(Object.entries(EXPECTED))('reads %s', (name, expected) => expect(result(screen(name))).toEqual(expected));

test('a damaged digit is rejected, not guessed', () => {
  const name = '20260518_181152:14100';
  const lit: number[] = [];
  for (let y = 0; y < 50; y += 2) for (let x = 0; x < COLS; x += 2) if (screen(name)[y * COLS + x]! > 90) lit.push(y * COLS + x);
  expect(lit.length).toBeGreaterThan(60);
  for (const at of lit) {
    const d = screen(name).slice();
    for (const i of [at, at + 1, at + COLS, at + COLS + 1]) d[i] = 0;
    const got = result(d);
    if (got) expect(got).toEqual(EXPECTED[name]);
  }
});

test('no picture is no reading', () => {
  for (const value of [0, 255]) expect(read(new Uint8Array(SIZE).fill(value))).toBeNull();
});

test('the awards before a launch, with CODE = EXTENDED', () => {  // REQ:FR-27
  const dots = new Uint8Array(SIZE);
  const draw = (rows: string[], top: number) => rows.forEach((r, y) => [...r].forEach((c, x) => {
    const at = (top + y) * 2 * COLS + 192 + 2 * x;
    if (c === '#') for (const i of [at, at + 1, at + COLS, at + COLS + 1]) dots[i] = 150;
  }));
  draw(ROPE[1].split(' '), 27);
  expect(isWaiting(dots)).toBe(false); // still sliding in
  draw(ROPE[0].split(' '), 0);
  expect(isWaiting(dots)).toBe(true);
  expect(read(dots)).toBeNull();
  for (const name of SCREENS.keys()) expect(isWaiting(screen(name))).toBe(false);
});

test('other resolutions and noise', () => {
  const name = '20260518_181152:21750';
  for (const [w, h] of [[1280, 720], [1920, 1080], [1280, 800]] as const) expect(result(sample(picture(name, w, h, AREAS[0]!, 25))), `${w}x${h}`).toEqual(EXPECTED[name]);
});

// REQ:FR-22
test('finds the dots anywhere, and nothing where there is no score', () => {
  const areas: Area[] = [...AREAS, [0.05, 0.1, 0.9, 0.38], [0, 0.585, 1, 0.42], [0, 0, 1, 0.4]];
  for (const name of ['20260518_181152:21750', '20260503_123920:19122'])
    for (const area of areas) {
      const frame = picture(name, 1280, 720, area);
      const found = locate(frame);
      expect(found, `${name} ${area}`).not.toBeNull();
      expect(result(sample(frame, found!)), `${name} ${area}`).toEqual(EXPECTED[name]);
    }
  const random = noise();
  expect(locate({ width: 1280, height: 720, data: Uint8Array.from({ length: 1280 * 720 * 4 }, () => random() * 256) })).toBeNull();
  expect(locate(picture('20260518_181152:16350', 1280, 720, AREAS[0]!))).toBeNull();
}, 60_000);

test('a picture without the machine is no signal', () => {  // REQ:FR-55
  const picture = (at: (i: number) => number[]): Frame => ({ width: 1280, height: 720, data: Uint8Array.from({ length: 1280 * 720 * 4 }, (_, n) => at(n >> 2)[n % 4]!) });
  const black = [0, 0, 0, 255];
  // lit over the whole width of the dots, black below: brighter than any picture of the machine so far
  expect(isMachine(picture((i) => (i < 1280 * 300 ? [200, 200, 200, 255] : black)))).toBe(true);
  expect(isMachine(picture(() => black))).toBe(false);
  expect(isMachine(picture(() => [0, 0, 255, 255]))).toBe(false);
  expect(isMachine(picture((i) => (i % 7 ? [0, 134, 0, 255] : black)))).toBe(false); // the green still of the MS2130
});
