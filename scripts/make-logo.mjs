// Gera os ícones "Pena e brilho" (design.md v2.0) a partir de src/ui/logo.ts:
// SVGs por variante e PNGs 16/32/48/128 (+ ícone da loja e 256/512/1024), renderizados no Chromium.
// Uso: node scripts/make-logo.mjs   (requer npx playwright-core install chromium)
import { build } from 'esbuild';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(root, '.cache/logo.mjs');
await build({ entryPoints: [resolve(root, 'src/ui/logo.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'warning' });
const { logoSvgMarkup, variantForSize } = await import(pathToFileURL(out).href);

const iconsDir = resolve(root, 'icons');
await mkdir(iconsDir, { recursive: true });
for (const variant of ['full', 'compact', 'minimal']) {
  await writeFile(resolve(iconsDir, `escrita-ia-logo-${variant}.svg`), `${logoSvgMarkup(variant, 96)}\n`);
}

const browser = await chromium.launch({ channel: 'chromium' });
const page = await browser.newPage({ deviceScaleFactor: 1 });
async function render(size, file, { artSize = size, variant = variantForSize(artSize) } = {}) {
  const pad = (size - artSize) / 2;
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0;background:transparent"><div style="width:${size}px;height:${size}px;display:grid;place-items:center">${logoSvgMarkup(variant, artSize)}</div></body></html>`);
  await page.screenshot({ path: resolve(iconsDir, file), omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
  void pad;
}
for (const size of [16, 32, 48, 128, 256, 512, 1024]) await render(size, `escrita-ia-logo-${size}.png`);
await render(128, 'escrita-ia-icone-loja-128.png', { artSize: 96 });
await browser.close();
console.log('ícones gerados em', iconsDir);
