import { cp, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Build de teste: igual à estável, com acesso pré-concedido apenas ao fixture local e ao Docs
// (servido pelo Playwright a partir de tests/fixtures/fake-docs.html; não há acesso ao Docs real nos testes).
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = resolve(root, 'dist');
const testDist = resolve(root, 'dist-test');
await rm(testDist, { recursive: true, force: true });
await cp(dist, testDist, { recursive: true });
const manifest = JSON.parse(await readFile(resolve(testDist, 'manifest.json'), 'utf8'));
manifest.host_permissions = ['http://127.0.0.1:43119/*', 'https://docs.google.com/document/*', 'http://127.0.0.1:11434/*', 'http://127.0.0.1/*'];
manifest.content_scripts = [{ matches: ['http://127.0.0.1:43119/*', 'https://docs.google.com/document/*'], js: ['content.js'], run_at: 'document_idle' }];  // substitui a entrada do Docs da build estável
await writeFile(resolve(testDist, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log(`Manifest de teste criado em ${testDist}.`);
