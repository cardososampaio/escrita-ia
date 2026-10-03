import { decideApiKeyAction, providerUsesKey } from './core/provider-key.js';
import { parseProviderBaseUrl } from './core/provider-url.js';
import { saveProviderSettings, type ProviderSettingsConfig, type ProviderSettingsStorage } from './core/provider-settings.js';
import type { ProviderConfig } from './providers/generate.js';
import { getPreset, inferPresetId, PROVIDER_PRESETS, type ProviderPreset } from './providers/presets.js';
import { probeProvider } from './providers/probe.js';
import { setupCommandEditor } from './options-commands.js';
import { syncLocalOriginRule } from './core/local-origin.js';

const SESSION_KEY = 'providerApiKey';
const PERSISTENT_KEY = 'providerApiKeyPersistent';
const DOCS_SCOPE = 'https://www.googleapis.com/auth/documents';

const $ = <T extends HTMLElement>(selector: string): T => document.querySelector<T>(selector)!;
const form = $<HTMLFormElement>('#settings');
const presetField = $<HTMLSelectElement>('#preset');
const baseUrl = $<HTMLInputElement>('#base-url');
const baseUrlHint = $<HTMLParagraphElement>('#base-url-hint');
const model = $<HTMLInputElement>('#model');
const modelSelect = $<HTMLSelectElement>('#model-select');
const modelHint = $<HTMLParagraphElement>('#model-hint');
const fastMode = $<HTMLInputElement>('#fast-mode');
const OTHER_MODEL = '__outro__';
const networkFields = $<HTMLDivElement>('#network-fields');
const keyFields = $<HTMLDivElement>('#key-fields');
const apiKey = $<HTMLInputElement>('#api-key');
const keyState = $<HTMLParagraphElement>('#key-state');
const keyHelp = $<HTMLAnchorElement>('#key-help');
const rememberKey = $<HTMLInputElement>('#remember-key');
const clearKeyButton = $<HTMLButtonElement>('#clear-key');
const listModelsButton = $<HTMLButtonElement>('#list-models');
const testButton = $<HTMLButtonElement>('#test-provider');
const status = $<HTMLParagraphElement>('#status');
const docsApiMode = $<HTMLInputElement>('#docs-api-mode');
const docsConnectButton = $<HTMLButtonElement>('#docs-connect');
const docsStatus = $<HTMLParagraphElement>('#docs-status');
const chatgptFields = $<HTMLDivElement>('#chatgpt-fields');
const urlFields = $<HTMLDivElement>('#url-fields');
const chatgptConnect = $<HTMLButtonElement>('#chatgpt-connect');
const chatgptState = $<HTMLParagraphElement>('#chatgpt-state');
const chatgptConsent = $<HTMLButtonElement>('#chatgpt-consent');
const chatgptSwitch = $<HTMLButtonElement>('#chatgpt-switch');
const chatgptSignOut = $<HTMLButtonElement>('#chatgpt-signout');
const chatgptUsage = $<HTMLAnchorElement>('#chatgpt-usage');
const chatgptWelcome = $<HTMLDialogElement>('#chatgpt-welcome');

let savedConfig: ProviderSettingsConfig | undefined;
let currentPreset: ProviderPreset = getPreset('openai')!;

function setStatus(text: string, kind: 'info' | 'ok' | 'error' = 'info'): void {
  status.textContent = text;
  status.classList.toggle('error', kind === 'error');
  status.classList.toggle('ok', kind === 'ok');
}

async function readStoredKey(): Promise<{ key: string | undefined; remembered: boolean }> {
  const session = (await chrome.storage.session.get(SESSION_KEY))[SESSION_KEY];
  if (typeof session === 'string' && session) return { key: session, remembered: false };
  const persistent = (await chrome.storage.local.get(PERSISTENT_KEY))[PERSISTENT_KEY];
  if (typeof persistent === 'string' && persistent) return { key: persistent, remembered: true };
  return { key: undefined, remembered: false };
}

const settingsStorage: ProviderSettingsStorage = {
  readApiKey: async () => (await readStoredKey()).key,
  writeApiKey: async (key, remember) => {
    if (remember) await chrome.storage.local.set({ [PERSISTENT_KEY]: key });
    else await chrome.storage.session.set({ [SESSION_KEY]: key });
  },
  clearApiKey: async () => {
    await chrome.storage.session.remove(SESSION_KEY);
    await chrome.storage.local.remove(PERSISTENT_KEY);
  },
  writeConfig: async (config) => { await chrome.storage.local.set({ providerConfig: config }); }
};

async function refreshKeyState(): Promise<void> {
  const { key, remembered } = await readStoredKey();
  keyState.textContent = key
    ? `Uma chave está salva ${remembered ? 'neste computador' : 'nesta sessão do navegador'} (termina em …${key.slice(-4)}). Deixe o campo vazio para mantê-la.`
    : 'Nenhuma chave salva.';
}

function applyPreset(preset: ProviderPreset, keepValues: boolean): void {
  const previous = currentPreset;
  currentPreset = preset;
  const isFake = preset.kind === 'fake';
  const isChatGpt = preset.kind === 'chatgpt';
  networkFields.hidden = isFake;
  chatgptFields.hidden = !isChatGpt;
  urlFields.hidden = isChatGpt;
  baseUrl.required = !isFake && !isChatGpt;
  if (isChatGpt) void refreshChatGptState();
  model.required = !isFake;
  keyFields.hidden = isChatGpt || !(preset.needsKey || providerUsesKey(preset.kind));
  baseUrl.readOnly = !['custom', 'ollama', 'lmstudio'].includes(preset.id);
  baseUrlHint.textContent = preset.id === 'custom'
    ? 'Informe a URL base de um serviço compatível com a API da OpenAI (termina normalmente em /v1).'
    : preset.kind === 'ollama' ? 'O Ollama precisa estar rodando. Use “Listar modelos” para escolher um modelo instalado.'
    : baseUrl.readOnly ? 'Preenchida automaticamente para este provedor.' : '';
  if (preset.keyHelpUrl) {
    keyHelp.href = preset.keyHelpUrl;
    keyHelp.hidden = false;
  } else {
    keyHelp.hidden = true;
  }
  if (keepValues) return;
  baseUrl.value = preset.baseUrl;
  if (!model.value.trim() || model.value === previous.modelHint || previous.id !== preset.id) model.value = preset.modelHint;
  fillModels([]);
}

function formConfig(): ProviderConfig {
  if (currentPreset.kind === 'fake') return { type: 'fake', baseUrl: '', model: 'demo' };
  const parsed = parseProviderBaseUrl(baseUrl.value.trim());
  const selectedModel = model.value.trim();
  if (!selectedModel) throw new Error('Informe o ID do modelo (ou use “Listar modelos”).');
  const base = parsed.toString().replace(/\/$/, '');
  if (currentPreset.kind === 'ollama') return { type: 'ollama', baseUrl: base, model: selectedModel };
  return { type: currentPreset.kind as 'openai-compatible' | 'anthropic', baseUrl: base, model: selectedModel };
}

async function keyForRequests(config: ProviderConfig): Promise<string | undefined> {
  const entered = apiKey.value.trim();
  if (entered) return entered;
  if (savedConfig && savedConfig.type === config.type && savedConfig.baseUrl === config.baseUrl) return (await readStoredKey()).key;
  return undefined;
}

/** Mostra os modelos numa lista de seleção; "Outro ID…" volta ao campo de texto. */
function fillModels(models: string[], keepOrder = false): void {
  if (!models.length) {
    modelSelect.hidden = true;
    model.hidden = false;
    modelSelect.replaceChildren();
    return;
  }
  const current = model.value.trim();
  const unique = [...new Set(models)];
  const sorted = keepOrder ? unique : unique.sort((a, b) => a.localeCompare(b));
  modelSelect.replaceChildren(...sorted.map((id) => new Option(id, id)), new Option('Outro ID (digitar)…', OTHER_MODEL));
  if (current && sorted.includes(current)) {
    modelSelect.value = current;
  } else if (current) {
    modelSelect.value = OTHER_MODEL;
  } else {
    modelSelect.value = sorted[0]!;
    model.value = sorted[0]!;
  }
  modelSelect.hidden = false;
  model.hidden = modelSelect.value !== OTHER_MODEL;
  modelHint.textContent = `${sorted.length} modelo(s) disponível(is) neste provedor.`;
}

modelSelect.addEventListener('change', () => {
  if (modelSelect.value === OTHER_MODEL) {
    model.hidden = false;
    model.value = '';
    model.focus();
  } else {
    model.value = modelSelect.value;
    model.hidden = true;
  }
});

async function probe(listOnly: boolean, silent = false): Promise<void> {
  const button = listOnly ? listModelsButton : testButton;
  button.disabled = true;
  setStatus('Consultando o provedor (nenhum texto seu é enviado)…');
  try {
    let config: ProviderConfig;
    if (currentPreset.kind === 'chatgpt') {
      const result = await chrome.runtime.sendMessage({ type: 'CHATGPT_LIST_MODELS' }) as { models?: Array<{ slug: string }>; ok?: false; error?: string };
      if (!result?.models) throw new Error(result?.error ?? 'Conecte sua conta do ChatGPT primeiro.');
      const slugs = result.models.map((entry) => entry.slug);
      if (slugs.length) fillModels(slugs, true);
      if (!silent) setStatus(slugs.length ? `${slugs.length} modelo(s) disponível(is) na sua assinatura.` : 'Nenhum modelo disponível para esta conta.', slugs.length ? 'ok' : 'error');
      return;
    }
    if (currentPreset.kind === 'fake') {
      config = { type: 'fake', baseUrl: '', model: 'demo' };
    } else {
      const parsed = parseProviderBaseUrl(baseUrl.value.trim());
      const pattern = { origins: [`${parsed.origin}/*`] };
      const granted = silent ? await chrome.permissions.contains(pattern) : await chrome.permissions.request(pattern);
      if (!granted) {
        if (!silent) setStatus('Permissão de acesso ao provedor não concedida; nada foi enviado.', 'error');
        return;
      }
      await syncLocalOriginRule(parsed.origin);
      const base = parsed.toString().replace(/\/$/, '');
      const kind = currentPreset.kind;
      const modelId = model.value.trim() || currentPreset.modelHint || 'model';
      if (kind === 'ollama') {
        const key = currentPreset.needsKey ? await keyForRequests({ type: 'ollama', baseUrl: base, model: modelId }) : undefined;
        if (currentPreset.needsKey && !key) {
          if (!silent) setStatus('Informe a chave de API do Ollama Cloud antes de consultar.', 'error');
          return;
        }
        config = { type: 'ollama', baseUrl: base, model: modelId, apiKey: key };
      } else {
        const keyed = { type: kind as 'openai-compatible' | 'anthropic', baseUrl: base, model: modelId };
        const key = await keyForRequests(keyed);
        if (currentPreset.needsKey && !key) {
          if (!silent) setStatus('Informe a chave de API antes de consultar este provedor.', 'error');
          return;
        }
        config = { ...keyed, apiKey: key };
      }
    }
    const result = await probeProvider(config);
    if (result.models?.length) fillModels(result.models.slice(0, 1000));
    if (silent) return;
    if (listOnly) {
      setStatus(result.models?.length
        ? `${result.models.length} modelo(s) disponível(is). Escolha na lista “Modelo” e clique em Salvar.`
        : result.message, result.models?.length ? 'ok' : 'info');
      if (result.models?.length) modelSelect.focus();
    } else {
      setStatus(result.message, result.modelListed === false ? 'error' : 'ok');
    }
  } catch (error) {
    if (!silent) setStatus(error instanceof Error ? error.message : 'Falha ao consultar o provedor.', 'error');
  } finally {
    button.disabled = false;
  }
}

async function save(event: SubmitEvent): Promise<void> {
  event.preventDefault();
  let config: ProviderSettingsConfig;
  if (currentPreset.kind === 'chatgpt') {
    if (!model.value.trim()) {
      setStatus('Conecte sua conta e escolha um modelo (“Listar modelos”).', 'error');
      return;
    }
    config = { type: 'chatgpt', baseUrl: '', model: model.value.trim(), presetId: 'chatgpt', fastMode: fastMode.checked };
    try {
      await saveProviderSettings(settingsStorage, config, 'remove', '', false);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error), 'error');
      return;
    }
    savedConfig = config;
    setStatus(`Salvo. Provedor: ChatGPT (sua assinatura) · ${config.model}.`, 'ok');
    return;
  }
  try {
    const parsed = formConfig();
    config = { type: parsed.type, baseUrl: parsed.baseUrl, model: parsed.model, presetId: currentPreset.id, rememberKey: rememberKey.checked, fastMode: fastMode.checked };
  } catch (error) {
    setStatus(error instanceof Error ? error.message : String(error), 'error');
    return;
  }
  if (config.type !== 'fake') {
    const origin = new URL(config.baseUrl).origin;
    setStatus(`Solicitando permissão somente para ${origin}…`);
    const granted = await chrome.permissions.request({ origins: [`${origin}/*`] });
    if (!granted) {
      setStatus('Permissão não concedida; a configuração não foi salva.', 'error');
      return;
    }
  }
  const keyAction = decideApiKeyAction(savedConfig, config, apiKey.value);
  if (currentPreset.needsKey && keyAction !== 'replace' && keyAction !== 'keep') {
    setStatus('Informe a chave de API deste provedor.', 'error');
    apiKey.focus();
    return;
  }
  const previousRemember = (await readStoredKey()).remembered;
  try {
    await saveProviderSettings(settingsStorage, config, keyAction, apiKey.value, previousRemember);
  } catch (error) {
    setStatus(error instanceof Error ? error.message : String(error), 'error');
    return;
  }
  await syncLocalOriginRule(config.type === 'fake' ? null : config.baseUrl);
  savedConfig = config;
  apiKey.value = '';
  await refreshKeyState();
  setStatus(config.type === 'fake'
    ? 'Modo de demonstração salvo: nenhuma IA será consultada e nenhum texto sairá do navegador.'
    : `Salvo. Provedor: ${currentPreset.label} · ${config.model}.`, 'ok');
}

async function refreshDocsStatus(): Promise<void> {
  const oauth = (chrome.runtime.getManifest() as unknown as { oauth2?: { client_id?: string; scopes?: string[] } }).oauth2;
  const stored = await chrome.storage.local.get({ docsApiMode: false });
  docsApiMode.checked = Boolean(stored.docsApiMode);
  if (!oauth?.client_id || !oauth.scopes?.includes(DOCS_SCOPE)) {
    docsApiMode.disabled = true;
    docsConnectButton.disabled = true;
    docsStatus.textContent = 'Indisponível nesta build (sem OAuth Client ID). O modo padrão funciona sem isso.';
    return;
  }
  const hasIdentity = await chrome.permissions.contains({ permissions: ['identity'], origins: ['https://docs.googleapis.com/*'] });
  if (!hasIdentity || !chrome.identity) {
    docsStatus.textContent = 'Conta Google não conectada.';
    return;
  }
  try {
    const result = await chrome.identity.getAuthToken({ interactive: false });
    const token = typeof result === 'string' ? result : result.token;
    docsStatus.textContent = token ? 'Conta Google conectada.' : 'Conta Google não conectada.';
  } catch {
    docsStatus.textContent = 'Conta Google não conectada.';
  }
}

async function connectGoogle(): Promise<void> {
  docsConnectButton.disabled = true;
  docsStatus.textContent = 'Solicitando autorização…';
  try {
    const granted = await chrome.permissions.request({ permissions: ['identity'], origins: ['https://docs.googleapis.com/*'] });
    if (!granted || !chrome.identity) {
      docsStatus.textContent = 'Autorização recusada; o modo avançado continuará desligado.';
      return;
    }
    const result = await chrome.identity.getAuthToken({ interactive: true });
    const token = typeof result === 'string' ? result : result.token;
    docsStatus.textContent = token ? 'Conta Google conectada.' : 'O Google não retornou uma autorização.';
  } catch {
    docsStatus.textContent = 'Não foi possível conectar. Confira o OAuth Client ID, a Docs API e a conta usada.';
  } finally {
    docsConnectButton.disabled = false;
  }
}

async function init(): Promise<void> {
  presetField.replaceChildren(...PROVIDER_PRESETS.map((preset) => new Option(preset.label, preset.id)));
  const stored = await chrome.storage.local.get('providerConfig');
  savedConfig = stored.providerConfig as ProviderSettingsConfig | undefined;
  if (savedConfig) {
    const preset = getPreset(savedConfig.presetId ?? inferPresetId(savedConfig.type, savedConfig.baseUrl)) ?? getPreset('custom')!;
    presetField.value = preset.id;
    applyPreset(preset, true);
    baseUrl.value = savedConfig.baseUrl;
    model.value = savedConfig.model;
    rememberKey.checked = (await readStoredKey()).remembered || Boolean(savedConfig.rememberKey);
    fastMode.checked = savedConfig.fastMode !== false;
  } else {
    presetField.value = 'openai';
    applyPreset(getPreset('openai')!, false);
    setStatus('Escolha um provedor, cole sua chave e salve. Para testar a interface sem IA, use “Demonstração”.');
  }
  await refreshKeyState();
  try {
    const commands = await chrome.commands.getAll();
    const shortcut = commands.find((command) => command.name === 'open-assistant')?.shortcut;
    $<HTMLElement>('#shortcut').textContent = shortcut || 'não definido';
  } catch { /* commands indisponível */ }
  await refreshDocsStatus();
  // Se o provedor salvo já está autorizado, carrega a lista de modelos sem pedir nada.
  if (savedConfig && savedConfig.type !== 'fake') void probe(true, true);
  await handleChatGptReturn();
}

presetField.addEventListener('change', () => {
  const preset = getPreset(presetField.value);
  if (preset) applyPreset(preset, false);
  setStatus('');
});
listModelsButton.addEventListener('click', () => { void probe(true); });
testButton.addEventListener('click', () => { void probe(false); });
form.addEventListener('submit', (event) => { void save(event); });
clearKeyButton.addEventListener('click', async () => {
  await settingsStorage.clearApiKey();
  apiKey.value = '';
  await refreshKeyState();
  setStatus('Chave removida.', 'ok');
});
docsApiMode.addEventListener('change', () => { void chrome.storage.local.set({ docsApiMode: docsApiMode.checked }); });
const showIdleLauncher = $<HTMLInputElement>('#show-idle-launcher');
void chrome.storage.local.get({ showIdleLauncher: false }).then((value) => { showIdleLauncher.checked = Boolean(value.showIdleLauncher); });
showIdleLauncher.addEventListener('change', () => { void chrome.storage.local.set({ showIdleLauncher: showIdleLauncher.checked }); });
docsConnectButton.addEventListener('click', () => { void connectGoogle(); });
$<HTMLAnchorElement>('#shortcuts-link').addEventListener('click', (event) => {
  event.preventDefault();
  void chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
});

// ---------- ChatGPT (assinatura) ----------
interface ChatGptStatusView { connected: boolean; registered: boolean; email?: string; planUsageEnabled: boolean; needsReauth: boolean }

async function refreshChatGptState(): Promise<ChatGptStatusView | null> {
  let state: ChatGptStatusView;
  try {
    state = await chrome.runtime.sendMessage({ type: 'CHATGPT_STATUS' }) as ChatGptStatusView;
  } catch {
    return null;
  }
  chatgptConnect.hidden = state.connected && state.planUsageEnabled;
  chatgptSignOut.hidden = !state.connected;
  chatgptSwitch.hidden = !state.registered;
  chatgptUsage.hidden = !state.connected;
  chatgptConsent.hidden = !state.connected || state.planUsageEnabled;
  chatgptState.classList.remove('error', 'ok');
  if (state.connected && state.planUsageEnabled) {
    chatgptState.textContent = `Usando o plano ChatGPT${state.email ? ` · ${state.email}` : ''}.`;
    chatgptState.classList.add('ok');
  } else if (state.connected) {
    chatgptState.textContent = 'Conectado, mas o uso do plano não foi autorizado. Clique em “Ativar uso do plano”.';
    chatgptState.classList.add('error');
  } else if (state.needsReauth || state.registered) {
    chatgptState.textContent = `Conecte de novo${state.email ? ` (${state.email})` : ''}: as credenciais ficam só na memória do navegador.`;
  } else {
    chatgptState.textContent = 'Não conectado.';
  }
  return state;
}

async function startChatGpt(options: { newAccount?: boolean; forceConsent?: boolean } = {}): Promise<void> {
  chatgptConnect.disabled = true;
  try {
    const granted = await chrome.permissions.request({ origins: ['https://auth.openai.com/*', 'https://api.openai.com/*', 'http://127.0.0.1/*'] });
    if (!granted) {
      chatgptState.textContent = 'Permissão não concedida; nada foi enviado.';
      return;
    }
    const result = await chrome.runtime.sendMessage({ type: 'CHATGPT_SIGN_IN', ...options }) as { started?: boolean; error?: string };
    chatgptState.textContent = result?.started ? 'Abrimos o login da OpenAI em uma nova aba. Ao concluir, você volta para cá.' : result?.error ?? 'Não foi possível iniciar o login.';
  } finally {
    chatgptConnect.disabled = false;
  }
}

chatgptConnect.addEventListener('click', () => { void startChatGpt(); });
chatgptConsent.addEventListener('click', () => { void startChatGpt({ forceConsent: true }); });
chatgptSwitch.addEventListener('click', () => { void startChatGpt({ newAccount: true }); });
chatgptSignOut.addEventListener('click', async () => {
  const result = await chrome.runtime.sendMessage({ type: 'CHATGPT_SIGN_OUT' }) as { revocationConfirmed?: boolean };
  await refreshChatGptState();
  chatgptState.textContent = result?.revocationConfirmed === false
    ? 'Desconectado neste navegador, mas a revogação na OpenAI não foi confirmada. Você pode remover o acesso nas configurações do ChatGPT.'
    : 'Desconectado.';
});
$<HTMLButtonElement>('#chatgpt-welcome-ok').addEventListener('click', () => {
  chatgptWelcome.close();
  void chrome.storage.local.set({ chatgptWelcomeSeen: true });
});

/** Retorno do login (a aba volta para opções.html#chatgpt-connected ou #chatgpt-error=…). */
async function handleChatGptReturn(): Promise<void> {
  const hash = location.hash;
  if (!hash.startsWith('#chatgpt-')) return;
  history.replaceState(null, '', location.pathname);
  presetField.value = 'chatgpt';
  applyPreset(getPreset('chatgpt')!, true);
  const state = await refreshChatGptState();
  if (hash.startsWith('#chatgpt-error=')) {
    chatgptState.textContent = decodeURIComponent(hash.slice('#chatgpt-error='.length));
    chatgptState.classList.remove('ok');
    chatgptState.classList.add('error');
    return;
  }
  if (!state?.connected) return;
  await probe(true, true);
  if (model.value.trim() && savedConfig?.type !== 'chatgpt') {
    $<HTMLFormElement>('#settings').requestSubmit();
  }
  const seen = (await chrome.storage.local.get('chatgptWelcomeSeen')).chatgptWelcomeSeen;
  if (state.planUsageEnabled && !seen) chatgptWelcome.showModal();
}

setupCommandEditor();
void init();
