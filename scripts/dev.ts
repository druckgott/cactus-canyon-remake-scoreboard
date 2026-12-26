// The app in the browser without a build: changes to src/ui show at once. Usage: npm run dev [-- --data <dir>] [--debug-ids]
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { createServer } from 'vite';
import { paths } from '../src/core/paths.ts';
import { TOKEN_HASH } from '../src/server/api.ts';
import { startServer } from '../src/server/server.ts';

const ROOT = resolve(import.meta.dirname, '..');
const { values } = parseArgs({ options: { data: { type: 'string' }, 'debug-ids': { type: 'boolean' } } });
const app = await startServer({ paths: paths(values.data ?? join(ROOT, 'dist', 'dev-data')), port: 0, host: '127.0.0.1', debugIds: values['debug-ids'] ?? false });
const vite = await createServer({
  configFile: join(ROOT, 'vite.config.ts'),
  optimizeDeps: { entries: ['app.html'] }, // the build names it from the repo root, which the dev server does not find
  // the page and the proxy keep the host name localhost, which the server demands
  server: { host: 'localhost', open: false, proxy: { '/api/': app.url.replace('localhost', '127.0.0.1') } },
});
await vite.listen();
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => void Promise.all([vite.close(), app.close()]).then(() => process.exit(0)));
console.log(`Open this address in Chrome or Edge:\n${new URL('app.html', vite.resolvedUrls!.local[0])}#${TOKEN_HASH}=${app.token}\nQuit with Ctrl + C.`);
