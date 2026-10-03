import { buildMessages } from './recipes/catalog.js';
import { generateText, type ProviderConfig } from './providers/generate.js';
import { isGoogleDocsSelectionCurrent, READ_GOOGLE_DOCS_SELECTION, type GoogleDocsSelectionState } from './editors/google-docs.js';
import { validateGenerationRequest } from './core/generation-request.js';
import { parseProviderBaseUrl } from './core/provider-url.js';
import { findUniqueTextRange, getGoogleDocsDocument, applyGoogleDocsReplacement, parseGoogleDocumentId, type GoogleDocsRange } from './editors/google-docs-api.js';

interface StoredProviderConfig {
  type: ProviderConfig['type'];
  baseUrl: string;
  model: string;
}

function patternForOrigin(origin: string): string {
  const parsed = new URL(origin);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') throw new Error('Somente páginas HTTP ou HTTPS podem ser ativadas.');
  if (parsed.origin !== origin) throw new Error('A origem do site é inválida.');
  return `${parsed.origin}/*`;
}

async function enableSite(origin: string, tabId: number): Promise<void> {
  const pattern = patternForOrigin(origin);
  const tab = await chrome.tabs.get(tabId);
  if (!tab.url || new URL(tab.url).origin !== origin) throw new Error('A aba mudou; reabra a extensão no site que deseja ativar.');
  const allowed = await chrome.permissions.contains({ origins: [pattern] });
  if (!allowed) throw new Error('O acesso ao site não foi autorizado pelo usuário.');

  const id = `site-${origin.toLowerCase().replace(/[^a-z0-9]/g, '-')}`;
  const registered = await chrome.scripting.getRegisteredContentScripts({ ids: [id] });
  if (registered.length === 0) {
    await chrome.scripting.registerContentScripts([{
      id,
      matches: [pattern],
      js: ['content.js'],
      runAt: 'document_idle',
      persistAcrossSessions: true
    }]);
  }

  const saved = await chrome.storage.local.get({ enabledOrigins: [] as string[] });
  const enabledOrigins = Array.isArray(saved.enabledOrigins) ? saved.enabledOrigins as string[] : [];
  if (!enabledOrigins.includes(origin)) await chrome.storage.local.set({ enabledOrigins: [...enabledOrigins, origin] });
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'PING' });
  } catch {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
  }
}

async function restoreEnabledSites(): Promise<void> {
  const saved = await chrome.storage.local.get({ enabledOrigins: [] as string[] });
  const origins = Array.isArray(saved.enabledOrigins) ? saved.enabledOrigins as string[] : [];
  for (const origin of origins) {
    try {
      const pattern = patternForOrigin(origin);
      if (!await chrome.permissions.contains({ origins: [pattern] })) continue;
      const id = `site-${origin.toLowerCase().replace(/[^a-z0-9]/g, '-')}`;
      const registered = await chrome.scripting.getRegisteredContentScripts({ ids: [id] });
      if (!registered.length) {
        await chrome.scripting.registerContentScripts([{ id, matches: [pattern], js: ['content.js'], runAt: 'document_idle', persistAcrossSessions: true }]);
      }
    } catch (error) {
      console.warn('Não foi possível restaurar a ativação de um site:', error instanceof Error ? error.message : String(error));
    }
  }
}

async function applyGoogleDocsSelection(tabId: number, message: {
  original?: unknown;
  replacement?: unknown;
  beforeContext?: unknown;
  afterContext?: unknown;
}): Promise<void> {
  const permissions = chrome.runtime.getManifest().permissions ?? [];
  if (!permissions.includes('debugger')) throw new Error('Esta build não inclui a permissão debugger. Instale a build Docs experimental para testar escrita direta.');
  if (typeof message.original !== 'string' || !message.original.trim() || message.original.length > 120_000) throw new Error('A seleção original está ausente ou excede o limite seguro.');
  if (typeof message.replacement !== 'string' || !message.replacement.trim() || message.replacement.length > 120_000) throw new Error('A sugestão está vazia ou excede o limite seguro.');

  const tab = await chrome.tabs.get(tabId);
  if (!tab.url) throw new Error('A aba do Google Docs não está disponível.');
  const url = new URL(tab.url);
  if (url.hostname !== 'docs.google.com' || !url.pathname.startsWith('/document/d/')) throw new Error('O alvo não é um documento Google Docs.');

  const captured: GoogleDocsSelectionState = {
    text: message.original,
    beforeContext: typeof message.beforeContext === 'string' ? message.beforeContext.slice(-120) : '',
    afterContext: typeof message.afterContext === 'string' ? message.afterContext.slice(0, 120) : ''
  };
  const target: chrome.debugger.Debuggee = { tabId };
  let attached = false;
  try {
    await chrome.debugger.attach(target, '1.3');
    attached = true;
    const evaluation = await chrome.debugger.sendCommand(target, 'Runtime.evaluate', {
      expression: READ_GOOGLE_DOCS_SELECTION,
      returnByValue: true,
      awaitPromise: true
    }) as { result?: { value?: GoogleDocsSelectionState | null }; exceptionDetails?: { text?: string } };
    if (evaluation.exceptionDetails) throw new Error(`Não foi possível ler a seleção ativa: ${evaluation.exceptionDetails.text ?? 'erro de execução'}`);
    const current = evaluation.result?.value;
    if (!current || !isGoogleDocsSelectionCurrent(captured, current)) {
      throw new Error('A seleção ou o contexto mudou, ou o Google Docs não expôs a seleção ao navegador. Nada foi aplicado.');
    }
    await chrome.debugger.sendCommand(target, 'Input.insertText', { text: message.replacement });
  } finally {
    if (attached) {
      try { await chrome.debugger.detach(target); } catch { /* The tab may have closed during the operation. */ }
    }
  }
}

async function getGoogleDocsAccessToken(): Promise<string> {
  const manifest = chrome.runtime.getManifest() as unknown as { oauth2?: { client_id?: string; scopes?: string[] } };
  if (!manifest.oauth2?.client_id || !manifest.oauth2.scopes?.includes('https://www.googleapis.com/auth/documents')) {
    throw new Error('A build não foi configurada com um OAuth Client ID do Google. Siga docs/GOOGLE_DOCS_SETUP.md e gere a extensão novamente.');
  }
  try {
    const result = await chrome.identity.getAuthToken({ interactive: false });
    const token = typeof result === 'string' ? result : result.token;
    if (!token) throw new Error('token ausente');
    return token;
  } catch {
    throw new Error('Conecte sua conta Google nas opções da extensão antes de importar ou aplicar texto no Docs.');
  }
}

function verifyDocsRequestOrigin(sender: chrome.runtime.MessageSender, documentId: string): void {
  const senderUrl = sender.tab?.url ?? sender.url ?? '';
  if (parseGoogleDocumentId(senderUrl) !== documentId) throw new Error('A solicitação não veio do documento Google Docs correspondente.');
}

function parseCapturedRange(raw: unknown): GoogleDocsRange {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('A seleção do documento não está mais disponível.');
  const value = raw as Record<string, unknown>;
  if (!Number.isSafeInteger(value.startIndex) || typeof value.startIndex !== 'number' || value.startIndex < 0
    || !Number.isSafeInteger(value.endIndex) || typeof value.endIndex !== 'number' || value.endIndex <= value.startIndex
    || typeof value.revisionId !== 'string' || !value.revisionId || value.revisionId.length > 256
    || (value.tabId !== undefined && (typeof value.tabId !== 'string' || value.tabId.length > 256))) {
    throw new Error('A seleção do documento está malformada; capture novamente.');
  }
  return { startIndex: value.startIndex, endIndex: value.endIndex, revisionId: value.revisionId, tabId: value.tabId as string | undefined };
}

chrome.runtime.onInstalled.addListener(() => {
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => undefined);
  void restoreEnabledSites();
});
chrome.runtime.onStartup.addListener(() => { void restoreEnabledSites(); });

chrome.runtime.onMessage.addListener((message: {
  type?: string;
  origin?: string;
  tabId?: number;
  original?: unknown;
  replacement?: unknown;
  beforeContext?: unknown;
  afterContext?: unknown;
  documentId?: unknown;
  selectedText?: unknown;
  capturedRange?: unknown;
}, sender, sendResponse) => {
  if (message.type === 'ENABLE_SITE' && message.origin && typeof message.tabId === 'number') {
    enableSite(message.origin, message.tabId)
      .then(() => sendResponse({ ok: true }))
      .catch((error: unknown) => sendResponse({ ok: false, error: error instanceof Error ? error.message : String(error) }));
    return true;
  }
  if (message.type === 'CAPTURE_GOOGLE_DOCS') {
    void (async () => {
      if (typeof message.documentId !== 'string' || typeof message.selectedText !== 'string') throw new Error('Cole a seleção do Google Docs antes de importar.');
      verifyDocsRequestOrigin(sender, message.documentId);
      if (message.selectedText.length > 120_000 || !message.selectedText.trim()) throw new Error('O trecho está vazio ou excede o limite de 120.000 caracteres.');
      if (!await chrome.permissions.contains({ origins: ['https://docs.googleapis.com/*'] })) throw new Error('Autorize o acesso à API do Google Docs nas opções da extensão.');
      const token = await getGoogleDocsAccessToken();
      const document = await getGoogleDocsDocument(message.documentId, token);
      const located = findUniqueTextRange(document, message.selectedText);
      if (!located.ok) {
        const explanations: Record<typeof located.reason, string> = {
          'invalid-selection': 'A seleção está vazia ou excede o limite seguro.',
          unavailable: 'O documento não forneceu uma revisão verificável.',
          'not-found': 'O texto copiado não foi encontrado exatamente no documento. Copie novamente a seleção, incluindo as quebras de linha.',
          ambiguous: 'O texto aparece mais de uma vez no documento. Nada será aplicado para evitar alterar a ocorrência errada.',
          'unsupported-boundary': 'A seleção termina numa quebra estrutural que esta versão não substitui com segurança.'
        };
        throw new Error(explanations[located.reason]);
      }
      const doc = document as { title?: unknown };
      return { ok: true, documentId: message.documentId, capturedRange: located.range, title: typeof doc.title === 'string' ? doc.title : '' };
    })().then(sendResponse).catch((error: unknown) => sendResponse({ ok: false, error: error instanceof Error ? error.message : 'Falha ao importar a seleção do Google Docs.' }));
    return true;
  }
  if (message.type === 'APPLY_GOOGLE_DOCS_API') {
    void (async () => {
      if (typeof message.documentId !== 'string' || typeof message.selectedText !== 'string' || typeof message.replacement !== 'string') throw new Error('A solicitação de aplicação está incompleta.');
      verifyDocsRequestOrigin(sender, message.documentId);
      if (!await chrome.permissions.contains({ origins: ['https://docs.googleapis.com/*'] })) throw new Error('Autorize o acesso à API do Google Docs nas opções da extensão.');
      const token = await getGoogleDocsAccessToken();
      const capturedRange = parseCapturedRange(message.capturedRange);
      await applyGoogleDocsReplacement({
        documentId: message.documentId,
        selectedText: message.selectedText,
        replacement: message.replacement,
        capturedRange,
        accessToken: token
      });
      return { ok: true };
    })().then(sendResponse).catch((error: unknown) => sendResponse({ ok: false, error: error instanceof Error ? error.message : 'Não foi possível aplicar a revisão ao Google Docs.' }));
    return true;
  }
  if (message.type === 'APPLY_GOOGLE_DOCS') {
    const tabId = sender.tab?.id;
    if (typeof tabId !== 'number') {
      sendResponse({ ok: false, error: 'Não foi possível identificar a aba do documento.' });
      return false;
    }
    applyGoogleDocsSelection(tabId, message)
      .then(() => sendResponse({ ok: true }))
      .catch((error: unknown) => sendResponse({ ok: false, error: error instanceof Error ? error.message : String(error) }));
    return true;
  }
  return false;
});

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'generate') return;
  const controller = new AbortController();
  let busy = false;
  const send = (message: { type: string; [key: string]: unknown }): boolean => {
    try {
      port.postMessage(message);
      return true;
    } catch {
      controller.abort();
      return false;
    }
  };
  port.onDisconnect.addListener(() => controller.abort());
  port.onMessage.addListener(async (message: unknown) => {
    if (!message || typeof message !== 'object' || Array.isArray(message) || (message as Record<string, unknown>).type !== 'GENERATE' || busy) return;
    busy = true;
    try {
      const request = validateGenerationRequest(message);
      send({ type: 'status', text: 'Lendo configuração do provedor…' });
      const stored = await chrome.storage.local.get('providerConfig');
      const config = stored.providerConfig as StoredProviderConfig | undefined;
      if (!config || !['fake', 'ollama', 'openai-compatible'].includes(config.type)) {
        throw new Error('Configure um provedor válido nas opções da extensão.');
      }
      let providerConfig: ProviderConfig;
      if (config.type === 'fake') {
        providerConfig = { type: 'fake', baseUrl: '', model: 'demo' };
      } else {
        if (typeof config.baseUrl !== 'string' || typeof config.model !== 'string' || !config.model.trim() || config.model.length > 256) {
          throw new Error('A configuração do provedor está malformada. Revise URL e nome do modelo nas opções.');
        }
        const url = parseProviderBaseUrl(config.baseUrl);
        const originPattern = `${url.origin}/*`;
        if (!await chrome.permissions.contains({ origins: [originPattern] })) {
          throw new Error(`Autorize o acesso ao provedor (${url.origin}) nas opções da extensão.`);
        }
        if (config.type === 'ollama') {
          providerConfig = { type: 'ollama', baseUrl: url.toString(), model: config.model.trim() };
        } else {
          const storedKey = (await chrome.storage.session.get('providerApiKey')).providerApiKey;
          providerConfig = {
            type: 'openai-compatible',
            baseUrl: url.toString(),
            model: config.model.trim(),
            apiKey: typeof storedKey === 'string' ? storedKey : undefined
          };
        }
      }
      const messages = buildMessages(request.recipeId, request.input);
      const text = await generateText(providerConfig, messages, {
        signal: controller.signal,
        onToken: (token) => { if (!send({ type: 'token', token })) controller.abort(); }
      });
      send({ type: 'done', text });
    } catch (error) {
      if (!controller.signal.aborted) send({ type: 'error', error: error instanceof Error ? error.message : String(error) });
    } finally {
      busy = false;
    }
  });
});
