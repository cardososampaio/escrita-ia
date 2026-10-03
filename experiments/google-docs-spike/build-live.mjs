// Gera um bundle compacto (content script real + shim) para injetar no Docs real via DevTools.
// Uso: node experiments/google-docs-spike/build-live.mjs <saida.js>
import { build } from 'esbuild';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = process.argv[2] ?? resolve(here, 'live.js');
await build({
  entryPoints: [resolve(here, 'live-entry.ts')],
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['chrome125'],
  outfile: out,
  plugins: [{
    name: 'stub-extractors',
    setup(context) {
      context.onResolve({ filter: /extractors\/content\.js$/ }, () => ({ path: 'stub', namespace: 'stub' }));
      context.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
        contents: 'export const extractPageContent = () => null; export const extractVisibleYouTubeTranscript = () => null;',
        loader: 'js'
      }));
    }
  }]
});
console.log('ok', out);
