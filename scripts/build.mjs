import { build } from 'esbuild';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = resolve(root, 'dist');
await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });

await build({
  absWorkingDir: root,
  entryPoints: {
    background: 'src/background.ts',
    content: 'src/content.ts',
    popup: 'src/popup.ts',
    panel: 'src/panel.ts',
    options: 'src/options.ts'
  },
  outdir: dist,
  bundle: true,
  platform: 'browser',
  target: ['chrome125'],
  format: 'iife',
  sourcemap: true,
  legalComments: 'external',
  logLevel: 'info'
});

await cp(resolve(root, 'icons'), resolve(dist, 'icons'), { recursive: true });
const fontFiles = [
  ['@fontsource/instrument-sans', ['instrument-sans-latin-400-normal.woff2', 'instrument-sans-latin-500-normal.woff2', 'instrument-sans-latin-600-normal.woff2']],
  ['@fontsource/newsreader', ['newsreader-latin-400-normal.woff2', 'newsreader-latin-500-normal.woff2']],
  ['@fontsource/ibm-plex-mono', ['ibm-plex-mono-latin-400-normal.woff2']]
];
await mkdir(resolve(dist, 'fonts'), { recursive: true });
for (const [pkg, files] of fontFiles) {
  for (const file of files) await cp(resolve(root, 'node_modules', pkg, 'files', file), resolve(dist, 'fonts', file));
  await cp(resolve(root, 'node_modules', pkg, 'LICENSE'), resolve(dist, 'third-party', pkg, 'LICENSE')).catch(async () => {
    await mkdir(resolve(dist, 'third-party', pkg), { recursive: true });
    await cp(resolve(root, 'node_modules', pkg, 'LICENSE'), resolve(dist, 'third-party', pkg, 'LICENSE'));
  });
}
await cp(resolve(root, 'fonts.css'), resolve(dist, 'fonts.css'));
await mkdir(resolve(dist, 'assets'), { recursive: true });
await cp(resolve(root, 'assets/chatgpt-logo-white.svg'), resolve(dist, 'assets/chatgpt-logo-white.svg'));
for (const file of ['manifest.json', 'popup.html', 'popup.css', 'panel.html', 'panel.css', 'options.html', 'options.css', 'LICENSE', 'README.md', 'THIRD_PARTY_REVIEW.md', 'THIRD_PARTY_NOTICES.md']) {
  await cp(resolve(root, file), resolve(dist, file));
}
for (const file of ['docs/INSTALL.md', 'docs/GOOGLE_DOCS_MANUAL_TESTS.md', 'docs/GOOGLE_DOCS_SETUP.md', 'docs/PRIVACY_SECURITY.md']) {
  const target = resolve(dist, file);
  await mkdir(dirname(target), { recursive: true });
  await cp(resolve(root, file), target);
}

const thirdPartyLicenses = [
  '@mozilla/readability/LICENSE.md',
  'diff/LICENSE',
  'pdfjs-dist/LICENSE',
  'pdfjs-dist/cmaps/LICENSE',
  'pdfjs-dist/iccs/LICENSE',
  'pdfjs-dist/standard_fonts/LICENSE_FOXIT',
  'pdfjs-dist/standard_fonts/LICENSE_LIBERATION',
  'pdfjs-dist/wasm/LICENSE_JBIG2',
  'pdfjs-dist/wasm/LICENSE_OPENJPEG',
  'pdfjs-dist/wasm/LICENSE_QCMS',
  'pdfjs-dist/wasm/LICENSE_PDFJS_JBIG2',
  'pdfjs-dist/wasm/LICENSE_PDFJS_OPENJPEG',
  'pdfjs-dist/wasm/LICENSE_PDFJS_QCMS'
];
for (const file of thirdPartyLicenses) {
  const source = resolve(root, 'node_modules', file);
  const target = resolve(dist, 'third-party', file);
  await mkdir(dirname(target), { recursive: true });
  await cp(source, target);
}

const pdfWorker = resolve(root, 'node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs');
const workerOut = resolve(dist, 'assets/pdf.worker.min.mjs');
await mkdir(dirname(workerOut), { recursive: true });
await cp(pdfWorker, workerOut);
await cp(
  resolve(root, 'node_modules/pdfjs-dist/standard_fonts'),
  resolve(dist, 'assets/standard_fonts'),
  { recursive: true }
);

const manifest = JSON.parse(await readFile(resolve(dist, 'manifest.json'), 'utf8'));
const googleOAuthClientId = process.env.GOOGLE_OAUTH_CLIENT_ID?.trim();
if (googleOAuthClientId) {
  if (!/^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(googleOAuthClientId)) {
    throw new Error('GOOGLE_OAUTH_CLIENT_ID não parece um Client ID do Google OAuth.');
  }
  if (!manifest.optional_permissions?.includes('identity')) throw new Error('A permissão opcional identity é necessária para o modo Docs API.');
  manifest.oauth2 = { client_id: googleOAuthClientId, scopes: ['https://www.googleapis.com/auth/documents'] };
}
if (!manifest.version || !manifest.name) throw new Error('Manifesto incompleto: name/version são obrigatórios.');
if (manifest.minimum_chrome_version !== '125') throw new Error('A versão mínima precisa permanecer alinhada ao PDF.js legacy (Chrome 125+).');
await writeFile(resolve(dist, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Build concluído: ${dist}${googleOAuthClientId ? ' (modo avançado Docs API disponível)' : ''}`);
