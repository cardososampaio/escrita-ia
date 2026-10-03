import { parseProviderBaseUrl } from '../core/provider-url.js';
import type { ChatMessage } from '../recipes/catalog.js';
import { streamResponse } from './chatgpt/responses.js';

interface CommonOptions {
  /** Desliga o "raciocínio" (thinking) quando o provedor permite. Padrão: true. */
  fast?: boolean;
}

export type ProviderConfig =
  | { type: 'fake'; baseUrl: ''; model: 'demo' }
  | ({ type: 'ollama'; baseUrl: string; model: string; apiKey?: string } & CommonOptions)
  | ({ type: 'openai-compatible'; baseUrl: string; model: string; apiKey?: string } & CommonOptions)
  | ({ type: 'anthropic'; baseUrl: string; model: string; apiKey?: string } & CommonOptions)
  /** Assinatura ChatGPT via "Sign in with ChatGPT" (token OAuth do plano, nunca chave de API). */
  | ({ type: 'chatgpt'; baseUrl: ''; model: string; accessToken: string } & CommonOptions);

export const ANTHROPIC_VERSION = '2023-06-01';

/** Headers da API nativa da Anthropic. O último é exigido porque o service worker envia Origin chrome-extension://. */
export function anthropicHeaders(apiKey: string | undefined): Record<string, string> {
  const headers: Record<string, string> = {
    'anthropic-version': ANTHROPIC_VERSION,
    'anthropic-dangerous-direct-browser-access': 'true'
  };
  if (apiKey?.trim()) headers['x-api-key'] = apiKey.trim();
  return headers;
}

export interface GenerateOptions {
  fetcher?: typeof fetch;
  signal?: AbortSignal;
  onToken?: (token: string) => void;
  /** Chamado com trechos do "raciocínio" do modelo (não exibidos; servem para o status de espera). */
  onReasoning?: (chunk: string) => void;
}

type Sink = { onToken?: (token: string) => void; onReasoning?: (chunk: string) => void };

function normalizedBase(input: string): string {
  return parseProviderBaseUrl(input).toString().replace(/\/$/, '');
}

function endpoint(base: string, suffix: string): string {
  const url = new URL(base);
  const path = url.pathname.replace(/\/+$/, '');
  if (!path.endsWith(suffix)) url.pathname = `${path}${suffix}`;
  return url.toString();
}

/**
 * Parâmetros para respostas rápidas: desligar o raciocínio ou, quando o modelo só oferece níveis,
 * pedir o nível mínimo. Se um provedor recusar o parâmetro (HTTP 400/422), generateText repete a
 * requisição uma vez sem ele.
 * - DeepSeek: raciocínio ligado por padrão (esforço alto) → `thinking: {type: 'disabled'}`.
 * - Ollama (local e Cloud): `think: false`; gpt-oss só aceita níveis → `think: 'low'`.
 * - OpenAI (famílias o* e gpt-5*), Gemini, Groq (gpt-oss/qwen): `reasoning_effort` no nível mínimo.
 * - OpenRouter: `reasoning: {effort: 'low'}` (ignorado por modelos sem raciocínio).
 * - Anthropic: o raciocínio já vem desligado por padrão.
 */
export function fastModeExtras(config: Exclude<ProviderConfig, { type: 'fake' }>): Record<string, unknown> {
  if (config.fast === false) return {};
  const model = config.model.toLowerCase();
  if (config.type === 'ollama') return { think: model.startsWith('gpt-oss') ? 'low' : false };
  if (config.type !== 'openai-compatible') return {};
  let host = '';
  try { host = new URL(config.baseUrl).hostname; } catch { /* URL validada antes */ }
  if (host === 'api.deepseek.com') return { thinking: { type: 'disabled' } };
  if (host === 'api.openai.com') return /^(o\d|gpt-5)/.test(model) ? { reasoning_effort: 'low' } : {};
  if (host === 'generativelanguage.googleapis.com') return /gemini-(2\.5|[3-9])/.test(model) ? { reasoning_effort: 'low' } : {};
  if (host === 'openrouter.ai') return { reasoning: { effort: 'low' } };
  if (host === 'api.groq.com') {
    if (model.includes('gpt-oss')) return { reasoning_effort: 'low' };
    if (model.includes('qwen3')) return { reasoning_effort: 'none' };
  }
  return {};
}

function openAIDelta(data: unknown): { content: string; reasoning: string } {
  const record = data as { choices?: Array<{ delta?: Record<string, unknown>; message?: Record<string, unknown> }> };
  const choice = record?.choices?.[0];
  const part = choice?.delta ?? choice?.message ?? {};
  const content = typeof part.content === 'string' ? part.content : '';
  const reasoningValue = part.reasoning_content ?? part.reasoning;
  return { content, reasoning: typeof reasoningValue === 'string' ? reasoningValue : '' };
}

async function readLines(response: Response, consume: (line: string) => boolean | void): Promise<boolean> {
  if (!response.body) throw new Error('O provedor não retornou um fluxo de resposta.');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  while (true) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    for (const line of lines) if (consume(line) === true) return true;
    if (done) break;
  }
  return Boolean(buffer && consume(buffer) === true);
}

async function readOpenAIStream(response: Response, sink: Sink): Promise<{ output: string; reasoned: boolean }> {
  let output = '';
  let reasoned = false;
  const take = (data: unknown): void => {
    const { content, reasoning } = openAIDelta(data);
    if (reasoning) { reasoned = true; sink.onReasoning?.(reasoning); }
    if (content) { output += content; sink.onToken?.(content); }
  };
  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('text/event-stream')) {
    take(await response.json());
    return { output, reasoned };
  }
  const finished = await readLines(response, (line) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) return false;
    const data = trimmed.slice(5).trim();
    if (!data || data === '[DONE]') return data === '[DONE]';
    take(JSON.parse(data));
    return false;
  });
  if (!finished) throw new Error('O fluxo OpenAI-compatible terminou sem o marcador de conclusão [DONE].');
  return { output, reasoned };
}

async function readOllamaStream(response: Response, sink: Sink): Promise<{ output: string; reasoned: boolean }> {
  let output = '';
  let reasoned = false;
  let completed = false;
  await readLines(response, (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    const data = JSON.parse(trimmed) as { message?: { content?: unknown; thinking?: unknown }; error?: string; done?: unknown };
    if (data.error) throw new Error(`Ollama: ${String(data.error).slice(0, 200)}`);
    if (typeof data.message?.thinking === 'string' && data.message.thinking) { reasoned = true; sink.onReasoning?.(data.message.thinking); }
    const token = typeof data.message?.content === 'string' ? data.message.content : '';
    if (token) { output += token; sink.onToken?.(token); }
    if (data.done === true) completed = true;
  });
  if (!completed) throw new Error('O fluxo do Ollama terminou antes do marcador de conclusão `done: true`.');
  return { output, reasoned };
}

async function readAnthropicStream(response: Response, sink: Sink): Promise<{ output: string; reasoned: boolean }> {
  let output = '';
  let reasoned = false;
  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('text/event-stream')) {
    const data = await response.json() as { content?: Array<{ type?: string; text?: unknown }> };
    output = (data.content ?? []).map((block) => block.type === 'text' && typeof block.text === 'string' ? block.text : '').join('');
    return { output, reasoned };
  }
  let completed = false;
  await readLines(response, (line) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) return;
    const data = JSON.parse(trimmed.slice(5).trim()) as { type?: string; delta?: { type?: string; text?: unknown; thinking?: unknown } };
    if (data.type === 'error') throw new Error('A Anthropic interrompeu a resposta com um erro. Tente novamente.');
    if (data.type === 'content_block_delta' && data.delta?.type === 'thinking_delta' && typeof data.delta.thinking === 'string') {
      reasoned = true;
      sink.onReasoning?.(data.delta.thinking);
    }
    if (data.type === 'content_block_delta' && data.delta?.type === 'text_delta' && typeof data.delta.text === 'string') {
      output += data.delta.text;
      sink.onToken?.(data.delta.text);
    }
    if (data.type === 'message_stop') completed = true;
  });
  if (!completed) throw new Error('O fluxo da Anthropic terminou antes do evento de conclusão message_stop.');
  return { output, reasoned };
}

/**
 * Extrai uma mensagem curta de erro do provedor (ex.: "model 'x' not found") para 400/404/422.
 * Corpos longos ou de outros status são descartados: podem repetir o prompt.
 */
async function providerErrorHint(response: Response): Promise<string> {
  if (![400, 404, 422].includes(response.status)) return '';
  try {
    const text = (await response.text()).slice(0, 2_000);
    const parsed = JSON.parse(text) as { error?: unknown; message?: unknown };
    const error = parsed.error;
    const message = typeof error === 'string' ? error
      : error && typeof error === 'object' && typeof (error as { message?: unknown }).message === 'string' ? (error as { message: string }).message
      : typeof parsed.message === 'string' ? parsed.message : '';
    return message ? ` Mensagem do provedor: “${message.replace(/\s+/g, ' ').slice(0, 160)}”.` : '';
  } catch {
    return '';
  }
}

export async function generateText(config: ProviderConfig, messages: ChatMessage[], options: GenerateOptions = {}): Promise<string> {
  if (config.type === 'fake') {
    const allText = messages.map((message) => message.content).join('\n');
    const userText = messages.filter((message) => message.role === 'user').map((message) => message.content).join('\n');
    const delimited = userText.match(/<trecho>\n([\s\S]*?)\n<\/trecho>/);
    const sourceText = delimited ? delimited[1]! : userText;
    const demoText = `[DEMONSTRAÇÃO — SEM IA]\n${sourceText}`;
    const demo = allText.includes('<revisao>') ? `<revisao>${demoText}</revisao>` : allText.includes('<resposta>') ? `<resposta>${demoText}</resposta>` : demoText;
    options.onToken?.(demo);
    return demo;
  }
  if (config.type === 'chatgpt') {
    const output = await streamResponse(config.accessToken, config.model, messages, { fast: config.fast, signal: options.signal, onToken: options.onToken, onReasoning: options.onReasoning, fetcher: options.fetcher });
    if (!output.trim()) throw new Error('O ChatGPT retornou uma resposta vazia.');
    return output;
  }
  const fetcher = options.fetcher ?? fetch;
  const base = normalizedBase(config.baseUrl);
  let url: string;
  let body: Record<string, unknown>;
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  const extras = fastModeExtras(config);

  if (config.type === 'ollama') {
    const baseWithApi = base.endsWith('/api') ? base : `${base}/api`;
    url = endpoint(baseWithApi, '/chat');
    body = { model: config.model, messages, stream: true, ...extras };
    if (config.apiKey?.trim()) headers.authorization = `Bearer ${config.apiKey.trim()}`;
  } else if (config.type === 'anthropic') {
    const baseWithVersion = base.endsWith('/v1') ? base : `${base}/v1`;
    url = endpoint(baseWithVersion, '/messages');
    const system = messages.filter((message) => message.role === 'system').map((message) => message.content).join('\n\n');
    body = {
      model: config.model,
      max_tokens: 8192,
      stream: true,
      temperature: 0.2,
      ...(system ? { system } : {}),
      messages: messages.filter((message) => message.role !== 'system').map((message) => ({ role: message.role, content: message.content })),
      ...extras
    };
    Object.assign(headers, anthropicHeaders(config.apiKey));
  } else {
    url = endpoint(base, '/chat/completions');
    body = { model: config.model, messages, stream: true, temperature: 0.2, ...extras };
    if (config.apiKey?.trim()) headers.authorization = `Bearer ${config.apiKey.trim()}`;
  }

  let response = await fetcher(url, { method: 'POST', headers, body: JSON.stringify(body), signal: options.signal });
  if ((response.status === 400 || response.status === 422) && Object.keys(extras).length) {
    // O provedor/modelo não aceita o parâmetro de raciocínio: repete uma vez sem ele.
    try { await response.body?.cancel(); } catch { /* ignorar */ }
    for (const key of Object.keys(extras)) delete body[key];
    response = await fetcher(url, { method: 'POST', headers, body: JSON.stringify(body), signal: options.signal });
  }
  if (!response.ok) {
    const hint = await providerErrorHint(response);
    try { await response.body?.cancel(); } catch { /* corpo já consumido ou indisponível */ }
    if (response.status === 401 || response.status === 403) {
      const local = config.type === 'ollama' && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(new URL(base).hostname);
      throw new Error(`Provedor recusou a credencial (HTTP ${response.status}). ${local ? 'Recarregue a extensão e tente de novo.' : 'Confira a chave de API nas opções.'}`);
    }
    if (response.status === 404) throw new Error(`Modelo ou endereço não encontrado (HTTP 404). Confira o ID do modelo nas opções (use “Listar modelos”).${hint}`);
    if (response.status === 429) throw new Error('O provedor limitou as requisições (HTTP 429): limite de uso ou créditos. Aguarde ou confira seu plano.');
    throw new Error(`Provedor respondeu HTTP ${response.status}.${hint || ' Verifique a URL, o modelo e os limites do provedor.'}`);
  }
  const sink: Sink = { onToken: options.onToken, onReasoning: options.onReasoning };
  const { output, reasoned } = config.type === 'ollama'
    ? await readOllamaStream(response, sink)
    : config.type === 'anthropic'
      ? await readAnthropicStream(response, sink)
      : await readOpenAIStream(response, sink);
  if (!output.trim()) {
    throw new Error(reasoned
      ? 'O modelo gastou a resposta inteira “raciocinando” e não devolveu texto. Ative “Respostas rápidas” nas opções ou escolha outro modelo.'
      : 'O provedor retornou uma resposta vazia.');
  }
  return output;
}
