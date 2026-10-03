import { diffWords } from 'diff';
import { applyReplacement, captureSelection, type SelectionSnapshot } from './editors/dom.js';
import { extractPageContent, extractVisibleYouTubeTranscript } from './extractors/content.js';
import { getRecipe, type RecipeId } from './recipes/catalog.js';
import { parseGoogleDocumentId, type GoogleDocsRange } from './editors/google-docs-api.js';

const CONTENT_SCRIPT_GUARD = '__academicWritingAssistantLoaded';
const win = window as Window & { [CONTENT_SCRIPT_GUARD]?: boolean };
if (win[CONTENT_SCRIPT_GUARD]) {
  // The user may activate the same site more than once; keep a single toolbar.
} else {
  win[CONTENT_SCRIPT_GUARD] = true;
  initialize();
}

function initialize(): void {
  if (!document.body || window.top !== window.self) return;
  const host = document.createElement('div');
  host.id = 'academic-writing-assistant-root';
  host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;pointer-events:none;';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>
    *{box-sizing:border-box} .toolbar{position:fixed;pointer-events:auto;background:#16202b;color:#fff;border:1px solid #3c5368;border-radius:10px;padding:6px;box-shadow:0 6px 24px #0004;font:13px system-ui,sans-serif}
    button{font:inherit;border:0;border-radius:7px;padding:8px 11px;cursor:pointer} button:focus-visible{outline:2px solid #6cb6ff;outline-offset:2px}
    .launch{background:#2c78c4;color:white;font-weight:650}.panel{position:fixed;pointer-events:auto;right:18px;top:18px;bottom:18px;width:min(560px,calc(100vw - 36px));background:#fff;color:#17212b;border:1px solid #cad2da;border-radius:14px;box-shadow:0 12px 48px #0005;font:14px/1.45 system-ui,sans-serif;display:flex;flex-direction:column;overflow:hidden}
    .head{display:flex;align-items:center;justify-content:space-between;padding:14px 16px;background:#f5f7f9;border-bottom:1px solid #e0e5ea}.head h2{font-size:16px;margin:0}.close{background:transparent;color:#445;padding:5px 9px}
    .body{padding:14px 16px;overflow:auto;display:flex;flex-direction:column;gap:12px}.label{font-weight:650;color:#314252}.original,.suggestion,.diff{white-space:pre-wrap;overflow-wrap:anywhere;border:1px solid #e0e5ea;border-radius:8px;padding:10px;max-height:180px;overflow:auto;background:#fafbfc}
    .recipes,.actions{display:flex;flex-wrap:wrap;gap:7px}.recipes button{background:#eaf2f9;color:#1e4e78}.actions button{background:#e9edf1;color:#23313d}.actions .apply{background:#177b55;color:white;font-weight:650}.actions .apply:disabled{opacity:.45;cursor:not-allowed}
    .status{min-height:20px;color:#485968}.warning{background:#fff6dc;color:#765100;padding:9px 11px;border-radius:8px}.diff ins{background:#d7f4e4;text-decoration:none}.diff del{background:#ffe1e1;color:#8d3434}.hint{font-size:12px;color:#586b7c}
    .toast{position:fixed;left:50%;bottom:20px;transform:translateX(-50%);pointer-events:auto;background:#16202b;color:#fff;border-radius:9px;padding:11px 15px;box-shadow:0 4px 18px #0004;font:13px system-ui,sans-serif}
    .docs-text{width:100%;min-height:100px;resize:vertical;border:1px solid #b7c2cc;border-radius:8px;padding:10px;font:inherit} .docs-capture{background:#235f91;color:white} .docs-import[hidden]{display:none}
  </style>`;
  document.documentElement.append(host);
  const toolbar = document.createElement('div');
  toolbar.className = 'toolbar';
  toolbar.hidden = true;
  const launch = document.createElement('button');
  launch.className = 'launch';
  launch.textContent = 'Revisar com IA';
  toolbar.append(launch);
  root.append(toolbar);

  let currentSnapshot: SelectionSnapshot | null = null;
  let activePort: chrome.runtime.Port | null = null;

  const closePort = (): void => {
    activePort?.disconnect();
    activePort = null;
  };

  const positionToolbar = (snapshot: SelectionSnapshot): void => {
    let rect: DOMRect | null = null;
    if (snapshot.range) rect = snapshot.range.getBoundingClientRect();
    else if (snapshot.field) rect = snapshot.field.getBoundingClientRect();
    if (!rect) return;
    const x = Math.max(8, Math.min(rect.left, window.innerWidth - 170));
    const y = Math.max(8, Math.min(rect.bottom + 8, window.innerHeight - 46));
    toolbar.style.left = `${x}px`;
    toolbar.style.top = `${y}px`;
  };

  const getSnapshot = (): SelectionSnapshot | null => captureSelection(document, location.href);

  const syncToolbar = (): void => {
    if (document.activeElement === host) return;
    const snapshot = getSnapshot();
    if (location.hostname === 'docs.google.com') {
      currentSnapshot = snapshot && snapshot.text.trim().length >= 3
        ? snapshot
        : { kind: 'google-docs', text: '', beforeContext: '', afterContext: '', capturedAt: Date.now(), url: location.href };
      launch.textContent = currentSnapshot.text ? 'Revisar seleção do Docs' : 'Revisar seleção copiada';
      toolbar.style.left = 'auto';
      toolbar.style.right = '18px';
      toolbar.style.top = 'auto';
      toolbar.style.bottom = '22px';
      toolbar.hidden = false;
      return;
    }
    if (!snapshot || snapshot.text.trim().length < 3) {
      toolbar.hidden = true;
      currentSnapshot = null;
      launch.textContent = 'Revisar com IA';
      return;
    }
    currentSnapshot = snapshot;
    launch.textContent = 'Revisar com IA';
    toolbar.style.right = 'auto';
    toolbar.style.bottom = 'auto';
    positionToolbar(snapshot);
    toolbar.hidden = false;
  };

  const closeDialog = (): void => {
    root.querySelector('.panel')?.remove();
    closePort();
    toolbar.hidden = false;
    launch.focus({ preventScroll: true });
  };

  const openDialog = (snapshot: SelectionSnapshot): void => {
    closeDialog();
    const panel = document.createElement('section');
    panel.className = 'panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-label', 'Revisão de texto');
    panel.innerHTML = `<header class="head"><h2>Revisão de texto</h2><button class="close" type="button" aria-label="Fechar">Fechar</button></header>
      <div class="body"><div class="warning" hidden></div><div class="docs-import" hidden><div class="label">Seleção do Google Docs</div><p class="hint">Se a seleção não aparecer automaticamente: no corpo principal do documento (não em comentários/cabeçalho/rodapé), selecione o trecho e pressione Ctrl+C; depois volte aqui e cole (Ctrl+V). A extensão não verifica de qual área o texto veio.</p><textarea class="docs-text" aria-label="Trecho selecionado no Google Docs" placeholder="Cole aqui a seleção copiada do Google Docs"></textarea><button class="docs-capture" type="button">Localizar seleção única no documento</button></div><div><div class="label">Trecho original</div><pre class="original"></pre></div>
      <div><div class="label">Escolha uma ação</div><div class="recipes"></div></div><div class="status" role="status" aria-live="polite">Escolha uma ação para gerar uma sugestão.</div>
      <div><div class="label review-output-label">Sugestão e diferenças</div><pre class="suggestion"></pre><div class="diff"></div></div>
      <div class="actions"><button class="apply" type="button" disabled>Aplicar ao editor</button><button class="copy" type="button" disabled>Copiar sugestão</button><button class="again" type="button" disabled>Gerar novamente</button><button class="cancel" type="button">Cancelar</button></div>
      <div class="hint">Nada é aplicado sem clicar em “Aplicar ao editor”. A captura e a alteração são bloqueadas se o trecho original ou seu contexto mudarem.</div></div>`;
    root.append(panel);
    panel.addEventListener('keydown', (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeDialog();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = Array.from(panel.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      ));
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) {
        event.preventDefault();
        return;
      }
      if (event.shiftKey && root.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && root.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    });
    (panel.querySelector('.close') as HTMLButtonElement | null)?.focus();

    const original = panel.querySelector('.original') as HTMLPreElement;
    const suggestion = panel.querySelector('.suggestion') as HTMLPreElement;
    const diff = panel.querySelector('.diff') as HTMLDivElement;
    const status = panel.querySelector('.status') as HTMLDivElement;
    const warning = panel.querySelector('.warning') as HTMLDivElement;
    const applyButton = panel.querySelector('.apply') as HTMLButtonElement;
    const copyButton = panel.querySelector('.copy') as HTMLButtonElement;
    const againButton = panel.querySelector('.again') as HTMLButtonElement;
    const recipes = panel.querySelector('.recipes') as HTMLDivElement;
    const docsImport = panel.querySelector('.docs-import') as HTMLDivElement;
    const docsText = panel.querySelector('.docs-text') as HTMLTextAreaElement;
    const docsCaptureButton = panel.querySelector('.docs-capture') as HTMLButtonElement;
    const onDocs = location.hostname === 'docs.google.com';
    const docsId = onDocs ? parseGoogleDocumentId(location.href) : null;
    let docsRange: GoogleDocsRange | null = null;
    const recipeButtons: HTMLButtonElement[] = [];
    original.textContent = snapshot.text;
    if (onDocs) {
      docsImport.hidden = false;
      docsText.value = snapshot.text;
      warning.hidden = false;
      warning.textContent = 'O Google Docs não expõe uma seleção confiável a extensões comuns. Copie/cole a seleção; a extensão só habilita revisão após encontrá-la uma vez no documento via API oficial.';
      applyButton.textContent = 'Aplicar ao Google Docs';
    } else if (snapshot.kind === 'readonly') {
      warning.hidden = false;
      warning.textContent = 'Esta página não é um editor. Você poderá revisar e copiar a sugestão, mas a extensão não alterará o conteúdo da página.';
    }

    const recipeList: Array<[RecipeId, string]> = [
      ['proofread-pt', 'Corrigir gramática'],
      ['clarity-pt', 'Melhorar clareza'],
      ['translate-en', 'Inglês acadêmico'],
      ['summarize', 'Resumir'],
      ['argument-review', 'Argumento e evidências'],
      ['method-review', 'Coerência metodológica'],
      ['peer-review', 'Parecer acadêmico crítico'],
      ['citation-audit', 'Auditar citações/referências']
    ];
    let chosenRecipe: RecipeId | null = null;
    let latestSuggestion = '';

    const renderDiff = (text: string): void => {
      diff.replaceChildren();
      if (!chosenRecipe || getRecipe(chosenRecipe).outputMode !== 'revision') return;
      for (const part of diffWords(snapshot.text, text)) {
        const node = part.added ? document.createElement('ins') : part.removed ? document.createElement('del') : document.createTextNode(part.value);
        if (node instanceof HTMLElement) node.textContent = part.value;
        diff.append(node);
      }
    };

    const generate = (recipeId: RecipeId): void => {
      if (onDocs && !docsRange) {
        status.textContent = 'Localize primeiro uma ocorrência única da seleção no Google Docs.';
        return;
      }
      closePort();
      chosenRecipe = recipeId;
      const isAnalysis = getRecipe(recipeId).outputMode === 'analysis';
      applyButton.hidden = isAnalysis;
      diff.hidden = isAnalysis;
      (panel.querySelector('.review-output-label') as HTMLElement).textContent = isAnalysis ? 'Análise crítica' : 'Sugestão e diferenças';
      copyButton.textContent = isAnalysis ? 'Copiar análise' : 'Copiar sugestão';
      latestSuggestion = '';
      suggestion.textContent = '';
      diff.replaceChildren();
      applyButton.disabled = true;
      copyButton.disabled = true;
      againButton.disabled = true;
      status.textContent = 'Conectando ao provedor…';
      const context = [snapshot.beforeContext.slice(-500), '⟦trecho selecionado⟧', snapshot.afterContext.slice(0, 500)].filter(Boolean).join('');
      const input = { text: snapshot.text, context, sourceUrl: snapshot.url };
      try {
        const port = chrome.runtime.connect({ name: 'generate' });
        activePort = port;
        port.onMessage.addListener((message: { type?: string; token?: string; text?: string; error?: string }) => {
          if (message.type === 'status') status.textContent = message.text ?? 'Processando…';
          if (message.type === 'token' && message.token) {
            latestSuggestion += message.token;
            suggestion.textContent = latestSuggestion;
            renderDiff(latestSuggestion);
          }
          if (message.type === 'done') {
            latestSuggestion = message.text ?? latestSuggestion;
            suggestion.textContent = latestSuggestion;
            renderDiff(latestSuggestion);
            status.textContent = latestSuggestion.trim() ? 'Revise o texto e as diferenças antes de aplicar.' : 'O provedor retornou uma resposta vazia.';
            copyButton.disabled = !latestSuggestion.trim();
            againButton.disabled = false;
            applyButton.disabled = !latestSuggestion.trim()
              || getRecipe(recipeId).outputMode !== 'revision'
              || snapshot.kind === 'readonly'
              || (snapshot.kind === 'google-docs' && !docsRange);
          }
          if (message.type === 'error') {
            status.textContent = message.error ?? 'Falha ao gerar a sugestão.';
            againButton.disabled = false;
          }
        });
        port.onDisconnect.addListener(() => {
          if (chrome.runtime.lastError && !latestSuggestion) status.textContent = `Falha de conexão: ${chrome.runtime.lastError.message}`;
          if (activePort === port) activePort = null;
        });
        port.postMessage({ type: 'GENERATE', recipeId, input });
      } catch (error) {
        status.textContent = error instanceof Error ? error.message : String(error);
      }
    };

    for (const [id, label] of recipeList) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.disabled = onDocs;
      recipeButtons.push(button);
      button.addEventListener('mousedown', (event) => event.preventDefault());
      button.addEventListener('click', () => generate(id));
      recipes.append(button);
    }

    docsCaptureButton.addEventListener('click', async () => {
      if (!docsId) {
        status.textContent = 'Não consegui extrair o identificador deste documento Google Docs.';
        return;
      }
      const selectedText = docsText.value.replace(/\r\n/g, '\n');
      if (!selectedText.trim()) {
        status.textContent = 'Copie uma seleção do Docs e cole no campo antes de continuar.';
        return;
      }
      docsCaptureButton.disabled = true;
      status.textContent = 'Conferindo a seleção com a versão atual do documento…';
      try {
        const result = await chrome.runtime.sendMessage({
          type: 'CAPTURE_GOOGLE_DOCS', documentId: docsId, selectedText
        }) as { ok?: boolean; error?: string; capturedRange?: GoogleDocsRange; title?: string };
        if (!result?.ok || !result.capturedRange) {
          status.textContent = result?.error ?? 'Não foi possível confirmar a seleção.';
          return;
        }
        snapshot = { ...snapshot, kind: 'google-docs', text: selectedText, beforeContext: '', afterContext: '' };
        docsRange = result.capturedRange;
        original.textContent = selectedText;
        docsText.value = selectedText;
        docsImport.hidden = true;
        recipeButtons.forEach((button) => { button.disabled = false; });
        const title = result.title ? ` em “${result.title}”` : '';
        status.textContent = `Trecho localizado uma única vez${title}. Revise com uma tarefa abaixo; alterações concorrentes bloquearão a aplicação.`;
      } catch {
        status.textContent = 'Falha ao consultar a API do Google Docs. Confira conexão, OAuth e permissões nas opções.';
      } finally {
        docsCaptureButton.disabled = false;
      }
    });

    docsText.addEventListener('input', () => {
      if (!onDocs || !docsRange) return;
      docsRange = null;
      recipeButtons.forEach((button) => { button.disabled = true; });
      applyButton.disabled = true;
      status.textContent = 'O trecho foi alterado. Localize-o novamente no documento antes de gerar uma revisão.';
    });

    panel.querySelector('.close')?.addEventListener('click', closeDialog);
    panel.querySelector('.cancel')?.addEventListener('click', closeDialog);
    panel.querySelector('.again')?.addEventListener('click', () => { if (chosenRecipe) generate(chosenRecipe); });
    applyButton.addEventListener('mousedown', (event) => event.preventDefault());
    applyButton.addEventListener('click', async () => {
      if (snapshot.kind === 'google-docs') {
        if (!docsRange || !docsId) {
          status.textContent = 'A seleção não foi confirmada pelo Google Docs API. Nada foi aplicado.';
          return;
        }
        status.textContent = 'Revalidando revisão e trecho exato do documento…';
        try {
          const result = await chrome.runtime.sendMessage({
            type: 'APPLY_GOOGLE_DOCS_API',
            documentId: docsId,
            selectedText: snapshot.text,
            replacement: latestSuggestion,
            capturedRange: docsRange
          }) as { ok?: boolean; error?: string };
          if (!result?.ok) {
            status.textContent = result?.error ?? 'O Google Docs não confirmou a atualização; verifique o documento antes de tentar novamente.';
            return;
          }
          closeDialog();
          showToast('Google Docs API confirmou a atualização. Confira o documento; o comportamento de Ctrl+Z precisa ser validado em um documento descartável.');
        } catch (error) {
          status.textContent = error instanceof Error ? error.message : 'Falha ao aplicar a revisão no Google Docs.';
        }
        return;
      }
      const result = applyReplacement(snapshot, latestSuggestion, document);
      if (!result.applied) {
        status.textContent = result.reason ?? 'Não foi possível aplicar a sugestão.';
        return;
      }
      closeDialog();
      showToast(result.undoPreserved
        ? 'Alteração aplicada. Use Ctrl+Z no editor para desfazer.'
        : 'Alteração aplicada. O editor não confirmou integração com o histórico de undo; confira antes de continuar.');
    });
    copyButton.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(latestSuggestion);
        status.textContent = 'Sugestão copiada.';
      } catch {
        status.textContent = 'O navegador bloqueou a cópia automática. Selecione e copie o texto da sugestão.';
      }
    });
  };

  function showToast(message: string): void {
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    root.append(toast);
    window.setTimeout(() => toast.remove(), 5000);
  }

  launch.addEventListener('mousedown', (event) => event.preventDefault());
  launch.addEventListener('click', () => {
    if (currentSnapshot) openDialog(currentSnapshot);
  });

  chrome.runtime.onMessage.addListener((message: { type?: string }, _sender, sendResponse) => {
    if (message.type === 'GET_PAGE_CONTENT') {
      sendResponse({ ok: true, content: extractPageContent(document, location.href) });
      return false;
    }
    if (message.type === 'GET_YOUTUBE_TRANSCRIPT') {
      sendResponse({ ok: true, content: extractVisibleYouTubeTranscript(document, location.href) });
      return false;
    }
    if (message.type === 'PING') {
      sendResponse({ ok: true, url: location.href });
      return false;
    }
    return false;
  });

  document.addEventListener('selectionchange', syncToolbar);
  document.addEventListener('mouseup', syncToolbar);
  document.addEventListener('keyup', syncToolbar);
  document.addEventListener('focusout', () => window.setTimeout(syncToolbar, 0));
  syncToolbar();
}
