import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const stableDir = resolve(root, 'dist');
const docsDir = resolve(root, 'dist-docs-experimental');
const stable = JSON.parse(await readFile(resolve(stableDir, 'manifest.json'), 'utf8'));
const docs = JSON.parse(await readFile(resolve(docsDir, 'manifest.json'), 'utf8'));
assert(!stable.permissions.includes('debugger'), 'Stable build must not request debugger.');
assert(stable.permissions.includes('identity'), 'Stable build must declare identity for opt-in Google OAuth.');
assert.equal(stable.minimum_chrome_version, '125', 'Minimum Chrome version must match the bundled PDF.js legacy build.');
assert(docs.permissions.includes('debugger'), 'Docs experimental build must request debugger.');
assert.deepEqual([...docs.permissions].sort(), [...stable.permissions, 'debugger'].sort(), 'Experimental build may add only debugger.');
assert.equal(docs.minimum_chrome_version, stable.minimum_chrome_version, 'Both builds must use the same compatibility floor.');
if (stable.oauth2) {
  assert.equal(stable.oauth2.scopes?.includes('https://www.googleapis.com/auth/documents'), true, 'Stable OAuth build must use the Docs scope.');
  assert.deepEqual(docs.oauth2, stable.oauth2, 'Experimental build must preserve the configured OAuth client.');
} else {
  assert.equal(docs.oauth2, undefined, 'Experimental build must not invent an OAuth client.');
}
assert.match(docs.name, /experimental/i, 'Experimental build must be visibly labeled.');

const requiredStableFiles = [
  'background.js', 'content.js', 'popup.js', 'panel.js', 'options.js',
  'popup.html', 'panel.html', 'options.html', 'assets/pdf.worker.min.mjs',
  'assets/standard_fonts/LiberationSans-Regular.ttf',
  'README.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md',
  'docs/INSTALL.md', 'docs/GOOGLE_DOCS_SPIKE.md', 'docs/GOOGLE_DOCS_SETUP.md', 'docs/PRIVACY_SECURITY.md',
  'third-party/@mozilla/readability/LICENSE.md',
  'third-party/diff/LICENSE',
  'third-party/pdfjs-dist/LICENSE'
];
for (const file of requiredStableFiles) await access(resolve(stableDir, file));
for (const file of ['background.js', 'content.js', 'manifest.json', 'third-party/pdfjs-dist/LICENSE']) {
  await access(resolve(docsDir, file));
}
console.log(`Release verification passed: ${requiredStableFiles.length} stable artifacts checked; experimental manifest adds only debugger.`);
