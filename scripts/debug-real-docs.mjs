// Diagnóstico: carrega a extensão real (dist-test) num Google Doc REAL e descartável.
// Uso: DOC_URL="https://docs.google.com/document/d/.../edit" node scripts/debug-real-docs.mjs
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const extensionPath = resolve(root, process.env.EXT_DIR ?? 'dist-test');
const url = process.env.DOC_URL;
if (!url) throw new Error('Defina DOC_URL.');
const profile = await mkdtemp(join(tmpdir(), 'docs-debug-'));
const context = await chromium.launchPersistentContext(profile, {
  channel: 'chromium',
  headless: !process.env.HEADED,
  viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`, '--no-first-run']
});
try {
  let [worker] = context.serviceWorkers();
  if (!worker) worker = await context.waitForEvent('serviceworker');
  await worker.evaluate(() => chrome.storage.local.set({ providerConfig: { type: 'fake', baseUrl: '', model: 'demo', presetId: 'fake' } }));
  const page = await context.newPage();
  const logs = [];
  page.on('console', (message) => logs.push(`${message.type()}: ${message.text()}`));
  page.on('pageerror', (error) => logs.push(`pageerror: ${error.message}`));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(8000);
  const state = await page.evaluate(() => ({
    host: Boolean(document.querySelector('#academic-writing-assistant-root')),
    iframe: Boolean(document.querySelector('iframe.docs-texteventtarget-iframe')),
    buttons: [...(document.querySelector('#academic-writing-assistant-root')?.shadowRoot?.querySelectorAll('button') ?? [])].map((b) => ({ text: b.textContent, hidden: b.hidden, rect: b.getBoundingClientRect().toJSON() }))
  }));
  console.log('ESTADO INICIAL', JSON.stringify(state));
  const paragraph = page.locator('.kix-canvas-tile-content').first();
  const box = await paragraph.boundingBox();
  console.log('tile', JSON.stringify(box));
  if (box) {
    const y = box.y + Math.min(260, box.height / 3);
    await page.mouse.move(box.x + 120, y);
    await page.mouse.down();
    await page.mouse.move(box.x + 420, y, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(1200);
  }
  const after = await page.evaluate(() => ({
    buttons: [...(document.querySelector('#academic-writing-assistant-root')?.shadowRoot?.querySelectorAll('button') ?? [])].map((b) => ({ text: b.textContent, hidden: b.hidden, rect: b.getBoundingClientRect().toJSON() }))
  }));
  console.log('APÓS SELEÇÃO', JSON.stringify(after));
  await page.screenshot({ path: resolve(root, 'test-results/real-docs-debug.png') });
  console.log('LOGS', JSON.stringify(logs.filter((line) => /Escrita|error|Error|academic/i.test(line)).slice(0, 20), null, 1));
} finally {
  await context.close();
  await rm(profile, { recursive: true, force: true }).catch(() => undefined);
}
