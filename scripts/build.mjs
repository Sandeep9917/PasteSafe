import { cp, rm } from 'node:fs/promises';
import { build } from 'esbuild';

await rm('dist', { recursive: true, force: true });
await cp('public', 'dist', { recursive: true });
await build({
  entryPoints: { content: 'src/content/main.ts', popup: 'src/popup/popup.ts' },
  outdir: 'dist',
  bundle: true,
  format: 'iife',
  target: 'chrome123',
});
console.log('Built dist/. Load it from chrome://extensions with "Load unpacked".');
