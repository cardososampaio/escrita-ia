// E2E com a extensão REAL carregada no Chromium do Playwright (o Chrome com marca não aceita --load-extension).
// Cobre: editor comum (textarea) e um Google Docs simulado com o comportamento medido no Docs real.
// Requer: npx playwright-core install chromium (uma vez).
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { strict as assert } from 'node:assert';
import { chromium } from 'playwright-core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const extensionPath = resolve(root, 'dist-test');
const editorFixture = await readFile(resolve(root, 'tests/fixtures/editor.html'));
const docsFixture = await readFile(resolve(root, 'tests/fixtures/fake-docs.html'));
const server = createServer((_request, response) => {
  response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  response.end(editorFixture);
});
await new Promise((resolveListen, reject) => {
  server.once('error', reject);
  server.listen(43119, '127.0.0.1', resolveListen);
});

const results = [];
const pass = (test, detail = {}) => {
  results.push({ test, result: 'PASS', ...detail });
  console.log(`PASS ${test}`);
};

const profile = await mkdtemp(join(process.env.TMPDIR || tmpdir(), 'extension-e2e-'));
let context;
try {
  context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    headless: process.env.HEADED ? false : true,
    viewport: { width: 1280, height: 900 },
    args: [
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-sync'
    ]
  });
  let [worker] = context.serviceWorkers();
  if (!worker) worker = await context.waitForEvent('serviceworker', { timeout: 15_000 });
  const extensionId = new URL(worker.url()).host;
  await worker.evaluate(() => chrome.storage.local.set({ providerConfig: { type: 'fake', baseUrl: '', model: 'demo', presetId: 'fake' } }));
  pass('extension-loaded', { extensionId });

  // Na instalação a extensão abre as opções (onboarding); confirma isso e usa uma aba própria para o teste.
  const isOptions = (candidate) => candidate.url().endsWith('/options.html');
  let onboarding;
  for (let waited = 0; !onboarding && waited < 10_000; waited += 100) {
    onboarding = context.pages().find(isOptions);
    if (!onboarding) await new Promise((resolveWait) => setTimeout(resolveWait, 100));
  }
  assert(onboarding, 'A página de opções não abriu na instalação.');
  await onboarding.waitForLoadState();
  pass('onboarding-opens-options');
  const page = await context.newPage();
  const shadowStatus = () => page.evaluate(() => document.querySelector('#academic-writing-assistant-root')?.shadowRoot?.querySelector('.result .status')?.textContent ?? '');

  // ---------- Editor comum ----------
  await page.goto('http://127.0.0.1:43119/editor.html');
  await page.waitForFunction(() => !!document.querySelector('#academic-writing-assistant-root'));
  const selectDraft = () => page.locator('#draft').evaluate((field) => {
    field.value = 'A [original] Z';
    field.focus();
    field.setSelectionRange(3, 11);
    field.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  });
  await selectDraft();
  await page.getByRole('button', { name: 'Revisar com IA' }).click();
  const dialog = page.getByRole('dialog', { name: 'Assistente de escrita' });
  await dialog.waitFor();
  await dialog.getByText('Demonstração').first().waitFor();
  await dialog.getByRole('button', { name: 'Corrigir gramática' }).click();
  await page.waitForFunction(() => document.querySelector('#academic-writing-assistant-root')?.shadowRoot?.querySelector('.output')?.textContent?.includes('[DEMONSTRAÇÃO — SEM IA]'));
  await page.waitForFunction(() => !document.querySelector('#academic-writing-assistant-root')?.shadowRoot?.querySelector('.apply')?.disabled);
  const outputText = await page.evaluate(() => document.querySelector('#academic-writing-assistant-root')?.shadowRoot?.querySelector('.output')?.textContent ?? '');
  assert(!outputText.includes('<revisao>'), `As marcas de saída vazaram para a interface: ${outputText}`);
  await dialog.getByRole('button', { name: 'Substituir no documento' }).click();
  const applied = await page.locator('#draft').inputValue();
  assert.equal(applied, 'A [[DEMONSTRAÇÃO — SEM IA]\noriginal] Z', `Substituição inesperada: ${JSON.stringify(applied)}`);
  await page.locator('#draft').press('Control+z');
  assert.equal(await page.locator('#draft').inputValue(), 'A [original] Z', 'Ctrl+Z não restaurou o textarea.');
  pass('textarea-generate-apply-undo');

  await selectDraft();
  await page.getByRole('button', { name: 'Revisar com IA' }).click();
  await dialog.getByRole('button', { name: 'Corrigir gramática' }).click();
  await page.waitForFunction(() => !document.querySelector('#academic-writing-assistant-root')?.shadowRoot?.querySelector('.apply')?.disabled);
  assert.match(await shadowStatus(), /Pronto em \d+,\d s/, 'O painel não informou o tempo da resposta.');
  await dialog.getByRole('button', { name: 'Colar abaixo' }).click();
  const below = await page.locator('#draft').inputValue();
  assert.equal(below, 'A [original\n[DEMONSTRAÇÃO — SEM IA]\noriginal\n] Z', `Colar abaixo inesperado: ${JSON.stringify(below)}`);
  await page.locator('#draft').press('Control+z');
  assert.equal(await page.locator('#draft').inputValue(), 'A [original] Z', 'Ctrl+Z não desfez o Colar abaixo.');
  pass('textarea-paste-below-undo');

  await selectDraft();
  await page.getByRole('button', { name: 'Revisar com IA' }).click();
  await dialog.getByRole('button', { name: 'Corrigir gramática' }).click();
  await page.waitForFunction(() => !document.querySelector('#academic-writing-assistant-root')?.shadowRoot?.querySelector('.apply')?.disabled);
  await page.locator('#draft').evaluate((field) => { field.value = 'A [alterado] Z'; });
  await dialog.getByRole('button', { name: 'Substituir no documento' }).click();
  assert.equal(await page.locator('#draft').inputValue(), 'A [alterado] Z', 'Uma seleção obsoleta alterou o editor.');
  assert.match(await shadowStatus(), /seleção mudou|ambiguidade/i);
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  pass('textarea-stale-selection-refused');

  await selectDraft();
  await page.getByRole('button', { name: 'Revisar com IA' }).click();
  await dialog.getByRole('textbox', { name: 'Instrução livre' }).fill('Deixe mais direto');
  await dialog.getByRole('button', { name: 'Enviar' }).click();
  await page.waitForFunction(() => document.querySelector('#academic-writing-assistant-root')?.shadowRoot?.querySelector('.output')?.textContent?.includes('[DEMONSTRAÇÃO — SEM IA]'));
  await dialog.getByRole('button', { name: 'Fechar' }).click();
  pass('custom-instruction-generates');

  // ---------- Google Docs simulado ----------
  await context.route('https://docs.google.com/document/d/fake/edit', (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: docsFixture }));
  await page.goto('https://docs.google.com/document/d/fake/edit');
  await page.waitForFunction(() => !!document.querySelector('#academic-writing-assistant-root'));
  await page.waitForTimeout(800);
  assert.equal(await page.getByRole('button', { name: 'Escrita IA' }).count(), 0, 'O botão fixo deveria estar desligado por padrão.');
  pass('docs-idle-launcher-off-by-default');
  await worker.evaluate(() => chrome.storage.local.set({ showIdleLauncher: true }));
  await page.reload();
  await page.waitForFunction(() => !!document.querySelector('#academic-writing-assistant-root'));
  await page.getByRole('button', { name: 'Escrita IA' }).waitFor();
  await page.evaluate(() => window.__fakeDocs.select(2, 13));
  const launcher = page.getByRole('button', { name: 'Revisar com IA' });
  await launcher.waitFor();
  await page.screenshot({ path: resolve(root, 'test-results/docs-launcher.png') });
  await launcher.click();
  await dialog.waitFor();
  const original = await page.evaluate(() => document.querySelector('#academic-writing-assistant-root')?.shadowRoot?.querySelector('.original-text')?.textContent);
  assert.equal(original, 'comparação ', `Leitura da seleção do Docs incorreta (mundo isolado → página): ${JSON.stringify(original)}`);
  await dialog.getByRole('button', { name: 'Corrigir gramática' }).click();
  await page.waitForFunction(() => !document.querySelector('#academic-writing-assistant-root')?.shadowRoot?.querySelector('.apply')?.disabled);
  await page.screenshot({ path: resolve(root, 'test-results/docs-panel.png') });
  await dialog.getByRole('tab', { name: 'Diferenças' }).click();
  await page.screenshot({ path: resolve(root, 'test-results/docs-panel-diff.png') });
  await dialog.getByRole('button', { name: 'Substituir no documento' }).click();
  await page.getByText('Aplicado no Google Docs').waitFor({ timeout: 5_000 });
  const docsText = await page.evaluate(() => window.__fakeDocs.text());
  assert(docsText.startsWith('A [DEMONSTRAÇÃO — SEM IA]\ncomparação com a cúpula'), `Texto do Docs inesperado: ${JSON.stringify(docsText)}`);
  const pasted = await page.evaluate(() => window.__fakeDocs.state.pastes.at(-1));
  assert(pasted.html.includes('<br>') && pasted.plain.endsWith(' '), `Colagem sem HTML/espaços: ${JSON.stringify(pasted)}`);
  await page.keyboard.press('Control+z');
  await page.waitForFunction(() => window.__fakeDocs.text().startsWith('A comparação com'));
  pass('docs-read-apply-undo', { docsText: docsText.slice(0, 60) });

  await page.evaluate(() => window.__fakeDocs.select(2, 13));
  await launcher.click();
  await dialog.getByRole('button', { name: 'Corrigir gramática' }).click();
  await page.waitForFunction(() => !document.querySelector('#academic-writing-assistant-root')?.shadowRoot?.querySelector('.apply')?.disabled);
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => document.querySelector('#academic-writing-assistant-root')?.shadowRoot?.querySelector('.apply')?.disabled === true);
  const warningText = await page.evaluate(() => document.querySelector('#academic-writing-assistant-root')?.shadowRoot?.querySelector('.warning')?.textContent ?? '');
  assert.match(warningText, /seleção mudou/i);
  assert(await page.evaluate(() => window.__fakeDocs.text().startsWith('A comparação com')), 'O documento mudou após a invalidação.');
  await dialog.getByRole('button', { name: 'Copiar' }).click();
  await page.waitForFunction(() => /Ctrl\+V|bloqueou a cópia/.test(document.querySelector('#academic-writing-assistant-root')?.shadowRoot?.querySelector('.result .status')?.textContent ?? ''));
  const copyStatus = await shadowStatus();
  assert.match(copyStatus, /Ctrl\+V/, `Cópia recusada no teste: ${copyStatus}`);
  pass('docs-invalidated-after-keystroke-copy-fallback');

  await page.evaluate(() => window.__fakeDocs.select(0, 0));
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Escrita IA' }).click();
  await dialog.getByRole('textbox', { name: 'Trecho para revisar' }).waitFor();
  await page.evaluate(() => window.__fakeDocs.select(13, 16));
  await page.waitForFunction(() => document.querySelector('#academic-writing-assistant-root')?.shadowRoot?.querySelector('.original-text')?.textContent === 'com');
  pass('docs-manual-mode-fills-from-selection');

  // ---------- Página de opções ----------
  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  await options.setViewportSize({ width: 1000, height: 1300 });
  await options.locator('#preset').selectOption('anthropic');
  await options.screenshot({ path: resolve(root, 'test-results/options.png'), fullPage: true });
  assert.equal(await options.locator('#base-url').inputValue(), 'https://api.anthropic.com');
  assert.equal(await options.locator('#key-fields').isVisible(), true);
  await options.locator('#preset').selectOption('ollama');
  assert.equal(await options.locator('#key-fields').isVisible(), false);
  await options.locator('#command-examples').click();
  await options.locator('#command-list').getByText('Voz ativa · revisão').waitFor();
  await options.locator('#command-label').fill('Resumo em uma frase');
  await options.locator('#command-instruction').fill('Resuma o trecho em uma frase.');
  await options.locator('#command-mode').selectOption('analysis');
  await options.getByRole('button', { name: 'Adicionar comando' }).click();
  await options.locator('#command-list').getByText('Resumo em uma frase · análise').waitFor();
  await options.close();
  pass('options-presets-and-commands');

  await page.goto('http://127.0.0.1:43119/editor.html');
  await page.waitForFunction(() => !!document.querySelector('#academic-writing-assistant-root'));
  await page.locator('#draft').evaluate((field) => { field.focus(); field.setSelectionRange(3, 11); field.dispatchEvent(new MouseEvent('mouseup', { bubbles: true })); });
  await page.getByRole('button', { name: 'Revisar com IA' }).click();
  await dialog.getByRole('tab', { name: /Analisar/ }).click();
  await dialog.getByRole('button', { name: 'Resumo em uma frase' }).click();
  await page.waitForFunction(() => document.querySelector('#academic-writing-assistant-root')?.shadowRoot?.querySelector('.output')?.textContent?.includes('[DEMONSTRAÇÃO — SEM IA]'));
  assert.equal(await page.evaluate(() => document.querySelector('#academic-writing-assistant-root')?.shadowRoot?.querySelector('.apply')?.hidden), true, 'Comando de análise não pode oferecer Substituir.');
  await page.keyboard.press('Escape');
  pass('custom-commands-in-panel');

  // ---------- ChatGPT (assinatura): bloco nas opções e captura do callback loopback, sem rede ----------
  const optionsChat = await context.newPage();
  await optionsChat.goto(`chrome-extension://${extensionId}/options.html`);
  await optionsChat.locator('#preset').selectOption('chatgpt');
  await optionsChat.getByRole('button', { name: 'Continuar com ChatGPT' }).waitFor();
  assert.equal(await optionsChat.locator('#url-fields').isVisible(), false, 'Campos de URL não deveriam aparecer para o ChatGPT.');
  assert.equal(await optionsChat.locator('#key-fields').isVisible(), false, 'ChatGPT não usa chave de API.');
  await optionsChat.close();
  await worker.evaluate(() => chrome.storage.session.set({ chatgptPendingAuth: { state: 'esperado', nonce: 'n', verifier: 'v', redirectUri: 'http://127.0.0.1:59999/callback', createdAt: Date.now() } }));
  const loginTab = await context.newPage();
  await loginTab.goto('http://127.0.0.1:59999/callback?code=x&state=adulterado&client_id=oaiapp_teste').catch(() => undefined);
  await loginTab.waitForURL(/options\.html/, { timeout: 10_000 });
  await loginTab.locator('#chatgpt-state').filter({ hasText: /não confere/ }).waitFor({ timeout: 10_000 });
  assert(!loginTab.url().includes('code=') && !loginTab.url().includes('state='), `Código ou state ficaram na URL: ${loginTab.url()}`);
  assert.equal(await worker.evaluate(async () => (await chrome.storage.session.get('chatgptPendingAuth')).chatgptPendingAuth), undefined, 'A transação de login deveria ser descartada.');
  await loginTab.close();
  pass('chatgpt-callback-captured-and-state-rejected');

  // ---------- Provedor real (opcional): OLLAMA_MODEL=nome-do-modelo ----------
  if (process.env.OLLAMA_MODEL) {
    const model = process.env.OLLAMA_MODEL;
    const options2 = await context.newPage();
    await options2.goto(`chrome-extension://${extensionId}/options.html`);
    await options2.locator('#preset').selectOption('ollama');
    await options2.locator('#list-models').click();
    await options2.locator('#status').filter({ hasText: /modelo\(s\) disponível/ }).waitFor({ timeout: 20_000 });
    const listed = await options2.locator('#model-select option').allTextContents();
    assert(listed.length > 2 && listed.includes(model), `A lista de modelos não trouxe todos os modelos: ${JSON.stringify(listed)}`);
    await options2.locator('#model-select').selectOption(model);
    await options2.getByRole('button', { name: 'Salvar' }).click();
    await options2.locator('#status').filter({ hasText: 'Salvo' }).waitFor({ timeout: 10_000 });
    await options2.close();
    pass('ollama-list-models-and-save', { model });

    await page.goto('http://127.0.0.1:43119/editor.html');
    await page.waitForFunction(() => !!document.querySelector('#academic-writing-assistant-root'));
    await page.locator('#draft').evaluate((field) => {
      field.value = 'Introdução: os dado mostra que a participação politica aumentou muito nos ultimos anos.';
      field.focus();
      field.setSelectionRange(12, field.value.length);
      field.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    });
    await page.getByRole('button', { name: 'Revisar com IA' }).click();
    await dialog.getByText('Ollama (local)').first().waitFor();
    await dialog.getByRole('button', { name: 'Corrigir gramática' }).click();
    await page.waitForFunction(() => {
      const root = document.querySelector('#academic-writing-assistant-root')?.shadowRoot;
      const status = root?.querySelector('.result .status');
      return (root && !root.querySelector('.apply')?.disabled) || status?.classList.contains('error');
    }, undefined, { timeout: 120_000 });
    const outcome = await page.evaluate(() => {
      const root = document.querySelector('#academic-writing-assistant-root')?.shadowRoot;
      return { status: root?.querySelector('.result .status')?.textContent ?? '', output: root?.querySelector('.output')?.textContent ?? '' };
    });
    assert(!/HTTP 403|recusou/.test(outcome.status), `Ollama recusou a origem da extensão: ${outcome.status}`);
    assert(outcome.output.trim() && !outcome.output.includes('DEMONSTRAÇÃO'), `Sem resposta real do modelo: ${JSON.stringify(outcome)}`);
    assert(!/<\/?(think|revisao|resposta)>/i.test(outcome.output), `Raciocínio ou marcas vazaram para o painel: ${outcome.output}`);
    await dialog.getByRole('button', { name: 'Substituir no documento' }).click();
    const final = await page.locator('#draft').inputValue();
    assert(final.startsWith('Introdução: '), `Prefixo fora da seleção mudou: ${final}`);
    await page.locator('#draft').press('Control+z');
    assert.equal(await page.locator('#draft').inputValue(), 'Introdução: os dado mostra que a participação politica aumentou muito nos ultimos anos.');
    pass('ollama-real-generation-apply-undo', { status: outcome.status, output: outcome.output.slice(0, 200), final: final.slice(0, 200) });
  }

  console.log(JSON.stringify({ e2e: 'PASS', results }, null, 2));
} catch (error) {
  console.error(JSON.stringify({ e2e: 'FAIL', results }, null, 2));
  throw error;
} finally {
  if (context) await context.close();
  await new Promise((resolveClose) => server.close(resolveClose));
  await rm(profile, { recursive: true, force: true }).catch(() => undefined);
}
