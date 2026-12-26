import { expect, test } from 'vitest';
import { COLS, ROWS } from '../src/core/dmd.ts';
import * as glyphs from '../src/core/glyphs.ts';
import { reached, readMachineList, remember, type MachineChampion } from '../src/core/machineLists.ts';

const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
/** Draws shapes like the machine: bright, with a black edge, on a ground that is bright itself. */
function display(ground = 200) {
  const dots = new Uint8Array(COLS * ROWS).fill(ground);
  const put = (rows: string, left: number, top: number) => {
    const at = (value: number, grow: number) =>
      rows.split(' ').forEach((row, y) =>
        [...row].forEach((c, x) => {
          if (c === '#') for (let dy = -grow; dy < 2 + grow; dy++) for (let dx = -grow; dx < 2 + grow; dx++) if (2 * (left + x) + dx < COLS && 2 * (top + y) + dy < ROWS) dots[(2 * (top + y) + dy) * COLS + 2 * (left + x) + dx] = value;
        }),
      );
    return { edge: () => at(0, 1), ink: () => at(180, 0) };
  };
  const write = (font: glyphs.Rows, text: string, left: number, top: number, blank = 3) => {
    const drawn = [...text].flatMap((c) => {
      const rows = font.find(([char]) => char === c)?.[1];
      const x = left;
      left += (rows ? rows.indexOf(' ') : blank) + 1;
      return rows ? [put(rows, x, top)] : [];
    });
    for (const d of drawn) d.edge();
    for (const d of drawn) d.ink();
  };
  const width = (font: glyphs.Rows, text: string, blank = 3) => [...text].reduce((n, c) => n + (font.find(([char]) => char === c)?.[1].indexOf(' ') ?? blank) + 1, -1);
  return { dots, write, width };
}
const value = (d: ReturnType<typeof display>, text: string, right: number, top: number) => d.write(glyphs.LIST_DIGIT, text, right - d.width(glyphs.LIST_DIGIT, text), top);
function list(title: string, initials: string, number: string, right: number, top: number) {
  const d = display();
  d.write(glyphs.LIST_TITLE, title, Math.ceil((128 - d.width(glyphs.LIST_TITLE, title, 2)) / 2), 5, 2);
  d.write(glyphs.INITIALS, initials, 4, 16);
  value(d, number, right, top);
  return d.dots;
}

// REQ:FR-60
test('reads title, initials and value', () => {
  expect(readMachineList(list('GOLD MINE CHAMPION', 'D O', '5,123,460', 124, 19))).toEqual([{ list: 'mine', initials: 'D O', value: 5123460 }]);
  expect(readMachineList(list('SHOOTOUT 2 FASTEST TIME', 'LTG', '75.08', 124, 15))).toEqual([{ list: 'shootout2', initials: 'LTG', value: 7508 }]);
  expect(readMachineList(list('BEER MUG CHAMPION', 'I', '7', 124, 15))).toEqual([{ list: 'mugs', initials: 'I', value: 7 }]);
});

test('an entry without initials counts, or the champion before it would stay', () => {
  expect(readMachineList(list('SHOWDOWN CHAMPION', '', '5,000,000', 126, 19))).toEqual([{ list: 'showdown', initials: '', value: 5000000 }]);
});

test('reads two ranks at once', () => {
  const d = display(0);
  for (const [rank, initials, number, left, top] of [['1', 'TOY', '1,075,000,000', 5, 14], ['2', 'M C', '951,971,850', 4, 23]] as const) {
    d.write(glyphs.LIST_DIGIT, rank, left, top);
    d.write(glyphs.LIST_LETTER, initials, 18, top, 2);
    value(d, number, 126, top);
  }
  expect(readMachineList(d.dots)).toEqual([{ list: 'high1', initials: 'TOY', value: 1075000000 }, { list: 'high2', initials: 'M C', value: 951971850 }]);
});

test('knows every letter in both sizes and mixes none up', () => {
  for (const font of [glyphs.INITIALS, glyphs.LIST_LETTER]) expect(font.map(([c]) => c)).toEqual(LETTERS);
  for (const c of LETTERS) expect(readMachineList(list('SALOON FIGHT CHAMPION', c + c + c, '2,000,000', 126, 19))).toEqual([{ list: 'saloon', initials: c + c + c, value: 2000000 }]);
});

test('says nothing when a dot is missing or the title is unknown', () => {
  const dots = list('STAMPEDE CHAMPION', 'RNO', '5,000,000', 124, 19);
  dots[(2 * 19 + 1) * COLS + 2 * 121] = 0; // in the last 0
  expect(readMachineList(dots)).toEqual([]);
  expect(readMachineList(list('STAMP CHAMPION', 'RNO', '5,000,000', 124, 19))).toEqual([]);
  expect(readMachineList(new Uint8Array(COLS * ROWS))).toEqual([]);
});

// REQ:FR-62
test('keeps what someone reached after the place is gone', () => {
  const entry = (list: MachineChampion['list'], initials: string, value: number) => ({ list, initials, value });
  let now = [entry('high1', 'MIC', 900), entry('gunfight', 'MIC', 50), entry('noonTime', 'MIC', 7000), entry('mugs', '', 9)];
  let history = remember([], now);
  now = [entry('high1', 'ANN', 950), entry('high2', 'MIC', 900), entry('gunfight', 'MIC', 60), entry('noonTime', 'MIC', 6500)];
  history = remember(history, now);
  expect(reached(history, now, ['MIC']).map((c) => [c.list, c.value, c.now])).toEqual([['high1', 900, false], ['high2', 900, true], ['noonTime', 6500, true], ['gunfight', 60, true]]);
  now = [entry('high1', 'ANN', 950), entry('gunfight', 'MIC', 10), entry('noonTime', 'MIC', 7500)]; // the lists were reset
  history = remember(history, now);
  expect(reached(history, now, ['MIC']).map((c) => [c.list, c.value, c.now])).toEqual([['high1', 900, false], ['noonTime', 6500, false], ['gunfight', 60, false]]);
  expect(reached(history, now, [])).toEqual([]);
});
