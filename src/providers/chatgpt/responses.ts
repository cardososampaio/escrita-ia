import type { ChatMessage } from '../../recipes/catalog.js';
import { API_BASE } from './constants.js';

type Fetcher = typeof fetch;

export class ChatGptRequestError extends Error {
  constructor(readonly code: string, message: string, readonly manageUsage = false) {
    super(message);
  }
}

/** Mensagens em pt-BR para os códigos documentados pela OpenAI. O corpo cru nunca é exibido. */
const MESSAGES: Record<string, { message: string; manageUsage?: boolean }> = {
  subscription_sharing_user_not_eligible: { message: 'Sua conta do ChatGPT não pode usar o plano neste app (plano ou região não elegível). Use outro provedor ou uma chave de API.' },
  subscription_sharing_usage_limit_exceeded: { message: 'Limite de uso atingido. Revise seu plano ou o limite deste app nas configurações do ChatGPT.', manageUsage: true },
  subscription_sharing_usage_unavailable: { message: 'O uso do plano está temporariamente indisponível. Tente de novo em instantes.' },
  subscription_sharing_user_unavailable: { message: 'O ChatGPT está temporariamente indisponível para esta conta. Tente de novo em instantes.' },
  subscription_sharing_route_not_supported: { message: 'Este tipo de requisição não é aceito pelo plano ChatGPT.' },
  subscription_sharing_invalid_user: { message: 'O ChatGPT não reconheceu a conta conectada. Desconecte e conecte de novo nas opções.' },
  subscription_sharing_unsupported_capability: { message: 'O modelo escolhido não aceita um dos parâmetros enviados.' },
  chatpass_v2_scope_not_authorized: { message: 'O uso do plano não foi autorizado nesta conexão. Nas opções, use “Ativar uso do plano”.' },
  chatpass_v2_invalid_authorization_context: { message: 'A autorização do plano ficou inválida. Conecte de novo nas opções.' }
};

function mapError(code: string | undefined, status: number): ChatGptRequestError {
  if (code && MESSAGES[code]) return new ChatGptRequestError(code, MESSAGES[code].message, Boolean(MESSAGES[code].manageUsage));
  if (status === 401) return new ChatGptRequestError('unauthorized', 'O ChatGPT não aceitou a credencial. Conecte de novo nas opções.');
  if (status === 403) return new ChatGptRequestError('forbidden', 'O ChatGPT recusou a requisição por política da conta ou região.');
  if (status === 429) return new ChatGptRequestError('rate_limited', MESSAGES.subscription_sharing_usage_limit_exceeded!.message, true);
  if (status === 503) return new ChatGptRequestError('unavailable', 'O ChatGPT está temporariamente indisponível. Tente de novo em instantes.');
  if (status === 404) return new ChatGptRequestError('not_found', 'Modelo não encontrado nesta conta. Escolha outro na lista de modelos.');
  return new ChatGptRequestError(code ?? `http_${status}`, `O ChatGPT respondeu HTTP ${status}.`);
}

/** Corpo do POST /v1/responses: store:false, stream:true, sistema só em `instructions`, sem campos proibidos. */
export function buildResponsesBody(model: string, messages: ChatMessage[], options: { fast?: boolean } = {}): Record<string, unknown> {
  const instructions = messages.filter((message) => message.role === 'system').map((message) => message.content).join('\n\n');
  const input = messages.filter((message) => message.role !== 'system').map((message) => ({ role: message.role, content: message.content }));
  const body: Record<string, unknown> = { model, input, store: false, stream: true };
  if (instructions) body.instructions = instructions;
  if (options.fast !== false) body.reasoning = { effort: 'low' };
  return body;
}

async function readError(response: Response): Promise<{ code?: string; param?: string }> {
  try {
    const data = await response.json() as { error?: { code?: unknown; param?: unknown } };
    return {
      code: typeof data.error?.code === 'string' ? data.error.code : undefined,
      param: typeof data.error?.param === 'string' ? data.error.param : undefined
    };
  } catch {
    return {};
  }
}

export async function streamResponse(accessToken: string, model: string, messages: ChatMessage[], options: {
  fast?: boolean;
  signal?: AbortSignal;
  onToken?: (token: string) => void;
  onReasoning?: (chunk: string) => void;
  fetcher?: Fetcher;
}): Promise<string> {
  const fetcher = options.fetcher ?? fetch;
  const body = buildResponsesBody(model, messages, { fast: options.fast });
  const send = (): Promise<Response> => fetcher(`${API_BASE}/responses`, {
    method: 'POST',
    headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json', accept: 'text/event-stream' },
    body: JSON.stringify(body),
    signal: options.signal,
    credentials: 'omit'
  });
  let response = await send();
  if (!response.ok) {
    const error = await readError(response);
    // Parâmetro não suportado (ex.: reasoning): remove e tenta uma única vez — nunca repete o mesmo corpo.
    if (response.status === 400 && error.code === 'subscription_sharing_unsupported_capability' && 'reasoning' in body) {
      delete body.reasoning;
      response = await send();
      if (!response.ok) throw mapError((await readError(response)).code, response.status);
    } else {
      throw mapError(error.code, response.status);
    }
  }
  if (!response.body) throw new ChatGptRequestError('no_stream', 'O ChatGPT não devolveu um fluxo de resposta.');

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let output = '';
  let completed = false;
  const handle = (data: Record<string, unknown>): void => {
    const type = data.type;
    if (type === 'response.output_text.delta' && typeof data.delta === 'string') {
      output += data.delta;
      options.onToken?.(data.delta);
    } else if ((type === 'response.reasoning_summary_text.delta' || type === 'response.reasoning_text.delta') && typeof data.delta === 'string') {
      options.onReasoning?.(data.delta);
    } else if (type === 'response.completed') {
      completed = true;
    } else if (type === 'response.failed' || type === 'error') {
      const nested = (data.response as { error?: { code?: unknown } } | undefined)?.error ?? (data.error as { code?: unknown } | undefined) ?? data;
      const code = typeof (nested as { code?: unknown }).code === 'string' ? (nested as { code: string }).code : undefined;
      throw mapError(code, code ? 400 : 500);
    } else if (type === 'response.incomplete') {
      throw new ChatGptRequestError('incomplete', 'A resposta do ChatGPT veio incompleta. Tente de novo ou escolha outro modelo.');
    }
  };
  const consume = (block: string): void => {
    const dataLines = block.split(/\r?\n/).filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trim());
    if (!dataLines.length) return;
    const payload = dataLines.join('\n');
    if (!payload || payload === '[DONE]') return;
    let data: Record<string, unknown>;
    try { data = JSON.parse(payload) as Record<string, unknown>; } catch { return; }
    handle(data);
  };
  while (true) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const blocks = buffer.split(/\r?\n\r?\n/);
    buffer = blocks.pop() ?? '';
    for (const block of blocks) consume(block);
    if (done) break;
  }
  if (buffer.trim()) consume(buffer);
  if (!completed) throw new ChatGptRequestError('incomplete', 'O fluxo do ChatGPT terminou antes de concluir a resposta.');
  return output;
}

/** GET /v1/models com o token do plano: mantém `visibility: "list"`, na ordem do servidor. */
export async function listPlanModels(accessToken: string, fetcher: Fetcher = fetch): Promise<Array<{ slug: string; displayName: string }>> {
  let response: Response;
  try {
    response = await fetcher(`${API_BASE}/models`, { headers: { authorization: `Bearer ${accessToken}`, accept: 'application/json' }, cache: 'no-store', credentials: 'omit' });
  } catch {
    throw new ChatGptRequestError('network', 'Não foi possível contatar a OpenAI.');
  }
  if (!response.ok) throw mapError((await readError(response)).code, response.status);
  const data = await response.json() as { models?: unknown; data?: unknown };
  const result: Array<{ slug: string; displayName: string }> = [];
  if (Array.isArray(data.models)) {
    for (const raw of data.models as Array<Record<string, unknown>>) {
      if (raw.visibility !== undefined && raw.visibility !== 'list') continue;
      if (typeof raw.slug !== 'string') continue;
      result.push({ slug: raw.slug, displayName: typeof raw.display_name === 'string' ? raw.display_name : raw.slug });
    }
  } else if (Array.isArray(data.data)) {
    for (const raw of data.data as Array<Record<string, unknown>>) {
      if (typeof raw.id === 'string') result.push({ slug: raw.id, displayName: raw.id });
    }
  }
  return result;
}
