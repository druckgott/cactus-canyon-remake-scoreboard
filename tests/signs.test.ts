import { expect, test } from 'vitest';
import { COLS, ROWS } from '../src/core/dmd.ts';
import { findSigns, SHAPES } from '../src/core/signs.ts';

/** The title as the machine draws it, in a colour that stands out from the ground behind it. */
function picture([, look, top, left, text]: (typeof SHAPES)[number]) {
  const [ground, ink] = { light: [[0, 0, 0], [200, 200, 200]], dim: [[0, 0, 0], [80, 0, 0]], white: [[200, 0, 0], [255, 255, 255]], red: [[0, 0, 0], [220, 0, 0]], warm: [[20, 80, 90], [240, 140, 20]], yellow: [[120, 80, 20], [250, 230, 40]], fire: [[255, 190, 130], [255, 140, 0]], green: [[255, 200, 150], [0, 120, 0]], black: [[150, 220, 255], [0, 0, 0]] }[look] as [number[], number[]];
  const dots = Uint8Array.from({ length: 3 * COLS * ROWS }, (_, i) => ground[i % 3]!);
  text.split(' ').forEach((row, y) =>
    [...row].forEach((c, x) => {
      if (c === '#') for (const d of [0, 1, COLS, COLS + 1]) dots.set(ink, 3 * ((top + y) * 2 * COLS + (left + x) * 2 + d));
    }),
  );
  return { dots, ground };
}

// REQ:FR-39,FR-54
test.each(SHAPES.map((shape) => [`${shape[0]} at ${shape[2]}`, shape] as const))('finds %s and never guesses', (_, shape) => {
  const [name, , top, left, text] = shape;
  const rows = text.split(' ');
  expect(new Set(rows.map((r) => r.length)).size).toBe(1);
  const { dots, ground } = picture(shape);
  expect(findSigns(dots)).toContain(name);
  const x = left + rows[0]!.indexOf('#');
  for (const d of [0, 1, COLS, COLS + 1]) dots.set(ground, 3 * (top * 2 * COLS + x * 2 + d));
  expect(findSigns(dots)).not.toContain(name);
});

test('an empty display shows no title', () => expect(findSigns(new Uint8Array(3 * COLS * ROWS))).toEqual([]));
