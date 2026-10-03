import { buildMessages } from './recipes/catalog.js';
import { generateText, type ProviderConfig } from './providers/generate.js';
import { getPreset, inferPresetId, type ProviderKind } from './providers/presets.js';
import { validateGenerationRequest } from './core/generation-request.js';
import { CUSTOM_PROMPTS_KEY, normalizeCustomPrompts } from './core/custom-prompts.js';
import { parseProviderBaseUrl } from './core/provider-url.js';
import { syncLocalOriginRule } from './core/local-origin.js';
import { MANAGE_USAGE_URL, RUNTIME_ORIGINS } from './providers/chatgpt/constants.js';
import { isCallbackUrl, OAuthError } from './providers/chatgpt/oauth.js';
import { ChatGptRequestError, listPlanModels } from './providers/chatgpt/responses.js';
import { ChatGptSession, type Area } from './providers/chatgpt/session.js';
import { findUniqueTextRange, getGoogleDocsDocument, applyGoogleDocsReplacement, parseGoogleDocumentId, type GoogleDocsRange } from './editors/google-docs-api.js';

interface StoredProviderConfig {
  type: ProviderKind;
  baseUrl: string;
  model: string;
  presetId?: string;
  rememberKey?: boolean;
  /** Respostas rápidas: desliga/minimiza o raciocínio do modelo. Padrão: ligado. */
  fastMode?: boolean;
}

const SESSION_KEY = 'providerApiKey';
const PERSISTENT_KEY = 'providerApiKeyPersistent';
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

// Chaves "lembradas" ficam em storage.local: restringe esse armazenamento às páginas da extensão.
void chrome.storage.local.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' }).catch(() => undefined);

function patternForOrigin(origin: string): string {
  const parsed = new URL(origin);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') throw new Error('Somente páginas HTTP ou HTTPS podem ser ativadas.');
  if (parsed.origin !== origin) throw new Error('A origem do site é inválida.');
  return `${parsed.origin}/*`;
}

function scriptIdForOrigin(origin: string): string {
  return `site-${origin.toLowerCase().replace(/[^a-z0-9]/g, '-')}`;
}

async function registerOrigin(origin: string): Promise<void> {
  const id = scriptIdForOrigin(origin);
  const registered = await chrome.scripting.getRegisteredContentScripts({ ids: [id] });
  if (registered.length === 0) {
    await chrome.scripting.registerContentScripts([{
      id,
      matches: [patternForOrigin(origin)],
      js: ['content.js'],
      runAt: 'document_idle',
      persistAcrossSessions: true
    }]);
  }
}

async function ensureContentScript(tabId: number): Promise<void> {
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'PING' });
  } catch {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
  }
}

async function enableSite(origin: string, tabId: number): Promise<void> {
  const pattern = patternForOrigin(origin);
  const tab = await chrome.tabs.get(tabId);
  if (!tab.url || new URL(tab.url).origin !== origin) throw new Error('A aba mudou; reabra a extensão no site que deseja ativar.');
  const allowed = await chrome.permissions.contains({ origins: [pattern] });
  if (!allowed) throw new Error('O acesso ao site não foi autorizado pelo usuário.');
  await registerOrigin(origin);
  const saved = await chrome.storage.local.get({ enabledOrigins: [] as string[] });
  const enabledOrigins = Array.isArray(saved.enabledOrigins) ? saved.enabledOrigins as string[] : [];
  if (!enabledOrigins.includes(origin)) await chrome.storage.local.set({ enabledOrigins: [...enabledOrigins, origin] });
  await ensureContentScript(tabId);
}

async function disableSite(origin: string): Promise<void> {
  const id = scriptIdForOrigin(origin);
  try { await chrome.scripting.unregisterContentScripts({ ids: [id] }); } catch { /* Não estava registrado. */ }
  const saved = await chrome.storage.local.get({ enabledOrigins: [] as string[] });
  const enabledOrigins = Array.isArray(saved.enabledOrigins) ? saved.enabledOrigins as string[] : [];
  await chrome.storage.local.set({ enabledOrigins: enabledOrigins.filter((value) => value !== origin) });
  try { await chrome.permissions.remove({ origins: [patternForOrigin(origin)] }); } catch { /* Permissão já removida. */ }
}

async function restoreEnabledSites(): Promise<void> {
  const saved = await chrome.storage.local.get({ enabledOrigins: [] as string[] });
  const origins = Array.isArray(saved.enabledOrigins) ? saved.enabledOrigins as string[] : [];
  for (const origin of origins) {
    try {
      if (!await chrome.permissions.contains({ origins: [patternForOrigin(origin)] })) continue;
      await registerOrigin(origin);
    } catch (error) {
      console.warn('Não foi possível restaurar a ativação de um site:', error instanceof Error ? error.message : String(error));
    }
  }
}

async function readStoredConfig(): Promise<StoredProviderConfig | undefined> {
  const stored = await chrome.storage.local.get('providerConfig');
  const config = stored.providerConfig as StoredProviderConfig | undefined;
  if (!config || !['fake', 'ollama', 'openai-compatible', 'anthropic', 'chatgpt'].includes(config.type)) return undefined;
  return config;
}

async function readApiKey(): Promise<string | undefined> {
  const session = (await chrome.storage.session.get(SESSION_KEY))[SESSION_KEY];
  if (typeof session === 'string' && session) return session;
  const persistent = (await chrome.storage.local.get(PERSISTENT_KEY))[PERSISTENT_KEY];
  return typeof persistent === 'string' && persistent ? persistent : undefined;
}

async function resolveProviderConfig(): Promise<ProviderConfig> {
  const config = await readStoredConfig();
  if (!config) throw new Error('Configure um provedor de IA nas opções da extensão.');
  if (config.type === 'fake') return { type: 'fake', baseUrl: '', model: 'demo' };
  if (config.type === 'chatgpt') {
    if (typeof config.model !== 'string' || !config.model.trim()) throw new Error('Escolha um modelo do ChatGPT nas opções (“Listar modelos”).');
    if (!await chrome.permissions.contains({ origins: RUNTIME_ORIGINS })) throw new Error('Autorize o acesso à OpenAI nas opções (Continuar com ChatGPT).');
    const accessToken = await chatgpt.accessToken();
    return { type: 'chatgpt', baseUrl: '', model: config.model.trim(), accessToken, fast: config.fastMode !== false };
  }
  if (typeof config.baseUrl !== 'string' || typeof config.model !== 'string' || !config.model.trim() || config.model.length > 256) {
    throw new Error('A configuração do provedor está malformada. Revise URL e modelo nas opções.');
  }
  const url = parseProviderBaseUrl(config.baseUrl);
  if (!await chrome.permissions.contains({ origins: [`${url.origin}/*`] })) {
    throw new Error(`Autorize o acesso ao provedor (${url.origin}) nas opções da extensão.`);
  }
  await syncLocalOriginRule(url.origin);
  const apiKey = await readApiKey();
  if (config.type === 'ollama') {
    if (!apiKey && getPreset(config.presetId)?.needsKey) throw new Error('A chave do Ollama Cloud não está configurada nesta sessão. Informe-a nas opções.');
    return { type: 'ollama', baseUrl: url.toString(), model: config.model.trim(), apiKey, fast: config.fastMode !== false };
  }
  if (!apiKey && getPreset(config.presetId)?.needsKey) {
    throw new Error('A chave de API não está configurada nesta sessão. Informe a chave nas opções (ou marque “Lembrar neste computador”).');
  }
  return { type: config.type, baseUrl: url.toString(), model: config.model.trim(), apiKey, fast: config.fastMode !== false };
}

async function providerSummary(): Promise<{ configured: boolean; label: string; model: string; local: boolean; plan?: boolean }> {
  const config = await readStoredConfig();
  if (!config) return { configured: false, label: 'Sem provedor', model: '', local: false };
  if (config.type === 'chatgpt') {
    const status = await chatgpt.status();
    return { configured: status.connected, label: status.connected ? 'ChatGPT' : 'Conectar ChatGPT', model: config.model, local: false, plan: status.connected };
  }
  const preset = getPreset(config.presetId ?? inferPresetId(config.type, config.baseUrl));
  let local = config.type === 'fake';
  try { local = local || LOOPBACK.has(new URL(config.baseUrl).hostname); } catch { /* URL inválida. */ }
  const label = config.type === 'fake' ? 'Demonstração' : preset && preset.id !== 'custom' ? preset.label : (() => {
    try { return new URL(config.baseUrl).hostname; } catch { return 'Provedor'; }
  })();
  return { configured: true, label, model: config.type === 'fake' ? '' : config.model, local };
}

async function getGoogleDocsAccessToken(): Promise<string> {
  const manifest = chrome.runtime.getManifest() as unknown as { oauth2?: { client_id?: string; scopes?: string[] } };
  if (!manifest.oauth2?.client_id || !manifest.oauth2.scopes?.includes('https://www.googleapis.com/auth/documents')) {
    throw new Error('A build não foi configurada com um OAuth Client ID do Google. Siga docs/GOOGLE_DOCS_SETUP.md ou desative o modo Docs API nas opções.');
  }
  if (!chrome.identity) throw new Error('Conceda a permissão de identidade nas opções (modo avançado Docs API).');
  try {
    const result = await chrome.identity.getAuthToken({ interactive: false });
    const token = typeof result === 'string' ? result : result.token;
    if (!token) throw new Error('token ausente');
    return token;
  } catch {
    throw new Error('Conecte sua conta Google nas opções da extensão (modo avançado Docs API).');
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

async function openAssistantInTab(tab: chrome.tabs.Tab | undefined): Promise<void> {
  if (!tab?.id || !tab.url || !/^https?:/.test(tab.url)) return;
  try {
    // O atalho e o menu de contexto concedem activeTab: dá para injetar mesmo em sites não ativados.
    await ensureContentScript(tab.id);
    await chrome.tabs.sendMessage(tab.id, { type: 'OPEN_ASSISTANT' });
  } catch (error) {
    console.warn('Não foi possível abrir o assistente nesta aba:', error instanceof Error ? error.message : String(error));
  }
}

const CONTEXT_MENU_ID = 'open-assistant';

chrome.runtime.onInstalled.addListener((details) => {
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => undefined);
  void restoreEnabledSites();
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: CONTEXT_MENU_ID, title: 'Revisar com IA', contexts: ['selection', 'editable'] });
  });
  if (details.reason === 'install') void chrome.runtime.openOptionsPage();
});
chrome.runtime.onStartup.addListener(() => { void restoreEnabledSites(); });

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === CONTEXT_MENU_ID) void openAssistantInTab(tab);
});

// ---------- ChatGPT (assinatura) ----------
const chromeArea = (area: chrome.storage.StorageArea): Area => ({
  get: (key) => area.get(key),
  set: (items) => area.set(items),
  remove: (key) => area.remove(key)
});
const chatgpt = new ChatGptSession({ local: chromeArea(chrome.storage.local), session: chromeArea(chrome.storage.session) });
const OPTIONS_URL = (): string => chrome.runtime.getURL('options.html');

async function startChatGptSignIn(options: { newAccount?: boolean; forceConsent?: boolean }): Promise<{ started: true }> {
  if (!await chrome.permissions.contains({ origins: RUNTIME_ORIGINS })) throw new Error('Autorize o acesso à OpenAI para continuar.');
  const { url } = await chatgpt.beginSignIn(options);
  const tab = await chrome.tabs.create({ url, active: true });
  if (typeof tab.id === 'number') await chatgpt.attachTab(tab.id);
  return { started: true };
}

/**
 * Captura do callback loopback: nenhum servidor escuta em 127.0.0.1. A aba de login navega para
 * http://127.0.0.1:PORTA/callback?…; com a permissão de host para 127.0.0.1 a extensão lê essa URL,
 * conclui o login e leva a aba para as opções (sem código ou state na URL final).
 */
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  const url = changeInfo.url;
  if (!url || !url.startsWith('http://127.0.0.1:')) return;
  void (async () => {
    const pending = await chatgpt.pending();
    if (!pending || (pending.tabId !== undefined && pending.tabId !== tabId) || !isCallbackUrl(url, pending)) return;
    let outcome = 'chatgpt-connected';
    try {
      await chatgpt.completeSignIn(url);
    } catch (error) {
      outcome = `chatgpt-error=${encodeURIComponent(error instanceof Error ? error.message : 'Falha ao conectar.')}`;
    }
    try { await chrome.tabs.update(tabId, { url: `${OPTIONS_URL()}#${outcome}` }); } catch { /* aba fechada */ }
  })();
});

chrome.commands.onCommand.addListener((command, tab) => {
  if (command !== 'open-assistant') return;
  if (tab) {
    void openAssistantInTab(tab);
    return;
  }
  void chrome.tabs.query({ active: true, currentWindow: true }).then(([active]) => openAssistantInTab(active));
});

type RuntimeMessage = {
  type?: string;
  origin?: string;
  tabId?: number;
  documentId?: unknown;
  selectedText?: unknown;
  replacement?: unknown;
  capturedRange?: unknown;
};

chrome.runtime.onMessage.addListener((message: RuntimeMessage, sender, sendResponse) => {
  const reply = (work: Promise<unknown>, fallback: string): true => {
    work.then(sendResponse).catch((error: unknown) => sendResponse({ ok: false, error: error instanceof Error ? error.message : fallback }));
    return true;
  };
  if (message.type === 'ENABLE_SITE' && message.origin && typeof message.tabId === 'number') {
    return reply(enableSite(message.origin, message.tabId).then(() => ({ ok: true })), 'Não foi possível ativar o site.');
  }
  if (message.type === 'DISABLE_SITE' && message.origin) {
    return reply(disableSite(message.origin).then(() => ({ ok: true })), 'Não foi possível desativar o site.');
  }
  if (message.type === 'GET_PROVIDER_SUMMARY') return reply(providerSummary(), 'Falha ao ler o provedor.');
  if (message.type === 'GET_CONTENT_SETTINGS') {
    return reply(chrome.storage.local.get({ docsApiMode: false, showIdleLauncher: false }).then((value) => ({ docsApiMode: Boolean(value.docsApiMode), showIdleLauncher: Boolean(value.showIdleLauncher) })), 'Falha ao ler as preferências.');
  }
  if (message.type === 'CHATGPT_STATUS') return reply(chatgpt.status().then((status) => ({ ...status, manageUsageUrl: MANAGE_USAGE_URL })), 'Falha ao ler o estado do ChatGPT.');
  if (message.type === 'CHATGPT_SIGN_IN') {
    const options = message as { newAccount?: unknown; forceConsent?: unknown };
    return reply(startChatGptSignIn({ newAccount: options.newAccount === true, forceConsent: options.forceConsent === true }), 'Não foi possível iniciar o login.');
  }
  if (message.type === 'CHATGPT_SIGN_OUT') return reply(chatgpt.signOut(), 'Não foi possível desconectar.');
  if (message.type === 'CHATGPT_LIST_MODELS') {
    return reply((async () => ({ models: await listPlanModels(await chatgpt.accessToken()) }))(), 'Não foi possível listar os modelos do ChatGPT.');
  }
  if (message.type === 'GET_CUSTOM_PROMPTS') {
    return reply(chrome.storage.local.get(CUSTOM_PROMPTS_KEY).then((value) => normalizeCustomPrompts(value[CUSTOM_PROMPTS_KEY])), 'Falha ao ler os comandos.');
  }
  if (message.type === 'OPEN_OPTIONS') return reply(chrome.runtime.openOptionsPage().then(() => ({ ok: true })), 'Falha ao abrir as opções.');
  if (message.type === 'CAPTURE_GOOGLE_DOCS') {
    return reply((async () => {
      if (typeof message.documentId !== 'string' || typeof message.selectedText !== 'string') throw new Error('Copie a seleção do Google Docs antes de continuar.');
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
          'not-found': 'O texto copiado não foi encontrado exatamente no documento.',
          ambiguous: 'O texto aparece mais de uma vez no documento. Nada será aplicado para evitar alterar a ocorrência errada.',
          'unsupported-boundary': 'A seleção termina numa quebra estrutural que o modo Docs API não substitui com segurança.'
        };
        throw new Error(explanations[located.reason]);
      }
      const doc = document as { title?: unknown };
      return { ok: true, documentId: message.documentId, capturedRange: located.range, title: typeof doc.title === 'string' ? doc.title : '' };
    })(), 'Falha ao localizar a seleção pela Docs API.');
  }
  if (message.type === 'APPLY_GOOGLE_DOCS_API') {
    return reply((async () => {
      if (typeof message.documentId !== 'string' || typeof message.selectedText !== 'string' || typeof message.replacement !== 'string') throw new Error('A solicitação de aplicação está incompleta.');
      verifyDocsRequestOrigin(sender, message.documentId);
      if (!await chrome.permissions.contains({ origins: ['https://docs.googleapis.com/*'] })) throw new Error('Autorize o acesso à API do Google Docs nas opções da extensão.');
      const token = await getGoogleDocsAccessToken();
      await applyGoogleDocsReplacement({
        documentId: message.documentId,
        selectedText: message.selectedText,
        replacement: message.replacement,
        capturedRange: parseCapturedRange(message.capturedRange),
        accessToken: token
      });
      return { ok: true };
    })(), 'Não foi possível aplicar a revisão ao Google Docs.');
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
      const providerConfig = await resolveProviderConfig();
      const messages = buildMessages(request.recipeId, request.input);
      send({ type: 'status', text: 'Aguardando o modelo…' });
      let reasoningAnnounced = false;
      const text = await generateText(providerConfig, messages, {
        signal: controller.signal,
        onToken: (token) => { if (!send({ type: 'token', token })) controller.abort(); },
        onReasoning: () => {
          if (reasoningAnnounced) return;
          reasoningAnnounced = true;
          send({ type: 'status', text: 'O modelo está raciocinando antes de responder…', reasoning: true });
        }
      });
      send({ type: 'done', text });
    } catch (error) {
      if (!controller.signal.aborted) {
        const text = error instanceof Error ? error.message : String(error);
        const manageUsage = error instanceof ChatGptRequestError && error.manageUsage;
        const needsLogin = error instanceof OAuthError;
        send({ type: 'error', error: /Failed to fetch|NetworkError/i.test(text) ? 'Não foi possível conectar ao provedor. Verifique a URL, a conexão e se o serviço está ativo.' : text, ...(manageUsage ? { manageUsageUrl: MANAGE_USAGE_URL } : {}), ...(needsLogin ? { openOptions: true } : {}) });
      }
    } finally {
      busy = false;
    }
  });
});
