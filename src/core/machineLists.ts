// Read the champion lists the machine shows between the games. Every letter has a black edge, whatever is behind it. REQ:FR-60
import { COLS, ROWS } from './dmd.ts';
import * as glyphs from './glyphs.ts';

const LIT = 40; // the darkest letters fade to 55, the edge stays below 10
type Kind = 'score' | 'count' | 'time'; // times in hundredths of a second
/** The lists with a title of their own, in the order of the machine. */
const TITLES = {
  badGuys: ['BAD GUY CHAMPION', 'count'],
  mugs: ['BEER MUG CHAMPION', 'count'],
  bionic: ['BIONIC BART CHAMPION', 'score'],
  mine: ['GOLD MINE CHAMPION', 'score'],
  stampede: ['STAMPEDE CHAMPION', 'score'],
  shootout: ['SHOOTOUT FASTEST TIME', 'time'],
  noon: ['HIGH NOON CHAMPION', 'score'],
  noonTime: ['HIGH NOON FASTEST TIME', 'time'],
  showdown: ['SHOWDOWN CHAMPION', 'score'],
  drunken: ['DRUNKEN CHAMPION', 'score'],
  gunfight: ['GUNFIGHT CHAMPION', 'score'],
  marshall: ['MARSHALL CHAMPION', 'score'],
  tumbleweed: ['TUMBLEWEED CHAMPION', 'count'],
  shootout2: ['SHOOTOUT 2 FASTEST TIME', 'time'],
  beans: ["FRANKS 'N' BEANS CHAMPION", 'score'],
  saloon: ['SALOON FIGHT CHAMPION', 'score'],
} as const satisfies Record<string, [title: string, kind: Kind]>;
const RANKS = ['grand', 'high1', 'high2', 'high3', 'high4'] as const;
export type MachineList = (typeof RANKS)[number] | keyof typeof TITLES;
export const MACHINE_LISTS = [...RANKS, ...Object.keys(TITLES)] as MachineList[];
export interface MachineChampion {
  list: MachineList;
  initials: string; // empty if none were entered
  value: number;
}
export const isTime = (list: MachineList) => list in TITLES && TITLES[list as keyof typeof TITLES][1] === 'time';

/** Every entry ever seen, the best per list and initials, also after someone else took the place. REQ:FR-62 */
export function remember(history: MachineChampion[], seen: MachineChampion[]): MachineChampion[] {
  const best = new Map(history.map((c) => [`${c.list} ${c.initials}`, c]));
  for (const { list, initials, value } of seen) {
    const old = best.get(`${list} ${initials}`);
    if (initials && (!old || (isTime(list) ? value < old.value : value > old.value))) best.set(`${list} ${initials}`, { list, initials, value });
  }
  return [...best.values()];
}
/** What the holder of some initials reached, in the order of the machine. A score that only moved down counts once. REQ:FR-62 */
export function reached(history: MachineChampion[], now: MachineChampion[], initials: string[]): (MachineChampion & { now: boolean })[] {
  const rank = (c: MachineChampion) => (RANKS as readonly string[]).indexOf(c.list);
  const own = history
    .filter((c) => initials.includes(c.initials))
    .map((c) => ({ ...c, now: now.some((n) => n.list === c.list && n.initials === c.initials && n.value === c.value) }))
    .sort((a, b) => MACHINE_LISTS.indexOf(a.list) - MACHINE_LISTS.indexOf(b.list));
  return own.filter((c) => c.now || !own.some((o) => o.value === c.value && rank(o) >= 0 && rank(o) < rank(c)));
}

/** A shape on dots of double size (128x32). */
interface Glyph {
  char: string;
  w: number;
  lit: [x: number, y: number][];
  edge: [x: number, y: number][]; // single dots around it
}
function glyph(char: string, rows: string[]): Glyph {
  const on = (x: number, y: number) => rows[y >> 1]?.[x >> 1] === '#';
  const lit: Glyph['lit'] = [];
  const edge: Glyph['edge'] = [];
  for (let y = -1; y <= 2 * rows.length; y++)
    for (let x = -1; x <= 2 * rows[0]!.length; x++) {
      if (on(x, y)) lit.push([x, y]);
      else if (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1)) edge.push([x, y]);
    }
  return { char, w: rows[0]!.length, lit, edge };
}
const font = (rows: glyphs.Rows) => rows.map(([char, text]) => glyph(char, text.split(' ')));
const INITIALS = font(glyphs.INITIALS);
const LETTERS = font(glyphs.LIST_LETTER);
const DIGITS = font(glyphs.LIST_DIGIT);
/** A whole title: letters one dot apart, words four, centred. */
const HEADS = Object.entries(TITLES).map(([list, [text]]) => {
  const letters = new Map(glyphs.LIST_TITLE.map(([c, rows]) => [c, rows.split(' ')]));
  const rows = [0, 1, 2, 3, 4].map((y) => text.split(' ').map((word) => [...word].map((c) => letters.get(c)![y]).join('.')).join('....'));
  return { list: list as keyof typeof TITLES, x: Math.ceil((COLS / 2 - rows[0]!.length) / 2), shape: glyph('', rows) };
});

/** How much of a shape is found at a place, 0 to 1. */
function likeness(dots: Uint8Array, g: Glyph, left: number, top: number): number {
  const bright = ([x, y]: [number, number]) => {
    const c = 2 * left + x;
    const r = 2 * top + y;
    return c >= 0 && c < COLS && r >= 0 && r < ROWS && dots[r * COLS + c]! > LIT;
  };
  let same = 0;
  for (const p of g.lit) same += +bright(p);
  for (const p of g.edge) same += +!bright(p);
  return same / (g.lit.length + g.edge.length);
}
/** What stands at one of the places; undefined if something almost fits: then nothing may be guessed. */
function at(dots: Uint8Array, font: Glyph[], lefts: (g: Glyph) => number[], top: number): { char: string; w: number; x: number } | null | undefined {
  let almost = false;
  for (const g of font)
    for (const x of lefts(g)) {
      const l = likeness(dots, g, x, top);
      if (l === 1) return { char: g.char, w: g.w, x };
      almost ||= l > 0.9;
    }
  return almost ? undefined : null;
}

function readInitials(dots: Uint8Array, font: Glyph[], left: number, top: number, blank = 3): string | null {
  let text = '';
  let x = left;
  while (text.length < 3) {
    const g = at(dots, font, () => [x], top);
    if (g === undefined) return null;
    text += g?.char ?? ' ';
    x += (g?.w ?? blank) + 1;
  }
  return text.trimEnd();
}

const FORM: Record<Kind, RegExp> = { score: /^[1-9]\d{0,2}(,\d{3})*$/, count: /^[1-9]\d{0,2}(,\d{3})*$/, time: /^\d{1,3}\.\d\d$/ };
/** Numbers stand at the right, so they are read from there. */
function readValue(dots: Uint8Array, right: number, top: number, kind: Kind): number | null {
  let text = '';
  let x = right;
  for (;;) {
    const g = at(dots, DIGITS, ({ w }) => (text ? [x - w, x - w - 1, x - w - 2] : [x - w]), top);
    if (g === undefined) return null;
    if (!g) break;
    text = g.char + text;
    x = g.x;
  }
  return FORM[kind].test(text) ? Number(text.replace(/[,.]/g, '')) : null;
}

/** The champions on the display; empty unless initials and value can be read without doubt. */
export function readMachineList(dots: Uint8Array): MachineChampion[] {
  const entry = (list: MachineList, initials: string | null, value: number | null) => (initials !== null && value !== null ? [{ list, initials, value }] : []);
  const head = HEADS.find((h) => likeness(dots, h.shape, h.x, 5) > 0.98);
  if (head) {
    const kind = TITLES[head.list][1];
    const top = kind === 'score' ? 19 : 15;
    const right = [124, 126].find((x) => at(dots, DIGITS, ({ w }) => [x - w], top));
    return right ? entry(head.list, readInitials(dots, INITIALS, 4, 16), readValue(dots, right, top, kind)) : [];
  }
  const ranks = [14, 23].flatMap((top) => {
    const rank = at(dots, DIGITS, () => [4, 5], top)?.char; // the 1 is narrower
    return rank && '1234'.includes(rank) ? entry(`high${rank}` as MachineList, readInitials(dots, LETTERS, 18, top, 2), readValue(dots, 126, top, 'score')) : [];
  });
  if (ranks.length) return ranks;
  // shortcut: this title is not read, so a grand champion without initials is left out; measure its letters if that happens
  return entry('grand', readInitials(dots, INITIALS, 4, 17) || null, readValue(dots, 126, 19, 'score'));
}
