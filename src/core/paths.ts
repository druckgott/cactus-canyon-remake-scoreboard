// The data folder of the app.
import { chmodSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const NAME = 'Pin Stream';

function dataRoot(): string {
  if (process.platform === 'win32') return join(homedir(), 'AppData', 'Local', NAME);
  if (process.platform === 'darwin') return join(homedir(), 'Library', 'Application Support', NAME);
  return join(homedir(), '.local', 'share', 'pin-stream');
}

/** Creates the folder; only this user may open it, as server.json holds the start key. */
export function paths(root = dataRoot()) {
  const recordings = join(root, 'recordings');
  mkdirSync(recordings, { recursive: true, mode: 0o700 });
  chmodSync(root, 0o700);
  return { root, recordings, server: join(root, 'server.json'), settings: join(root, 'settings.json'), state: join(root, 'state.json'), games: join(root, 'games.jsonl'), voices: join(root, 'voices') };
}
export type Paths = ReturnType<typeof paths>;
