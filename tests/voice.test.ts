// The pieces of the characters' voices that work without the voice package. REQ:FR-51,FR-52
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { CHARACTERS } from '../src/core/characters.ts';
import { normalizeIpa, pieces, readNpz, tuned, wav } from '../src/server/voice.ts';
import { loadPackage, packageReady } from '../src/server/voicePackage.ts';

test('every character has a voice in both languages', () => {
  for (const c of CHARACTERS)
    for (const l of ['de', 'en']) {
      const v = readNpz(readFileSync(join('src', 'voices', `${c}-${l}.npz`)));
      expect([v.ttl!.length, v.dp!.length, v.tempo!.length]).toEqual([50 * 256, 8 * 16, 1]);
      expect(v.tempo![0]).toBeGreaterThan(0.5);
      expect(v.ttl!.every(Number.isFinite)).toBe(true);
    }
});

test('a tuned voice changes the weights by a·b and stays within int8', async () => {
  const [rows, columns, rank] = [2, 3, 16];
  const model = Buffer.alloc(rows * columns + columns * 4);
  Int8Array.from([10, -1, 127, 0, -128, 5]).forEach((v, i) => model.writeInt8(v, i));
  [0.5, 1, 2].forEach((v, i) => model.writeFloatLE(v, 6 + i * 4)); // scales
  const lora = Buffer.alloc(4 + 16 + rank * 4 + rows * rank + rank * columns);
  [1, 0, 6, rows, columns].forEach((v, i) => lora.writeUInt32LE(v, i * 4));
  lora.writeFloatLE(0.5, 20);
  const a = 20 + rank * 4;
  lora.writeInt8(2, a); // the first row changes by 1·b, the second by -1·b
  lora.writeInt8(-2, a + rank);
  [4, 3, 2].forEach((v, i) => lora.writeInt8(v, a + rows * rank + i));
  const out = await tuned(model, lora);
  expect([...new Int8Array(out.subarray(0, 6))]).toEqual([18, 2, 127, -8, -128, 4]);
  expect(model.readInt8(0)).toBe(10); // the other voices keep theirs
});

test('phonemes are spelled as the model learned them', () => {
  expect(normalizeIpa('dˈɔʏt͡ʃ  “pˈɪts” ')).toBe('dˈɔʏʧ "pˈɪʦ"');
  expect(normalizeIpa('d͡ʒˈɔn')).toBe('ʤˈɔn.');
  expect(normalizeIpa('tsuː')).toBe('tsuː.');
});

test('one piece per sentence, short ones join the next, long ones are cut', () => {
  expect(pieces('ɡˈɔlt! jˈaː dɛɾ fˈɪnt. ʊnt dan nˈɔx.')).toEqual(['ɡˈɔlt! jˈaː dɛɾ fˈɪnt.', 'ʊnt dan nˈɔx.']);
  const long = pieces(`${'vˈɔɾt '.repeat(120)}.`);
  expect(long.length).toBeGreaterThan(1);
  expect(long.every((p) => p.length < 300)).toBe(true);
  expect(long.join(' ').replace(/\s/g, '')).toBe(`${'vˈɔɾt'.repeat(120)}.`);
});

test('sound that is too loud is turned down, not clipped', () => {
  const b = wav(Float32Array.from([0, 2, -1]));
  expect(b.toString('latin1', 0, 4)).toBe('RIFF');
  expect(b.length).toBe(44 + 6);
  expect(b.readInt16LE(46)).toBe(Math.round(0.95 * 32767));
  expect(wav(Float32Array.from([0.5])).readInt16LE(44)).toBe(16384);
});

test('the voice package counts only with the right checksum, and goes on where it stopped', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'voices-'));
  const files = ['a', 'b'].map((n) => ({ name: `x/${n}`, size: 3, sha256: createHash('sha256').update(`${n}${n}${n}`).digest('hex') }));
  const asked: string[] = [];
  let b = 'xxx';
  const get = (url: string) => (asked.push(url.at(-1)!), Promise.resolve(new Response(url.endsWith('a') ? 'aaa' : b)));
  const load = () => loadPackage(dir, get, () => {}, new AbortController().signal, files);
  await expect(load()).rejects.toThrow('damaged');
  expect(readdirSync(dir)).toEqual(['a']);
  b = 'bbbb';
  await expect(load()).rejects.toThrow('too long');
  expect(packageReady(dir, files)).toBe(false);
  b = 'bbb';
  await load();
  expect(packageReady(dir, files)).toBe(true);
  expect(asked).toEqual(['a', 'b', 'b', 'b']);
  rmSync(dir, { recursive: true });
});
