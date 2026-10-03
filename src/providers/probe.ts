import { parseProviderBaseUrl } from '../core/provider-url.js';
import { listPlanModels } from './chatgpt/responses.js';
import { anthropicHeaders, type ProviderConfig } from './generate.js';

export interface ProbeResult {
  reachable: true;
  modelListed: boolean | null;
  message: string;
  models?: string[];
}

type Fetcher = typeof fetch;

function endpoint(base: string, suffix: string): string {
  const url = new URL(base);
  const path = url.pathname.replace(/\/+$/, '');
  if (!path.endsWith(suffix)) url.pathname = `${path}${suffix}`;
  return url.toString();
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

type ProbeKind = 'ollama' | 'openai-compatible' | 'anthropic';

export function listModelIds(payload: unknown, provider: ProbeKind): string[] | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  const record = payload as Record<string, unknown>;
  const candidates = provider === 'ollama' ? record.models : (record.data ?? record.models);
  if (!Array.isArray(candidates)) return null;
  return candidates.flatMap((candidate) => {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return [];
    const value = candidate as Record<string, unknown>;
    const id = provider === 'ollama' ? (value.name ?? value.model) : (value.id ?? value.name);
    return typeof id === 'string' ? [id.replace(/^models\//, '')] : [];
  });
}

export async function probeProvider(config: ProviderConfig, fetcher: Fetcher = fetch): Promise<ProbeResult> {
  if (config.type === 'fake') {
    return { reachable: true, modelListed: null, message: 'Demonstração ativa; nenhuma conexão de rede foi feita.' };
  }
  if (config.type === 'chatgpt') {
    const models = (await listPlanModels(config.accessToken, fetcher)).map((model) => model.slug);
    const modelListed = config.model ? models.includes(config.model) : null;
    return { reachable: true, modelListed, models, message: modelListed === false ? 'Conectado, mas este modelo não está disponível na sua assinatura.' : 'Conectado ao ChatGPT; seu plano está disponível.' };
  }
  const base = parseProviderBaseUrl(config.baseUrl).toString().replace(/\/$/, '');
  const model = config.model.trim();
  if (!model || model.length > 256) throw new Error('Informe um identificador de modelo válido antes de testar.');

  let url: string;
  let provider: ProbeKind;
  const headers: Record<string, string> = {};
  if (config.type === 'ollama') {
    provider = 'ollama';
    const apiBase = base.endsWith('/api') ? base : `${base}/api`;
    url = endpoint(apiBase, '/tags');
    if (config.apiKey?.trim()) headers.authorization = `Bearer ${config.apiKey.trim()}`;
  } else if (config.type === 'anthropic') {
    provider = 'anthropic';
    const versionBase = base.endsWith('/v1') ? base : `${base}/v1`;
    url = endpoint(versionBase, '/models');
    Object.assign(headers, anthropicHeaders(config.apiKey));
  } else {
    provider = 'openai-compatible';
    url = endpoint(base, '/models');
    if (config.apiKey?.trim()) headers.authorization = `Bearer ${config.apiKey.trim()}`;
  }

  let response: Response;
  try {
    response = await fetcher(url, {
      method: 'GET',
      headers,
      cache: 'no-store',
      credentials: 'omit',
      signal: AbortSignal.timeout(12_000)
    });
  } catch {
    throw new Error('Não foi possível alcançar o endpoint. Verifique URL, autorização de origem e disponibilidade do serviço.');
  }
  if (!response.ok) {
    try { await response.body?.cancel(); } catch { /* Suppress provider response details. */ }
    if (provider === 'ollama' && response.status === 403 && LOCAL_HOSTS.has(new URL(url).hostname)) {
      throw new Error('Ollama recusou a origem da extensão (HTTP 403). Inicie o Ollama com OLLAMA_ORIGINS=chrome-extension://* e tente novamente.');
    }
    if (response.status === 401 || response.status === 403) {
      throw new Error(`Endpoint recusou a credencial (HTTP ${response.status}). Confira a chave de API.`);
    }
    if (provider !== 'ollama' && (response.status === 404 || response.status === 405)) {
      return { reachable: true, modelListed: null, message: 'Endpoint respondeu, mas não oferece lista de modelos. A primeira geração confirmará o modelo configurado.' };
    }
    throw new Error(`Endpoint respondeu HTTP ${response.status}; o corpo da resposta foi omitido.`);
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    return { reachable: true, modelListed: null, message: 'Endpoint respondeu, mas não forneceu lista de modelos verificável; a primeira geração confirmará o modelo.' };
  }
  const models = listModelIds(payload, provider) ?? undefined;
  const modelListed = models === undefined ? null : models.includes(model);
  if (modelListed === true) return { reachable: true, modelListed, models, message: 'Conexão confirmada; o modelo selecionado aparece na lista do endpoint.' };
  if (modelListed === false) return { reachable: true, modelListed, models, message: provider === 'ollama'
    ? 'Ollama respondeu, mas esse identificador não aparece entre os modelos instalados.'
    : 'Endpoint respondeu, mas o modelo não aparece na lista. Confira o ID exato; alguns provedores não listam todos os modelos.' };
  return { reachable: true, modelListed: null, message: 'Endpoint respondeu; a API não expõe uma lista verificável. A primeira geração confirmará o modelo.' };
}
