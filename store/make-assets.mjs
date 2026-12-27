// Gera as imagens da Chrome Web Store em store/assets/ usando a extensão REAL (dist-test).
// Um servidor local imita um provedor compatível com OpenAI para que as capturas mostrem
// revisões realistas (nenhum provedor real é chamado).
// Uso: npm run store:assets   (requer npx playwright-core install chromium)
import { createServer } from 'node:http';
import { copyFile, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(root, 'store/assets');
await mkdir(out, { recursive: true });

const ORIGINAL = 'As plataformas digitais de participação, que vêm sendo adotadas de forma crescente por governos locais no Brasil, apresentam uma capacidade bastante relevante de ampliar a inclusão de cidadãos nos processos decisórios. No entanto, é importante destacar que a literatura tem apontado que, em muitos casos, essas iniciativas acabam reproduzindo desigualdades já existentes, uma vez que os participantes tendem a ser mais escolarizados e mais conectados do que a média da população.';
const REVISED = 'As plataformas digitais de participação, cada vez mais adotadas por governos locais no Brasil, podem ampliar a inclusão de cidadãos nos processos decisórios. A literatura mostra, porém, que muitas vezes essas iniciativas reproduzem desigualdades já existentes, pois os participantes tendem a ser mais escolarizados e conectados que a média da população.';
const ANALYSIS = 'Tese: plataformas digitais ampliam a inclusão, mas podem reproduzir desigualdades.\n\n1. Evidência: a afirmação sobre a literatura não traz citação; indique os estudos.\n2. Inferência: "capacidade de ampliar a inclusão" é apresentada como dada; explicite o mecanismo.\n3. Alternativa plausível: a baixa participação de grupos vulneráveis pode decorrer do desenho institucional, não só da escolaridade.\n4. Prioridade de revisão: separar o potencial das plataformas dos resultados observados.';
const DOC_TEXT = `Participação digital e desigualdade\n\n${ORIGINAL} A efetividade dessas ferramentas depende menos da tecnologia em si e mais do desenho institucional, que define quem participa, sobre o que se delibera e de que maneira as contribuições são incorporadas às decisões.\n\nNesse sentido, este artigo analisa três experiências municipais de orçamento participativo digital, comparando seus mecanismos de inscrição, deliberação e prestação de contas.`;

// ---------- Provedor simulado ----------
const server = createServer((request, response) => {
  if (request.url?.endsWith('/models')) {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ data: [{ id: 'gpt-5-mini' }] }));
    return;
  }
  let body = '';
  request.on('data', (chunk) => { body += chunk; });
  request.on('end', () => {
    const analysis = body.includes('<resposta>');
    const text = analysis ? `<resposta>${ANALYSIS}</resposta>` : `<revisao>${REVISED}</revisao>`;
    response.writeHead(200, { 'content-type': 'text/event-stream' });
    for (const piece of text.match(/.{1,24}/gs)) response.write(`data: ${JSON.stringify({ choices: [{ delta: { content: piece } }] })}\n\n`);
    response.end('data: [DONE]\n\n');
  });
});
await new Promise((ready) => server.listen(43177, '127.0.0.1', ready));

// ---------- Documento ----------
const fixture = (await readFile(resolve(root, 'tests/fixtures/fake-docs.html'), 'utf8'))
  .replace(/model: '[^']*'/, `model: ${JSON.stringify(DOC_TEXT)}`)
  .replace('<title>Documento de teste - Google Docs</title>', '<title>Artigo - documento</title>');
const docStyle = `
  body { margin: 0; background: #F1F3F4; font: 16px/1.6 'Times New Roman', Georgia, serif; }
  #page { width: 760px; min-height: 980px; margin: 28px auto; padding: 72px 84px; background: #fff; border: 0;
    box-shadow: 0 1px 3px rgba(60,64,67,.3), 0 4px 8px rgba(60,64,67,.15); white-space: pre-wrap; color: #202124; font-size: 16.5px; line-height: 1.7; }
  mark { background: #C6DAFC; color: inherit; }`;

const extension = resolve(root, 'dist-test');
const context = await chromium.launchPersistentContext(await mkdtemp(join(tmpdir(), 'store-assets-')), {
  channel: 'chromium', viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1,
  args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`, '--no-first-run']
});
try {
  let [worker] = context.serviceWorkers();
  if (!worker) worker = await context.waitForEvent('serviceworker');
  const extensionId = new URL(worker.url()).host;
  await worker.evaluate(async () => {
    await chrome.storage.local.set({ providerConfig: { type: 'openai-compatible', baseUrl: 'http://127.0.0.1:43177/v1', model: 'gpt-5-mini', presetId: 'openai', fastMode: true } });
    await chrome.storage.session.set({ providerApiKey: 'demo' });
  });
  await context.route('https://docs.google.com/document/d/loja/edit', (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: fixture }));

  const openDoc = async (scheme = 'light') => {
    const page = await context.newPage();
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('https://docs.google.com/document/d/loja/edit');
    await page.addStyleTag({ content: docStyle });
    await page.waitForFunction(() => !!document.querySelector('#academic-writing-assistant-root'));
    const start = DOC_TEXT.indexOf(ORIGINAL);
    await page.evaluate(([from, to]) => window.__fakeDocs.select(from, to), [start, start + ORIGINAL.length]);
    // posiciona o ícone acima do início da seleção, como no Docs real
    const mark = await page.locator('mark').boundingBox();
    await page.mouse.move(mark.x + 4, mark.y + 10);
    await page.mouse.down();
    await page.mouse.up();
    await page.evaluate(([from, to]) => window.__fakeDocs.select(from, to), [start, start + ORIGINAL.length]);
    await page.waitForTimeout(500);
    return page;
  };
  const shot = (page, name) => page.screenshot({ path: resolve(out, name) });
  const dialog = (page) => page.getByRole('dialog', { name: 'Assistente de escrita' });

  // 1. Seleção + ícone
  let page = await openDoc();
  await page.getByRole('button', { name: 'Revisar com IA' }).waitFor();
  await page.waitForTimeout(400);
  await shot(page, 'screenshot-1-selecionar.png');
  // 2. Painel: ações de revisão
  await page.getByRole('button', { name: 'Revisar com IA' }).click();
  await dialog(page).waitFor();
  await page.waitForTimeout(700);
  await shot(page, 'screenshot-2-acoes.png');
  // 3. Resultado com diferenças
  await dialog(page).getByRole('button', { name: /Melhorar clareza/ }).click();
  await page.waitForFunction(() => !document.querySelector('#academic-writing-assistant-root').shadowRoot.querySelector('.apply').disabled);
  await page.waitForTimeout(500);
  // O provedor é simulado: o tempo de resposta medido aqui não vale como desempenho anunciado.
  await page.evaluate(() => { document.querySelector('#academic-writing-assistant-root').shadowRoot.querySelector('.result .status').textContent = 'Revise as diferenças antes de substituir.'; });
  await shot(page, 'screenshot-3-diferencas.png');
  await page.close();

  // 4. Análise crítica (tema escuro)
  page = await openDoc('dark');
  await page.getByRole('button', { name: 'Revisar com IA' }).click();
  await dialog(page).getByRole('tab', { name: /Analisar/ }).click();
  await dialog(page).getByRole('button', { name: /Argumentação/ }).click();
  await page.waitForFunction(() => /Pronto/.test(document.querySelector('#academic-writing-assistant-root').shadowRoot.querySelector('.result .status').textContent));
  await page.waitForTimeout(500);
  await page.evaluate(() => { document.querySelector('#academic-writing-assistant-root').shadowRoot.querySelector('.result .status').textContent = 'Análise pronta. O documento não foi alterado.'; });
  await shot(page, 'screenshot-4-analise.png');
  await page.close();

  // 5. Opções: provedores (sua chave, ChatGPT ou modelo local)
  await worker.evaluate(() => chrome.storage.session.remove('providerApiKey'));
  page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/options.html`);
  await page.locator('#preset').selectOption('openrouter');
  await page.waitForTimeout(600);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, 'screenshot-5-provedores.png');
  await page.close();

  // ---------- Imagens promocionais (sem texto longo, legíveis pela metade do tamanho) ----------
  const fontsCss = (await readFile(resolve(root, 'fonts.css'), 'utf8')).replaceAll("url('fonts/", `url('${pathToFileURL(resolve(root, 'dist/fonts')).href}/`);
  const logoSvg = await readFile(resolve(root, 'icons/escrita-ia-logo-full.svg'), 'utf8');
  const promo = await context.newPage();
  const tile = async (width, height, logoSize, titleSize, tagline, file) => {
    await promo.setViewportSize({ width, height });
    await promo.setContent(`<html><head><style>${fontsCss}
      body{margin:0;width:${width}px;height:${height}px;display:flex;align-items:center;justify-content:center;gap:${Math.round(logoSize * 0.28)}px;background:#F8F5EF;font-family:'EI Sans',sans-serif}
      .logo svg{width:${logoSize}px;height:${logoSize}px;border-radius:${Math.round(logoSize * 0.27)}px;box-shadow:0 18px 40px -18px rgba(45,74,124,.55)}
      h1{margin:0;font:600 ${titleSize}px/1 'EI Serif',Georgia,serif;letter-spacing:-.01em;color:#1E1C19}
      p{margin:${Math.round(titleSize * 0.28)}px 0 0;font-size:${Math.round(titleSize * 0.36)}px;color:#4A453E}
    </style></head><body><div class="logo">${logoSvg}</div><div><h1>Escrita Acadêmica<br>com IA</h1>${tagline ? `<p>${tagline}</p>` : ''}</div></body></html>`);
    await promo.waitForTimeout(400);
    await promo.screenshot({ path: resolve(out, file) });
  };
  await tile(440, 280, 92, 29, 'Você revisa antes de aplicar', 'promo-small-440x280.png');
  await tile(1400, 560, 220, 88, 'Revise seus textos acadêmicos com a IA que você escolher', 'marquee-1400x560.png');
  await copyFile(resolve(root, 'icons/escrita-ia-icone-loja-128.png'), resolve(out, 'icon-128.png'));
  console.log('imagens da loja geradas em', out);
} finally {
  await context.close();
  server.close();
  await rm(resolve(root, '.cache/store-profile'), { recursive: true, force: true }).catch(() => undefined);
}
