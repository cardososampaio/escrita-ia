import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const stableDir = resolve(root, 'dist');
const stable = JSON.parse(await readFile(resolve(stableDir, 'manifest.json'), 'utf8'));
for (const forbidden of ['debugger', 'clipboardRead', 'cookies', 'webRequest', '<all_urls>']) {
  assert(!stable.permissions.includes(forbidden), `Stable build must not request ${forbidden}.`);
}
assert.deepEqual(stable.host_permissions, ['https://docs.google.com/document/*'], 'Only Google Docs documents may be granted at install; other sites stay optional and per origin.');
assert.equal(stable.minimum_chrome_version, '125', 'Minimum Chrome version must match the bundled PDF.js legacy build.');
if (stable.oauth2) {
  assert.equal(stable.oauth2.scopes?.includes('https://www.googleapis.com/auth/documents'), true, 'OAuth build must use the Docs scope.');
}
const requiredStableFiles = [
  'background.js', 'content.js', 'popup.js', 'panel.js', 'options.js',
  'popup.html', 'panel.html', 'options.html', 'assets/pdf.worker.min.mjs',
  'assets/standard_fonts/LiberationSans-Regular.ttf',
  'fonts.css', 'fonts/instrument-sans-latin-400-normal.woff2', 'fonts/newsreader-latin-400-normal.woff2', 'fonts/ibm-plex-mono-latin-400-normal.woff2',
  'third-party/@fontsource/newsreader/LICENSE',
  'assets/chatgpt-logo-white.svg',
  'icons/escrita-ia-logo-16.png', 'icons/escrita-ia-logo-32.png', 'icons/escrita-ia-logo-48.png', 'icons/escrita-ia-logo-128.png', 'icons/escrita-ia-logo-compact.svg',
  'README.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md',
  'docs/INSTALL.md', 'docs/GOOGLE_DOCS_MANUAL_TESTS.md', 'docs/GOOGLE_DOCS_SETUP.md', 'docs/PRIVACY_SECURITY.md',
  'third-party/@mozilla/readability/LICENSE.md', 'third-party/diff/LICENSE', 'third-party/pdfjs-dist/LICENSE'
];
for (const file of requiredStableFiles) await access(resolve(stableDir, file));
console.log(`Release verification passed: ${requiredStableFiles.length} stable artifacts checked.`);
