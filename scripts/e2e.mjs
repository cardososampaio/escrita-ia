import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { strict as assert } from 'node:assert';
import { chromium } from 'playwright-core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const fixture = await readFile(resolve(root, 'tests/fixtures/editor.html'));
const bundledContentScript = resolve(root, 'dist/content.js');
const server = createServer((_request, response) => {
  response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  response.end(fixture);
});
await new Promise((resolveListen, reject) => {
  server.once('error', reject);
  server.listen(43119, '127.0.0.1', resolveListen);
});

const scratchBase = process.env.TMPDIR || resolve(root, '.cache');
const profile = await mkdtemp(join(scratchBase, 'extension-e2e-'));
const chromePath = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
let context;
try {
  context = await chromium.launchPersistentContext(profile, {
    executablePath: chromePath,
    headless: true,
    viewport: { width: 1280, height: 900 },
    args: ['--no-first-run', '--no-default-browser-check', '--disable-sync', '--disable-background-networking']
  });
  await context.addInitScript(() => {
    const runtime = {
      getManifest: () => ({ permissions: [] }),
      onMessage: { addListener: () => undefined },
      connect: () => {
        const messageListeners = [];
        const disconnectListeners = [];
        return {
          onMessage: { addListener: (listener) => messageListeners.push(listener) },
          onDisconnect: { addListener: (listener) => disconnectListeners.push(listener) },
          postMessage: (message) => {
            const source = typeof message?.input?.text === 'string' ? message.input.text : '';
            const response = `[DEMONSTRAÇÃO — SEM IA]\n${source}`;
            setTimeout(() => messageListeners.forEach((listener) => listener({ type: 'token', token: response })), 5);
            setTimeout(() => messageListeners.forEach((listener) => listener({ type: 'done', text: response })), 10);
          },
          disconnect: () => disconnectListeners.forEach((listener) => listener())
        };
      },
      sendMessage: async (message) => {
        if (message?.type === 'CAPTURE_GOOGLE_DOCS') {
          window.__lastDocsCapture = message;
          return {
            ok: true,
            title: 'Disposable fixture document',
            capturedRange: { startIndex: 1, endIndex: 1 + message.selectedText.length, tabId: 'tab-fixture', revisionId: 'rev-fixture' }
          };
        }
        return { ok: false, error: 'Unexpected fixture message.' };
      }
    };
    const chromeObject = window.chrome || {};
    Object.defineProperty(chromeObject, 'runtime', { configurable: true, value: runtime });
    if (!window.chrome) Object.defineProperty(window, 'chrome', { configurable: true, value: chromeObject });
  });

  const page = context.pages()[0] ?? await context.newPage();
  await page.goto('http://127.0.0.1:43119/editor.html');
  await page.addScriptTag({ path: bundledContentScript });
  await page.evaluate(() => {
    const field = document.querySelector('#draft');
    if (!(field instanceof HTMLTextAreaElement)) throw new Error('Fixture textarea not found.');
    field.focus();
    field.setSelectionRange(3, 11);
    document.dispatchEvent(new Event('selectionchange'));
  });
  await page.waitForFunction(() => {
    const host = document.querySelector('#academic-writing-assistant-root');
    return !!host?.shadowRoot?.querySelector('.toolbar:not([hidden])');
  }, undefined, { timeout: 10_000 });

  await page.getByRole('button', { name: 'Revisar com IA' }).click();
  await page.waitForFunction(() => !!document.querySelector('#academic-writing-assistant-root')?.shadowRoot?.querySelector('.panel'));
  const initialFocus = await page.evaluate(() => {
    const root = document.querySelector('#academic-writing-assistant-root')?.shadowRoot;
    return root?.activeElement?.getAttribute('aria-label') ?? root?.activeElement?.textContent?.trim();
  });
  assert.equal(initialFocus, 'Fechar', `Foco inicial do diálogo incorreto: ${initialFocus}`);
  await page.keyboard.press('Shift+Tab');
  const wrappedBackward = await page.evaluate(() => document.querySelector('#academic-writing-assistant-root')?.shadowRoot?.activeElement?.textContent?.trim());
  assert.equal(wrappedBackward, 'Cancelar', `Shift+Tab escapou do diálogo: ${wrappedBackward}`);
  await page.keyboard.press('Tab');
  const wrappedForward = await page.evaluate(() => document.querySelector('#academic-writing-assistant-root')?.shadowRoot?.activeElement?.getAttribute('aria-label'));
  assert.equal(wrappedForward, 'Fechar', `Tab não retornou ao início do diálogo: ${wrappedForward}`);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('#academic-writing-assistant-root')?.shadowRoot?.querySelector('.panel'));
  const restoredFocus = await page.evaluate(() => {
    const root = document.querySelector('#academic-writing-assistant-root')?.shadowRoot;
    return {
      activeText: root?.activeElement?.textContent?.trim() ?? null,
      toolbarHidden: root?.querySelector<HTMLElement>('.toolbar')?.hidden ?? null
    };
  });
  assert.equal(restoredFocus.activeText, 'Revisar com IA', `O foco não voltou ao acionador: ${JSON.stringify(restoredFocus)}`);
  assert.equal(restoredFocus.toolbarHidden, false, `O acionador desapareceu após fechar o diálogo: ${JSON.stringify(restoredFocus)}`);

  await page.getByRole('button', { name: 'Revisar com IA' }).click();
  await page.getByRole('button', { name: 'Corrigir gramática' }).click();
  await page.waitForFunction(() => {
    const host = document.querySelector('#academic-writing-assistant-root');
    return !!host?.shadowRoot?.querySelector('.suggestion')?.textContent?.includes('[DEMONSTRAÇÃO — SEM IA]');
  }, undefined, { timeout: 15_000 });
  await page.locator('#draft').evaluate((field) => { field.value = 'A [alterado] Z'; });
  await page.getByRole('button', { name: 'Aplicar ao editor' }).click();
  const afterRejectedApply = await page.locator('#draft').inputValue();
  assert.equal(afterRejectedApply, 'A [alterado] Z', `Uma seleção obsoleta alterou o editor: ${afterRejectedApply}`);
  const rejectedStatus = await page.evaluate(() => document.querySelector('#academic-writing-assistant-root')?.shadowRoot?.querySelector('.status')?.textContent ?? '');
  assert.match(rejectedStatus, /seleção mudou|âncoras/i, `A interface não explicou a recusa: ${rejectedStatus}`);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('#academic-writing-assistant-root')?.shadowRoot?.querySelector('.panel'));
  await page.locator('#draft').evaluate((field) => {
    field.value = 'A [original] Z';
    field.focus();
    field.setSelectionRange(3, 11);
    document.dispatchEvent(new Event('selectionchange'));
  });
  await page.getByRole('button', { name: 'Revisar com IA' }).click();
  await page.getByRole('button', { name: 'Corrigir gramática' }).click();
  await page.waitForFunction(() => document.querySelector('#academic-writing-assistant-root')?.shadowRoot?.querySelector('.suggestion')?.textContent?.includes('[DEMONSTRAÇÃO — SEM IA]'));
  await page.getByRole('button', { name: 'Aplicar ao editor' }).click();

  const afterApply = await page.locator('#draft').inputValue();
  assert(afterApply.startsWith('A ['), `Prefixo fora da seleção mudou: ${afterApply}`);
  assert(afterApply.endsWith('] Z'), `Sufixo fora da seleção mudou: ${afterApply}`);
  assert(afterApply.includes('[DEMONSTRAÇÃO — SEM IA]'), `A sugestão não foi aplicada: ${afterApply}`);

  await page.locator('#draft').press('Control+z');
  const afterUndo = await page.locator('#draft').inputValue();
  assert.equal(afterUndo, 'A [original] Z', `Undo não restaurou o texto inicial: ${afterUndo}`);
  console.log(JSON.stringify({ test: 'content-script-selection-preview-apply-undo', result: 'PASS', afterApply, afterUndo }, null, 2));

  await context.route('https://docs.google.com/document/d/doc-123/edit', (route) => route.fulfill({
    status: 200,
    contentType: 'text/html; charset=utf-8',
    body: fixture.toString()
  }));
  await page.goto('https://docs.google.com/document/d/doc-123/edit');
  await page.addScriptTag({ path: bundledContentScript });
  await page.waitForFunction(() => !!document.querySelector('#academic-writing-assistant-root')?.shadowRoot?.querySelector('.toolbar:not([hidden])'));
  await page.getByRole('button', { name: 'Revisar seleção do Docs' }).click();
  const docsInput = page.getByRole('textbox', { name: 'Trecho selecionado no Google Docs' });
  await docsInput.fill('seleção colada pelo usuário');
  await page.getByRole('button', { name: 'Localizar seleção única no documento' }).click();
  await page.waitForFunction(() => window.__lastDocsCapture?.type === 'CAPTURE_GOOGLE_DOCS');
  const capturedDocsText = await page.evaluate(() => window.__lastDocsCapture?.selectedText ?? null);
  assert.equal(capturedDocsText, 'seleção colada pelo usuário', `O fluxo Docs ignorou o texto colado: ${capturedDocsText}`);
  console.log(JSON.stringify({ test: 'google-docs-manual-selection-import', result: 'PASS', capturedDocsText }, null, 2));
} finally {
  if (context) await context.close();
  await new Promise((resolveClose) => server.close(resolveClose));
  await rm(profile, { recursive: true, force: true });
}
