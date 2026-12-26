import { readFileSync } from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { bundledFiles } from './scripts/licenses.ts';

const { version } = JSON.parse(readFileSync(new URL('package.json', import.meta.url), 'utf8')) as { version: string };

export default defineConfig({
  root: 'src/ui',
  plugins: [react(), tailwindcss(), bundledFiles()],
  define: { __APP_VERSION__: JSON.stringify(version) },
  build: { outDir: '../../dist/ui', emptyOutDir: true, rolldownOptions: { input: 'src/ui/app.html' } },
});
