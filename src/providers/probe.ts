import { parseProviderBaseUrl } from '../core/provider-url.js';
import type { ProviderConfig } from './generate.js';

export interface ProbeResult {
  reachable: true;
  modelListed: boolean | null;
  message: string;
}

type Fetcher = typeof fetch;

function endpoint(base: string, suffix: string): string {
  const url = new URL(base);
  const path = url.pathname.replace(/\/+$/, '');
  if (!path.endsWith(suffix)) url.pathname = `${path}${suffix}`;
  return url.toString();
}

function listedModel(payload: unknown, provider: 'ollama' | 'openai-compatible', selectedModel: string): boolean | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  const record = payload as Record<string, unknown>;
  const candidates = provider === 'ollama' ? record.models : (record.data ?? record.models);
  if (!Array.isArray(candidates)) return null;
  const ids = candidates.flatMap((candidate) => {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return [];
    const value = candidate as Record<string, unknown>;
    const id = provider === 'ollama' ? (value.name ?? value.model) : (value.id ?? value.name);
    return typeof id === 'string' ? [id] : [];
  });
  return ids.includes(selectedModel);
}

export async function probeProvider(config: ProviderConfig, fetcher: Fetcher = fetch): Promise<ProbeResult> {
  if (config.type === 'fake') {
    return { reachable: true, modelListed: null, message: 'Demonstração ativa; nenhuma conexão de rede foi feita.' };
  }
  const base = parseProviderBaseUrl(config.baseUrl).toString().replace(/\/$/, '');
  const model = config.model.trim();
  if (!model || model.length > 256) throw new Error('Informe um identificador de modelo válido antes de testar.');

  let url: string;
  let provider: 'ollama' | 'openai-compatible';
  const headers: Record<string, string> = {};
  if (config.type === 'ollama') {
    provider = 'ollama';
    const apiBase = base.endsWith('/api') ? base : `${base}/api`;
    url = endpoint(apiBase, '/tags');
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
    if (provider === 'openai-compatible' && (response.status === 404 || response.status === 405)) {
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
  const modelListed = listedModel(payload, provider, model);
  if (modelListed === true) return { reachable: true, modelListed, message: 'Conexão confirmada; o modelo selecionado aparece na lista do endpoint.' };
  if (modelListed === false) return { reachable: true, modelListed, message: provider === 'ollama'
    ? 'Ollama respondeu, mas esse identificador não aparece entre os modelos instalados.'
    : 'Endpoint respondeu, mas o modelo não aparece na lista. Confira o ID exato; alguns provedores não listam todos os modelos.' };
  return { reachable: true, modelListed: null, message: 'Endpoint respondeu; a API não expõe uma lista verificável. A primeira geração confirmará o modelo.' };
}
