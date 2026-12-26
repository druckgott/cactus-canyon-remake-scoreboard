// server.json: address (with the start key) and process number of the running server, so a second start finds it.
import { readFileSync, rmSync, writeFileSync } from 'node:fs';

interface Note {
  url: string;
  pid: number;
}

function read(file: string): Note | undefined {
  try {
    const { url, pid } = JSON.parse(readFileSync(file, 'utf8')) as Partial<Note>;
    return typeof url === 'string' && typeof pid === 'number' ? { url, pid } : undefined;
  } catch {
    return undefined;
  }
}

/** Address of the server that runs now; a note left behind by a crash does not count. */
export async function running(file: string): Promise<string | undefined> {
  const n = read(file);
  if (!n || n.pid === process.pid) return undefined;
  return (await fetch(n.url, { signal: AbortSignal.timeout(2000) }).then((r) => r.ok, () => false)) ? n.url : undefined;
}

/** Writes the note; the function returned removes it, unless another server wrote its own since. */
export function noteRunning(file: string, url: string): () => void {
  writeFileSync(file, `${JSON.stringify({ url, pid: process.pid })}\n`, { mode: 0o600 });
  return () => {
    if (read(file)?.pid === process.pid) rmSync(file, { force: true });
  };
}
