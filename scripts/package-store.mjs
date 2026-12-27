// Gera o pacote para a Chrome Web Store: store/build/escrita-ia-<versão>.zip
// - parte da build estável (dist/), sem mapas de código (.map)
// - remove o modo avançado da Docs API (oauth2 + permissão opcional identity), que exigiria
//   verificação própria do Google; o modo padrão do Docs não precisa dele
// Uso: npm run package:store
import { execFileSync } from 'node:child_process';
import { cp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = resolve(root, 'dist');
const staging = resolve(root, 'store/build/staging');
const manifest = JSON.parse(await readFile(resolve(dist, 'manifest.json'), 'utf8'));

if (manifest.oauth2) throw new Error('A build da loja não pode conter oauth2. Rode "npm run build" sem GOOGLE_OAUTH_CLIENT_ID.');
delete manifest.oauth2;
manifest.optional_permissions = (manifest.optional_permissions ?? []).filter((permission) => permission !== 'identity');
if (!manifest.optional_permissions.length) delete manifest.optional_permissions;
for (const forbidden of ['debugger', 'cookies', 'clipboardRead', 'webRequest', 'tabs']) {
  if (manifest.permissions.includes(forbidden)) throw new Error(`Permissão inesperada na build da loja: ${forbidden}`);
}

await rm(resolve(root, 'store/build'), { recursive: true, force: true });
await mkdir(staging, { recursive: true });
await cp(dist, staging, { recursive: true, filter: (source) => !source.endsWith('.map') });
await writeFile(resolve(staging, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);

const zipName = `escrita-ia-${manifest.version}.zip`;
const zipPath = resolve(root, 'store/build', zipName);
// tar (bsdtar) do Windows 10+ e do macOS gera zip com -a; manifest.json fica na raiz do pacote.
const tarBinary = process.platform === 'win32' ? resolve(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
const entries = await readdir(staging);
execFileSync(tarBinary, ['-a', '-c', '-f', zipPath, '-C', staging, ...entries], { stdio: 'inherit' });

let files = 0;
let bytes = 0;
async function walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) await walk(full);
    else { files += 1; bytes += (await stat(full)).size; }
  }
}
await walk(staging);
const zipSize = (await stat(zipPath)).size;
console.log(`Pacote da loja: ${relative(root, zipPath)} (${(zipSize / 1024 / 1024).toFixed(2)} MB; ${files} arquivos, ${(bytes / 1024 / 1024).toFixed(2)} MB descompactados)`);
console.log(`Versão ${manifest.version} · permissões: ${manifest.permissions.join(', ')}`);
