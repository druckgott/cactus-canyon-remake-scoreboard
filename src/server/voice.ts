// Speaks a text with the voice of a character: text -> phonemes (polyg2p) -> sound (Blue TTS v3), all on this computer. REQ:FR-51,FR-52
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { InferenceSession, Tensor } from 'onnxruntime-node';
import type { Character } from '../core/characters.ts';

export type Lang = 'en' | 'de';
export interface Voice {
  say(text: string, lang: Lang, character: Character): Promise<Buffer>; // a WAV file
  prepare(character: Character): Promise<unknown>; // a tuned voice takes seconds, the first name should not wait
}

const RATE = 44100;
const FRAME = 512 * 6; // samples per frame of the model
const CHANNELS = 144;
const STEPS = 8;
const GUIDANCE = 4; // unless the voice brings its own, `nachdruck`
const RANK = 16;
const MAX_IDS = 300; // longer texts are spoken in pieces
const PAUSE = 0.1;
const PEAK = 0.95;

/** Arrays of a voice, a file written by numpy.savez without compression. */
export function readNpz(b: Buffer): Record<string, Float32Array> {
  const out: Record<string, Float32Array> = {};
  let end = b.length - 22;
  while (b.readUInt32LE(end) !== 0x06054b50) end--;
  let at = b.readUInt32LE(end + 16);
  for (let n = b.readUInt16LE(end + 10); n > 0; n--) {
    const size = b.readUInt32LE(at + 24);
    const nameLength = b.readUInt16LE(at + 28);
    const name = b.toString('utf8', at + 46, at + 46 + nameLength).replace(/\.npy$/, '');
    const local = b.readUInt32LE(at + 42);
    const start = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28);
    at += 46 + nameLength + b.readUInt16LE(at + 30) + b.readUInt16LE(at + 32);
    const data = b.subarray(start, start + size);
    const head = 10 + data.readUInt16LE(8);
    const type = /'descr': '([^']+)'/.exec(data.toString('latin1', 10, head))?.[1];
    const raw = new Uint8Array(data.subarray(head)).buffer; // copied, so that it is aligned
    if (type === '<f4') out[name] = new Float32Array(raw);
    if (type === '<f8') out[name] = Float32Array.from(new Float64Array(raw));
  }
  return out;
}

/** The estimator changed for one voice: weights + a·b, where a and b are small. tools/voices/skripte/lora_packen.py writes them. */
export async function tuned(estimator: Buffer, lora: Buffer): Promise<Buffer> {
  const out = Buffer.from(estimator);
  const model = new Int8Array(out.buffer, out.byteOffset, out.length);
  const small = new Int8Array(lora.buffer, lora.byteOffset, lora.length);
  const count = lora.readUInt32LE(0);
  let at = 4 + count * 16;
  for (let m = 0; m < count; m++) {
    const [weights, scales, rows, columns] = [0, 4, 8, 12].map((o) => lora.readUInt32LE(4 + m * 16 + o)) as [number, number, number, number];
    const a = at + RANK * 4;
    const b = a + rows * RANK;
    const steps = Float32Array.from({ length: RANK * columns }, (_, i) => (lora.readFloatLE(at + Math.floor(i / columns) * 4) * small[b + i]!) / out.readFloatLE(scales + (i % columns) * 4));
    const change = new Float32Array(columns);
    for (let row = 0; row < rows; row++) {
      change.fill(0);
      for (let k = 0; k < RANK; k++) {
        const f = small[a + row * RANK + k]!;
        const from = k * columns;
        for (let c = 0; c < columns; c++) change[c]! += f * steps[from + c]!;
      }
      const to = weights + row * columns;
      for (let c = 0; c < columns; c++) model[to + c] = Math.min(127, Math.max(-128, Math.round(model[to + c]! + change[c]!)));
    }
    at = b + RANK * columns;
    await new Promise(setImmediate); // the picture of the machine must not wait
  }
  return out;
}

// @types/node knows WebAssembly only in part
const { instantiate } = (globalThis as unknown as { WebAssembly: { instantiate(code: Uint8Array): Promise<{ instance: { exports: unknown } }> } }).WebAssembly;
interface Speller {
  memory: { buffer: ArrayBuffer };
  alloc(length: number): number;
  free(at: number, length: number): void;
  add(kind: number, at: number, length: number): void;
  ipa(german: number, at: number, length: number): number;
}
/** polyg2p, built by tools/voices/lautschrift-wasm. */
export async function loadSpeller(wasm: Buffer, dictionaries: Buffer[]) {
  const { instance } = await instantiate(new Uint8Array(wasm));
  const x = instance.exports as Speller;
  const put = (bytes: Uint8Array) => {
    const at = x.alloc(bytes.length);
    new Uint8Array(x.memory.buffer, at, bytes.length).set(bytes);
    return at;
  };
  dictionaries.forEach((b, kind) => x.add(kind, put(b), b.length));
  return (text: string, lang: Lang) => {
    const bytes = new TextEncoder().encode(text);
    const from = put(bytes);
    const to = x.ipa(lang === 'de' ? 1 : 0, from, bytes.length);
    x.free(from, bytes.length);
    const length = new DataView(x.memory.buffer).getUint32(to, true);
    const ipa = new TextDecoder().decode(new Uint8Array(x.memory.buffer, to + 4, length));
    x.free(to, length + 4);
    return ipa;
  };
}

/** The spelling the model learned from. */
export function normalizeIpa(ipa: string) {
  const text = ipa
    .trim()
    .normalize('NFD')
    .replace(/\p{Extended_Pictographic}|[♥☆♡©]/gu, '')
    .replace(/[“”]/g, '"')
    .replace(/[‘’´`]/g, "'")
    .replace(/[–‑—]/g, '-')
    .replace(/[_[\]|^$]/g, ' ')
    .replace(/ ([,.!?;:'])/g, '$1')
    .replace(/(["'])\1+/g, '$1')
    .replace(/t͡s|ts(?![\p{L}\p{N}_])/giu, 'ʦ')
    .replace(/t͡?ʃ/giu, 'ʧ')
    .replace(/d͡?ʒ/giu, 'ʤ')
    .replace(/d͡?z/giu, 'ʣ')
    .replace(/\s+/g, ' ')
    .trim();
  return /[.!?;:,'"')\]}…。»›]$/.test(text) ? text : `${text}.`;
}

/** One piece per sentence, as the model likes it. One or two words join the next sentence; one too long is cut at a comma, else at a space. */
export function pieces(ipa: string, max = MAX_IDS - 9) {
  const fits = (part: string) => normalizeIpa(part).length <= max;
  const out: string[] = [];
  let short = '';
  for (const sentence of ipa.trim().split(/(?<=[.!?])\s+/)) {
    let rest = short && fits(`${short} ${sentence}`) ? `${short} ${sentence}` : sentence;
    if (short && rest === sentence) out.push(short);
    short = '';
    while (!fits(rest)) {
      const head = rest.slice(0, max - 20);
      const cut = head.lastIndexOf(',') + 1 || head.lastIndexOf(' ') + 1 || head.length;
      out.push(rest.slice(0, cut).trim());
      rest = rest.slice(cut).trim();
    }
    if (rest.split(/\s+/).length < 3) short = rest;
    else out.push(rest);
  }
  if (short) out.push(short);
  return out;
}

export function wav(sound: Float32Array): Buffer {
  const peak = sound.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  const gain = 32767 * (peak > PEAK ? PEAK / peak : 1);
  const b = Buffer.alloc(44 + sound.length * 2);
  b.write('RIFF');
  b.writeUInt32LE(36 + sound.length * 2, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); // PCM
  b.writeUInt16LE(1, 22); // mono
  b.writeUInt32LE(RATE, 24);
  b.writeUInt32LE(RATE * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(sound.length * 2, 40);
  sound.forEach((v, i) => b.writeInt16LE(Math.round(v * gain), 44 + i * 2));
  return b;
}

function gauss(n: number) {
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
  return out;
}

/** Throws if a file is missing or this computer has no ONNX Runtime (Macs with an Intel processor). */
export async function loadVoice(packageDir: string, ownDir: string, noise = gauss): Promise<Voice> {
  const { InferenceSession: Session, Tensor: T } = await import('onnxruntime-node');
  const file = (name: string) => join(packageDir, name);
  const spell = await loadSpeller(await readFile(join(ownDir, 'polyg2p.wasm')), await Promise.all([readFile(file('de.lex')), readFile(file('en.lex')), readFile(file('en-large.g2p'))]));
  const { char_to_id: vocab } = JSON.parse(await readFile(file('vocab.json'), 'utf8')) as { char_to_id: Record<string, number> };
  const [duration, encoder, estimator, vocoder] = await Promise.all(
    (['duration_predictor_style.onnx', 'text_encoder.onnx', 'vector_estimator.int8.onnx', 'vocoder.onnx'] as const).map((n) => Session.create(file(n), { intraOpNumThreads: 4 })),
  );
  type Speaker = Record<string, Float32Array> & { estimator?: InferenceSession };
  const voices = new Map<string, Promise<Speaker>>();
  const speaker = (character: Character, lang: Lang) => {
    const key = `${character}-${lang}`;
    if (!voices.has(key)) voices.set(key, load(key));
    return voices.get(key)!;
  };
  const load = async (key: string): Promise<Speaker> => {
    const voice = readNpz(await readFile(join(ownDir, `${key}.npz`)));
    const lora = join(ownDir, `${key}.lora`);
    if (!existsSync(lora)) return voice;
    const model = await tuned(await readFile(file('vector_estimator.int8.onnx')), await readFile(lora));
    return Object.assign(voice, { estimator: await Session.create(model, { intraOpNumThreads: 4 }) }) as Speaker;
  };
  const run = async (session: InferenceSession, feeds: Record<string, Tensor>) => Object.values(await session.run(feeds))[0]!;
  const f32 = (data: Float32Array | number[], dims: number[]) => new T('float32', data instanceof Float32Array ? data : Float32Array.from(data), dims);

  const speak = async (ipa: string, lang: Lang, voice: Speaker) => {
    const ids = [...`<${lang}>${normalizeIpa(ipa)}</${lang}>`].map((c) => BigInt(vocab[c] ?? 0));
    const text_ids = new T('int64', BigInt64Array.from(ids), [1, ids.length]);
    const text_mask = f32(new Float32Array(ids.length).fill(1), [1, 1, ids.length]);
    const style_ttl = f32(voice.ttl!, [1, 50, 256]);
    const seconds = Number((await run(duration!, { text_ids, style_dp: f32(voice.dp!, [1, 8, 16]), text_mask })).data[0]) / voice.tempo![0]!;
    const text_emb = await run(encoder!, { text_ids, style_ttl, text_mask });
    const frames = Math.ceil(Math.trunc(seconds * RATE) / FRAME);
    const latent_mask = f32(new Float32Array(frames).fill(1), [1, 1, frames]);
    let x: Tensor = f32(noise(CHANNELS * frames), [1, CHANNELS, frames]);
    for (let step = 0; step < STEPS; step++)
      x = await run(voice.estimator ?? estimator!, { noisy_latent: x, text_emb, style_ttl, text_mask, latent_mask, current_step: f32([step], [1]), total_step: f32([STEPS], [1]), cfg_scale: f32(voice.nachdruck ?? [GUIDANCE], [1]) });
    return (await run(vocoder!, { latent: x })).data as Float32Array;
  };

  return {
    prepare: (character) => Promise.all([speaker(character, 'de'), speaker(character, 'en')]),
    async say(text, lang, character) {
      const voice = await speaker(character, lang);
      const parts: Float32Array[] = [];
      for (const piece of pieces(spell(text, lang))) {
        if (parts.length) parts.push(new Float32Array(Math.trunc(PAUSE * RATE)));
        parts.push(await speak(piece, lang, voice));
      }
      const sound = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
      let at = 0;
      for (const p of parts) {
        sound.set(p, at);
        at += p.length;
      }
      return wav(sound);
    },
  };
}
