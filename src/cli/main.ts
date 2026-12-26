// Terminal: "ui" runs the server without a window; the page is opened in a browser on this computer. REQ:FR-74
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { paths } from '../core/paths.ts';
import { noteRunning, running } from '../server/running.ts';
import { startServer } from '../server/server.ts';

const USAGE = `Usage: npm start -- [options]
  --port <n>     port for this computer and the phones (default 8050, or a free one)
  --data <dir>   folder for scores, settings and recordings
  --debug-ids    show requirement numbers in the interface`;
const ROOT = resolve(import.meta.dirname, '..', '..');
const { values, positionals } = parseArgs({ allowPositionals: true, options: { port: { type: 'string' }, data: { type: 'string' }, 'debug-ids': { type: 'boolean' } } });
const port = values.port === undefined ? undefined : Number(values.port);
if (positionals[0] !== 'ui' || (port !== undefined && !(Number.isInteger(port) && port >= 0 && port < 65536))) {
  console.error(USAGE);
  process.exit(2);
}
const p = paths(values.data);
const other = await running(p.server);
if (other) {
  console.error('Pin Stream is already running');
  process.exit(1);
}
const staticDir = join(ROOT, 'dist', 'ui');
if (!existsSync(join(staticDir, 'app.html'))) {
  console.error('The interface is not built yet. Start with "npm start".');
  process.exit(1);
}
const server = await startServer({ paths: p, staticDir, licensesFile: join(ROOT, 'dist', 'THIRD_PARTY_LICENSES.txt'), voiceDir: join(ROOT, 'src', 'voices'), debugIds: values['debug-ids'] ?? false, ...(port !== undefined && { port }) });
const forget = noteRunning(p.server, server.url);
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => {
    forget();
    void server.close().then(() => process.exit(0));
  });
console.log(`Open this address in Chrome or Edge on this computer:\n${server.open}\nQuit with Ctrl + C.`);
