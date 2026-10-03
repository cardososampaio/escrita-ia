// Fluxo completo com a extensão real (dist) num Google Doc REAL e descartável, com o provedor de
// demonstração: seleciona, gera, aplica (substituir ou colar abaixo), fotografa e desfaz com Ctrl+Z.
// Uso: DOC_URL=... MODE=below|replace node scripts/real-docs-flow.mjs
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const extensionPath = resolve(root, process.env.EXT_DIR ?? 'dist');
const url = process.env.DOC_URL;
const mode = process.env.MODE ?? 'below';
if (!url) throw new Error('Defina DOC_URL.');
const profile = await mkdtemp(join(tmpdir(), 'docs-flow-'));
const context = await chromium.launchPersistentContext(profile, {
  channel: 'chromium',
  headless: !process.env.HEADED,
  viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`, '--no-first-run']
});
const shot = (page, name) => page.screenshot({ path: resolve(root, `test-results/real-docs-${name}.png`) });
try {
  let [worker] = context.serviceWorkers();
  if (!worker) worker = await context.waitForEvent('serviceworker');
  await worker.evaluate(() => chrome.storage.local.set({ providerConfig: { type: 'fake', baseUrl: '', model: 'demo', presetId: 'fake' } }));
  const page = await context.newPage();
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(8000);
  // Clique duplo seguido de shift+clique: seleciona "A comparação com a cúpula do Rio" no 2º parágrafo.
  const start = { x: Number(process.env.X1 ?? 398), y: Number(process.env.Y1 ?? 497) };
  const end = { x: Number(process.env.X2 ?? 618), y: Number(process.env.Y2 ?? 497) };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(800);
  const launcher = page.getByRole('button', { name: 'Revisar com IA' });
  await launcher.waitFor({ timeout: 5000 });
  await launcher.click();
  const dialog = page.getByRole('dialog', { name: 'Assistente de escrita' });
  await dialog.waitFor();
  const original = await page.evaluate(() => document.querySelector('#academic-writing-assistant-root')?.shadowRoot?.querySelector('.original-text')?.textContent);
  console.log('ORIGINAL', JSON.stringify(original));
  await dialog.getByRole('button', { name: 'Corrigir gramática' }).click();
  await page.waitForFunction(() => !document.querySelector('#academic-writing-assistant-root')?.shadowRoot?.querySelector('.apply')?.disabled, undefined, { timeout: 20000 });
  await shot(page, `${mode}-panel`);
  await dialog.getByRole('button', { name: mode === 'below' ? 'Colar abaixo' : 'Substituir no Docs' }).click();
  await page.getByText(mode === 'below' ? 'Sugestão colada abaixo' : 'Aplicado no Google Docs').waitFor({ timeout: 8000 });
  await page.waitForTimeout(800);
  await shot(page, `${mode}-applied`);
  console.log('APLICADO');
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(1500);
  await shot(page, `${mode}-undone`);
  console.log('DESFEITO');
} finally {
  await context.close();
  await rm(profile, { recursive: true, force: true }).catch(() => undefined);
}
