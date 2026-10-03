import { cp, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const stable = resolve(root, 'dist');
const experimental = resolve(root, 'dist-docs-experimental');
const baseManifest = JSON.parse(await readFile(resolve(stable, 'manifest.json'), 'utf8'));
const docsManifest = JSON.parse(await readFile(resolve(root, 'manifest.docs-experimental.json'), 'utf8'));
if (baseManifest.permissions.includes('debugger')) throw new Error('A build estável não deve pedir debugger.');
if (!docsManifest.permissions.includes('debugger')) throw new Error('A build Docs experimental precisa declarar debugger.');
docsManifest.minimum_chrome_version = baseManifest.minimum_chrome_version;
docsManifest.permissions = [...new Set([...docsManifest.permissions, ...(baseManifest.permissions.includes('identity') ? ['identity'] : [])])];
if (baseManifest.oauth2) docsManifest.oauth2 = baseManifest.oauth2;
await rm(experimental, { recursive: true, force: true });
await cp(stable, experimental, { recursive: true });
await writeFile(resolve(experimental, 'manifest.json'), JSON.stringify(docsManifest, null, 2));
console.log(`Build Docs experimental criada em ${experimental}. Ela declara a permissão de alto poder debugger; a build estável permanece sem essa permissão.`);
