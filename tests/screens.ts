// Pictures of real games and what they show.
import { readFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { COLS, ROWS } from '../src/core/dmd.ts';

export type Expected = [screen: string, scores: number[], active: number | null, ball: number | null] | null;
export const EXPECTED: Record<string, Expected> = {
  '20260518_181152:708': null,  // active score blinks
  '20260518_181152:4092': null,  // "Player 3" covers the scores
  '20260518_181152:10704': null,  // active score is being wiped in
  '20260518_181152:16350': null,  // "Good Shot 125,000"
  '20260518_181152:24900': null,  // "Gold Mine Multiball"
  '20260518_181152:4200': ['skill', [980700, 546380, 29000, 0], 3, null],
  '20260518_181152:5016': ['play', [980700, 546380, 225520, 254960], 4, 1],
  '20260518_181152:14100': ['play', [4282890, 5318150, 225520, 776050], 2, 2],
  '20260518_181152:18150': ['skill', [11134540, 5527500, 765530, 1333160], 2, null],
  '20260518_181152:21750': ['play', [11134540, 16365260, 765530, 1333160], 2, 3],
  '20260518_181152:23274': ['play', [11134540, 17138440, 1422760, 1333160], 3, 3],
  '20260518_181152:26700': ['play', [11134540, 17138440, 5762230, 1604390], 4, 3],
  '20260518_181152:28080': ['final', [11134540, 17138440, 5762230, 2536880], null, null],
  '20260503_125236:8304': ['final', [23853210, 6705740, 4109740, 29489140], null, null],
  '20260603_211528:1314': ['play', [18981330, 1450110, 1184450, 0], 4, 1],
  '20260603_211528:33204': ['final', [31189990, 28729740, 16090940, 27843950], null, null],
  '20260430_210910:1986': ['play', [103620, 0], 1, 1],
  '20260430_210910:4260': ['skill', [297860, 5150890], 1, null],
  '20260503_123920:20922': ['play', [7253350, 1508940, 1309790, 29019810], 1, 3],
  '20260503_123920:19122': ['skill', [6942950, 1508940, 1309790, 28255310], 4, null],
};

/** The arrays of a NumPy .npz file (a zip of .npy files) without their headers. */
function npz(file: Buffer): Record<string, Buffer> {
  const out: Record<string, Buffer> = {};
  const end = file.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
  for (let at = file.readUInt32LE(end + 16), n = file.readUInt16LE(end + 10); n; n--) {
    const nameLength = file.readUInt16LE(at + 28);
    const local = file.readUInt32LE(at + 42);
    const start = local + 30 + file.readUInt16LE(local + 26) + file.readUInt16LE(local + 28);
    const packed = file.subarray(start, start + file.readUInt32LE(at + 20));
    const npy = file.readUInt16LE(at + 10) ? inflateRawSync(packed) : packed;
    out[file.toString('latin1', at + 46, at + 46 + nameLength - 4)] = npy.subarray(10 + npy.readUInt16LE(8));
    at += 46 + nameLength + file.readUInt16LE(at + 30) + file.readUInt16LE(at + 32);
  }
  return out;
}
export const SIZE = COLS * ROWS;
export function load(file: URL): Map<string, Uint8Array> {
  const { names, dots } = npz(readFileSync(file));
  const count = dots!.length / SIZE;
  return new Map(
    Array.from({ length: count }, (_, i) => {
      const wide = names!.length / count;
      return [names!.toString('utf16le', i * wide, (i + 1) * wide).replaceAll('\0', ''), new Uint8Array(dots!.subarray(i * SIZE, (i + 1) * SIZE))];
    }),
  );
}
export const SCREENS = load(new URL('screens.npz', import.meta.url));
