// The display seen by a phone: real screens drawn at an angle, blurred, over a grey room.
import { expect, test } from 'vitest';
import { brightness, COLS, read, ROWS, type Frame } from '../src/core/dmd.ts';
import { checks, find, light, lookAt, regain, straighten, Tracker, type Raster } from '../src/core/phone.ts';
import { EXPECTED, SCREENS } from './screens.ts';

// big dots -> pixels, like the video of 25.12.2026: nearer at the right, the dots 4 pixels apart
const SEEN: Raster = [3.1, 0.02, 120, -0.42, 3.55, 300, -0.0017, 0.0001, 1];
const LEFT: Raster = [6.2, 0.05, 90, 0.5, 5.6, 260, 0.0016, 0.0002, 1];

function photo(name: string, r: Raster, width = 800, height = 600): Frame {
  const d = SCREENS.get(name)!;
  const v = new Float32Array(width * height).fill(45);
  const [a, b, c, e, f, g, h, i] = r as [number, number, number, number, number, number, number, number];
  // back from pixels to dots
  const m = [f - g * i, c * i - b, b * g - c * f, g * h - e, a - c * h, c * e - a * g, e * i - f * h, b * h - a * i, a * f - b * e];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (const [dx, dy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]] as const) {
        const z = m[6]! * (x + dx) + m[7]! * (y + dy) + m[8]!;
        const col = (2 * (m[0]! * (x + dx) + m[1]! * (y + dy) + m[2]!)) / z;
        const row = (2 * (m[3]! * (x + dx) + m[4]! * (y + dy) + m[5]!)) / z;
        const lit = row >= 0 && row < ROWS && col >= 0 && col < COLS && (row / 2) % 1 < 0.85 && (col / 2) % 1 < 0.85;
        sum += lit ? d[Math.floor(row) * COLS + Math.floor(col)]! : 0;
      }
      v[y * width + x]! += (sum / 4) * 0.8;
    }
  }
  const data = new Uint8ClampedArray(4 * width * height);
  for (let i = width; i < v.length - width; i++) data.fill((4 * v[i]! + v[i - 1]! + v[i + 1]! + v[i - width]! + v[i + width]!) / 8, 4 * i, 4 * i + 3);
  return { width, height, data };
}
/** What the reader of the HDMI picture says to the straightened dots. */
const got = (frame: Frame, r: Raster) => {
  const reading = read(brightness(straighten(frame, r)));
  return reading && [reading.screen, Object.values(reading.scores), reading.active, reading.ball];
};

// REQ:FR-68
const FINE = /skill/; // the small digits before a ball: a dot is thinner than what is left of the light
test.each(Object.entries(EXPECTED))('straightens %s for the reader, or it is not read', (name, expected) => {
  const seen = got(photo(name, SEEN), SEEN);
  if (expected && !FINE.test(expected[0])) expect(seen).toEqual(expected);
  else if (seen) expect(seen).toEqual(expected);
});
test('finds the display alone and holds it when the phone slips', () => {
  for (const [name, r] of [['20260430_210910:1986', SEEN], ['20260518_181152:14100', LEFT]] as const) {
    const frame = photo(name, r);
    const found = find(frame);
    expect(found, name).not.toBeNull();
    expect(got(frame, found!), name).toEqual(EXPECTED[name]);
    for (const jolt of [2, 12]) {
      const slipped = [...found!];
      slipped[2]! += jolt;
      slipped[5]! -= jolt;
      const again = [...regain(light(frame), slipped)].map((n) => got(frame, n.raster)).filter((r) => r);
      expect(again.length, `${name} ${jolt}`).toBeGreaterThan(0);
      for (const r of again) expect(r).toEqual(EXPECTED[name]);
    }
  }
}, 60_000);
test('keeps only a position that reads', () => {
  const [name] = Object.entries(EXPECTED).find(([, e]) => e?.[0] === 'play')!;
  const slipped = SEEN.map((v, i) => v + (i === 2 ? 6 : 0));
  const tracker = new Tracker(slipped);
  expect(tracker.next(photo('20260518_181152:16350', SEEN), true).reads).toBe(false);
  expect(tracker.raster).toBe(slipped);
  expect(tracker.next(photo(name, SEEN), true).reads).toBe(true);
  expect(tracker.raster).not.toBe(slipped);
  expect(lookAt(light(photo(name, SEEN)), tracker.raster).whole).toBe(true);
});
test('finds nothing where no score is', () => {
  expect([...regain(light(photo('20260518_181152:16350', SEEN)), SEEN)]).toEqual([]);
  expect(find(photo('20260518_181152:16350', SEEN))).toBeNull();
}, 60_000);

// REQ:FR-69
test('says what to do better', () => {
  const fine = { contrast: 120, fit: 0.98 };
  const wrong = (r: Raster, look = fine, width = 800) => checks({ width, height: 600 }, r, look).filter((c) => !c.ok).map((c) => c.id);
  expect(wrong(SEEN)).toEqual([]);
  expect(wrong(SEEN, fine, 500)).toEqual(['whole']);
  expect(wrong(SEEN.map((v, i) => (i < 6 ? v / 2 : v)))).toEqual(['size']);
  expect(wrong([3.1, 0.02, 120, -0.42, 3.55, 300, -0.0042, 0.0001, 1], fine, 2000)).toContain('angle');
  expect(wrong(SEEN, { ...fine, contrast: 30 })).toEqual(['light']);
  expect(wrong(SEEN, { ...fine, fit: 0.91 })).toEqual(['sharp']);
});
