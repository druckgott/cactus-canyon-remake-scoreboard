// The voice package: the files of Blue TTS v3 the app needs, loaded from their publisher on request. REQ:FR-52
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

// a fixed revision, so the files stay the ones the voices were made for
const SOURCE = 'https://huggingface.co/notmax123/BlueV3-onnx/resolve/e9fbcd90b01e0f265c176ce00533bb14fc329944';
interface PackageFile {
  name: string;
  size: number;
  sha256: string;
}
const FILES: PackageFile[] = [
  { name: 'onnx/vocab.json', size: 3382, sha256: '9cf96e595f62ea8a36d3be6724b06fb821614c2938d0724852d1a25feff5bad5' },
  { name: 'onnx/duration_predictor_style.onnx', size: 1524267, sha256: '46197a2c10f06e151adc6dd109082889e6aaf903c46ce25d798eebaa7b07e313' },
  { name: 'onnx/text_encoder.onnx', size: 27951369, sha256: '9dd84651a48048dce980d9d54c11fd3c04170602fb4f9e66957c08eeee2e55ba' },
  { name: 'onnx/vector_estimator.int8.onnx', size: 66080072, sha256: '0f9ac63e1e501a1b4996d508b2c3b1aeb5d4ff4b4e91aa5e46fdbe9dc967f61e' },
  { name: 'onnx/vocoder.onnx', size: 101428551, sha256: '054a700e9ef17d43de203212dca335fa2cd000cd9ca7701df49fcc544b49ccbe' },
  { name: 'frontend/polyg2p_data/de.lex', size: 17815772, sha256: 'eeb7df564ef1bc894bf7cc39f0f054f5c516d38c2119922ac69ff8c31681594c' },
  { name: 'frontend/polyg2p_data/en.lex', size: 2759393, sha256: '713aaed9ce1891e111eab2d213df560f043947b9268c6411b26a8c756ea99d32' },
  { name: 'frontend/polyg2p_data/en-large.g2p', size: 4880559, sha256: 'a119ddaabc98ceb2696f2d9af52cfc0733388286d489b175c43129365ea15c4b' },
];
type Fetch = (url: string, init: { signal: AbortSignal }) => Promise<Response>;
const fileOf = (dir: string, f: PackageFile) => join(dir, f.name.slice(f.name.lastIndexOf('/') + 1));

/** A file gets its name only after its checksum was right. */
export const packageReady = (dir: string, files = FILES) => files.every((f) => existsSync(fileOf(dir, f)));

/** Loads what is missing; what arrived before a lost connection stays. */
export async function loadPackage(dir: string, get: Fetch, onPercent: (percent: number) => void, signal: AbortSignal, files = FILES): Promise<void> {
  mkdirSync(dir, { recursive: true });
  const missing = files.filter((f) => !existsSync(fileOf(dir, f)));
  const all = missing.reduce((n, f) => n + f.size, 0);
  let done = 0;
  for (const f of missing) {
    const part = `${fileOf(dir, f)}.part`;
    try {
      const res = await get(`${SOURCE}/${f.name}`, { signal });
      if (!res.ok || !res.body) throw new Error(`${f.name}: ${res.status}`);
      const hash = createHash('sha256');
      let size = 0;
      const check = new Transform({
        transform(chunk: Buffer, _, next) {
          size += chunk.length;
          if (size > f.size) return next(new Error(`${f.name} is too long`));
          hash.update(chunk);
          onPercent(Math.floor(((done += chunk.length) / all) * 100));
          next(null, chunk);
        },
      });
      await pipeline(res.body, check, createWriteStream(part), { signal });
      if (hash.digest('hex') !== f.sha256) throw new Error(`${f.name} is damaged`);
      renameSync(part, fileOf(dir, f));
    } finally {
      rmSync(part, { force: true });
    }
  }
}
