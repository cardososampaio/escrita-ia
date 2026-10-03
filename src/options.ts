import { decideApiKeyAction } from './core/provider-key.js';
import { parseProviderBaseUrl } from './core/provider-url.js';
import { saveProviderSettings, type ProviderSettingsConfig, type ProviderSettingsStorage } from './core/provider-settings.js';
import { probeProvider } from './providers/probe.js';
import type { ProviderConfig } from './providers/generate.js';

export {};

type Config = ProviderSettingsConfig;

const form = document.querySelector<HTMLFormElement>('#settings')!;
const provider = document.querySelector<HTMLSelectElement>('#provider')!;
const baseUrl = document.querySelector<HTMLInputElement>('#base-url')!;
const model = document.querySelector<HTMLInputElement>('#model')!;
const networkFields = document.querySelector<HTMLDivElement>('#network-fields')!;
const apiKey = document.querySelector<HTMLInputElement>('#api-key')!;
const keyFields = document.querySelector<HTMLDivElement>('#key-fields')!;
const keyState = document.querySelector<HTMLParagraphElement>('#key-state')!;
const status = document.querySelector<HTMLParagraphElement>('#status')!;
const testProviderButton = document.querySelector<HTMLButtonElement>('#test-provider')!;
const testStatus = document.querySelector<HTMLParagraphElement>('#test-status')!;
const clearKeyButton = document.querySelector<HTMLButtonElement>('#clear-key')!;
const docsConnectButton = document.querySelector<HTMLButtonElement>('#docs-connect')!;
const docsStatus = document.querySelector<HTMLParagraphElement>('#docs-status')!;
const DOCS_SCOPE = 'https://www.googleapis.com/auth/documents';

function docsOAuthSettings(): { client_id?: string; scopes?: string[] } | undefined {
  return (chrome.runtime.getManifest() as unknown as { oauth2?: { client_id?: string; scopes?: string[] } }).oauth2;
}

function googleTokenValue(result: string | { token?: string }): string {
  return typeof result === 'string' ? result : result.token ?? '';
}

async function refreshDocsStatus(): Promise<void> {
  const oauth = docsOAuthSettings();
  if (!oauth?.client_id || !oauth.scopes?.includes(DOCS_SCOPE)) {
    docsStatus.textContent = 'Docs API não habilitada nesta build. Gere-a com GOOGLE_OAUTH_CLIENT_ID conforme docs/GOOGLE_DOCS_SETUP.md.';
    return;
  }
  try {
    const granted = await chrome.permissions.contains({ origins: ['https://docs.googleapis.com/*'] });
    if (!granted) {
      docsStatus.textContent = 'A autorização da API ainda não foi concedida.';
      return;
    }
    const token = googleTokenValue(await chrome.identity.getAuthToken({ interactive: false }));
    docsStatus.textContent = token ? 'Conta Google conectada nesta sessão.' : 'Conecte sua conta para habilitar o fluxo direto.';
  } catch {
    docsStatus.textContent = 'Conecte sua conta Google para habilitar o fluxo direto.';
  }
}

async function connectGoogleDocs(): Promise<void> {
  const oauth = docsOAuthSettings();
  if (!oauth?.client_id || !oauth.scopes?.includes(DOCS_SCOPE)) {
    docsStatus.textContent = 'Esta build ainda não tem OAuth do Google configurado. Consulte docs/GOOGLE_DOCS_SETUP.md.';
    return;
  }
  docsConnectButton.disabled = true;
  docsStatus.textContent = 'Solicitando autorização para Google Docs…';
  try {
    const granted = await chrome.permissions.request({ origins: ['https://docs.googleapis.com/*'] });
    if (!granted) {
      docsStatus.textContent = 'Acesso à API recusado; nenhuma solicitação de documento será feita.';
      return;
    }
    const token = googleTokenValue(await chrome.identity.getAuthToken({ interactive: true }));
    docsStatus.textContent = token ? 'Conta Google conectada. Você ainda precisará colar a seleção do Docs na extensão.' : 'O Google não retornou uma autorização. Tente novamente.';
  } catch {
    docsStatus.textContent = 'Não foi possível conectar. Confira OAuth Client ID, Google Docs API e a conta autorizada.';
  } finally {
    docsConnectButton.disabled = false;
  }
}

docsConnectButton.addEventListener('click', () => { void connectGoogleDocs(); });

const settingsStorage: ProviderSettingsStorage = {
  readApiKey: async () => (await chrome.storage.session.get('providerApiKey')).providerApiKey,
  writeApiKey: async (key) => { await chrome.storage.session.set({ providerApiKey: key }); },
  clearApiKey: async () => { await chrome.storage.session.remove('providerApiKey'); },
  writeConfig: async (config) => { await chrome.storage.local.set({ providerConfig: config }); }
};

function updateProviderFields(): void {
  const isOpenAI = provider.value === 'openai-compatible';
  const isFake = provider.value === 'fake';
  keyFields.hidden = !isOpenAI;
  networkFields.hidden = isFake;
  baseUrl.required = !isFake;
  model.required = !isFake;
  if (isFake) {
    baseUrl.value = '';
    model.value = 'demo';
    return;
  }
  if (provider.value === 'ollama' && (!baseUrl.value || baseUrl.value.startsWith('https://api.openai.com'))) baseUrl.value = 'http://127.0.0.1:11434';
  if (isOpenAI && (!baseUrl.value || baseUrl.value.includes('11434'))) baseUrl.value = 'https://api.openai.com/v1';
}

async function testProviderConnection(): Promise<void> {
  testProviderButton.disabled = true;
  testStatus.textContent = 'Testando endpoint sem enviar texto de usuário…';
  try {
    if (provider.value === 'fake') {
      const result = await probeProvider({ type: 'fake', baseUrl: '', model: 'demo' });
      testStatus.textContent = result.message;
      return;
    }
    const parsed = parseProviderBaseUrl(baseUrl.value.trim());
    const selectedModel = model.value.trim();
    if (!selectedModel) throw new Error('Informe o ID exato do modelo antes de testar.');
    const granted = await chrome.permissions.request({ origins: [`${parsed.origin}/*`] });
    if (!granted) {
      testStatus.textContent = 'Permissão não concedida; nenhuma requisição foi enviada.';
      return;
    }

    let config: ProviderConfig;
    if (provider.value === 'ollama') {
      config = { type: 'ollama', baseUrl: parsed.toString(), model: selectedModel };
    } else {
      let key = apiKey.value.trim();
      if (!key) {
        const saved = await chrome.storage.local.get('providerConfig');
        const savedConfig = saved.providerConfig as Config | undefined;
        const savedKey = (await chrome.storage.session.get('providerApiKey')).providerApiKey;
        if (savedConfig?.type === 'openai-compatible' && savedConfig.baseUrl.replace(/\/$/, '') === parsed.toString().replace(/\/$/, '') && typeof savedKey === 'string') key = savedKey;
      }
      config = { type: 'openai-compatible', baseUrl: parsed.toString(), model: selectedModel, apiKey: key || undefined };
    }
    const result = await probeProvider(config);
    testStatus.textContent = result.message;
  } catch (error) {
    testStatus.textContent = error instanceof Error ? error.message : 'Falha ao testar o endpoint.';
  } finally {
    testProviderButton.disabled = false;
  }
}

testProviderButton.addEventListener('click', () => { void testProviderConnection(); });

async function refresh(): Promise<void> {
  const saved = await chrome.storage.local.get('providerConfig');
  const config = saved.providerConfig as Config | undefined;
  if (config) {
    provider.value = config.type;
    baseUrl.value = config.baseUrl;
    model.value = config.model;
  } else {
    baseUrl.value = 'http://127.0.0.1:11434';
  }
  const key = (await chrome.storage.session.get('providerApiKey')).providerApiKey;
  keyState.textContent = key ? 'Uma chave está configurada para esta sessão. O valor não é exibido.' : 'Nenhuma chave está configurada nesta sessão.';
  updateProviderFields();
}

provider.addEventListener('change', updateProviderFields);
clearKeyButton.addEventListener('click', async () => {
  try {
    await settingsStorage.clearApiKey();
    apiKey.value = '';
    keyState.textContent = 'Chave removida desta sessão.';
  } catch {
    status.textContent = 'Não foi possível remover a chave desta sessão. A configuração não foi alterada.';
  }
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  status.textContent = '';
  if (provider.value === 'fake') {
    const config: Config = { type: 'fake', baseUrl: '', model: 'demo' };
    try {
      await saveProviderSettings(settingsStorage, config, 'remove', '');
      keyState.textContent = 'Nenhuma chave está configurada nesta sessão.';
      status.textContent = 'Modo de demonstração salvo. Nenhuma IA será consultada e nenhum texto sairá do navegador.';
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : String(error);
    }
    return;
  }

  let parsed: URL;
  try {
    parsed = parseProviderBaseUrl(baseUrl.value.trim());
    if (!model.value.trim()) throw new Error('Informe o ID exato do modelo no provedor.');
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : String(error);
    return;
  }
  const originPattern = `${parsed.origin}/*`;
  status.textContent = `Solicitando permissão somente para ${parsed.origin}…`;
  const granted = await chrome.permissions.request({ origins: [originPattern] });
  if (!granted) {
    status.textContent = 'Permissão não concedida; a configuração não foi salva.';
    return;
  }

  const config: Config = { type: provider.value as 'ollama' | 'openai-compatible', baseUrl: parsed.toString().replace(/\/$/, ''), model: model.value.trim() };
  const saved = await chrome.storage.local.get('providerConfig');
  const previousConfig = saved.providerConfig as Config | undefined;
  const keyAction = decideApiKeyAction(previousConfig, config, apiKey.value);
  try {
    await saveProviderSettings(settingsStorage, config, keyAction, apiKey.value);
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : String(error);
    return;
  }
  if (keyAction === 'replace') apiKey.value = '';
  if (config.type === 'openai-compatible') {
    const hasSessionKey = Boolean((await chrome.storage.session.get('providerApiKey')).providerApiKey);
    keyState.textContent = hasSessionKey
      ? 'Uma chave está configurada para esta sessão. O valor não é exibido.'
      : 'Nenhuma chave está configurada nesta sessão. Se o endpoint exigir autenticação, informe uma chave.';
  } else {
    keyState.textContent = 'Ollama não utiliza chave nesta configuração.';
  }
  status.textContent = 'Configuração salva. O texto só será enviado quando você iniciar uma tarefa.';
});

void refresh();
void refreshDocsStatus();
