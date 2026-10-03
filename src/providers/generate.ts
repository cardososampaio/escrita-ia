import { parseProviderBaseUrl } from '../core/provider-url.js';
import type { ChatMessage } from '../recipes/catalog.js';

export type ProviderConfig =
  | { type: 'fake'; baseUrl: ''; model: 'demo' }
  | { type: 'ollama'; baseUrl: string; model: string }
  | { type: 'openai-compatible'; baseUrl: string; model: string; apiKey?: string }
  | { type: 'anthropic'; baseUrl: string; model: string; apiKey?: string };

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
}

function normalizedBase(input: string): string {
  return parseProviderBaseUrl(input).toString().replace(/\/$/, '');
}

function endpoint(base: string, suffix: string): string {
  const url = new URL(base);
  const path = url.pathname.replace(/\/+$/, '');
  if (!path.endsWith(suffix)) url.pathname = `${path}${suffix}`;
  return url.toString();
}

function extractOpenAIContent(data: unknown): string {
  const record = data as { choices?: Array<{ delta?: { content?: unknown }; message?: { content?: unknown } }> };
  const choice = record?.choices?.[0];
  const value = choice?.delta?.content ?? choice?.message?.content;
  return typeof value === 'string' ? value : '';
}

async function readOpenAIStream(response: Response, onToken?: (token: string) => void): Promise<string> {
  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('text/event-stream')) {
    const data: unknown = await response.json();
    return extractOpenAIContent(data);
  }
  if (!response.body) throw new Error('O provedor não retornou um fluxo de resposta.');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let output = '';
  const consumeLine = (line: string): boolean => {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) return false;
    const data = trimmed.slice(5).trim();
    if (!data || data === '[DONE]') return data === '[DONE]';
    const token = extractOpenAIContent(JSON.parse(data));
    if (token) {
      output += token;
      onToken?.(token);
    }
    return false;
  };
  while (true) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    for (const line of lines) if (consumeLine(line)) return output;
    if (done) break;
  }
  if (buffer && consumeLine(buffer)) return output;
  throw new Error('O fluxo OpenAI-compatible terminou sem o marcador de conclusão [DONE].');
}

async function readOllamaStream(response: Response, onToken?: (token: string) => void): Promise<string> {
  if (!response.body) throw new Error('Ollama não retornou um fluxo de resposta.');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let output = '';
  let completed = false;
  const consumeLine = (line: string): void => {
    const trimmed = line.trim();
    if (!trimmed) return;
    const data = JSON.parse(trimmed) as { message?: { content?: unknown }; error?: string; done?: unknown };
    if (data.error) throw new Error(`Ollama: ${data.error}`);
    const token = typeof data.message?.content === 'string' ? data.message.content : '';
    if (token) {
      output += token;
      onToken?.(token);
    }
    if (data.done === true) completed = true;
  };
  while (true) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    for (const line of lines) consumeLine(line);
    if (done) break;
  }
  if (buffer) consumeLine(buffer);
  if (!completed) throw new Error('O fluxo do Ollama terminou antes do marcador de conclusão `done: true`.');
  return output;
}

async function readAnthropicStream(response: Response, onToken?: (token: string) => void): Promise<string> {
  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('text/event-stream')) {
    const data = await response.json() as { content?: Array<{ type?: string; text?: unknown }> };
    return (data.content ?? []).map((block) => block.type === 'text' && typeof block.text === 'string' ? block.text : '').join('');
  }
  if (!response.body) throw new Error('A Anthropic não retornou um fluxo de resposta.');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let output = '';
  let completed = false;
  const consumeLine = (line: string): void => {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) return;
    const data = JSON.parse(trimmed.slice(5).trim()) as { type?: string; delta?: { type?: string; text?: unknown } };
    if (data.type === 'error') throw new Error('A Anthropic interrompeu a resposta com um erro. Tente novamente.');
    if (data.type === 'content_block_delta' && data.delta?.type === 'text_delta' && typeof data.delta.text === 'string') {
      output += data.delta.text;
      onToken?.(data.delta.text);
    }
    if (data.type === 'message_stop') completed = true;
  };
  while (true) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    for (const line of lines) consumeLine(line);
    if (done) break;
  }
  if (buffer) consumeLine(buffer);
  if (!completed) throw new Error('O fluxo da Anthropic terminou antes do evento de conclusão message_stop.');
  return output;
}

export async function generateText(config: ProviderConfig, messages: ChatMessage[], options: GenerateOptions = {}): Promise<string> {
  if (config.type === 'fake') {
    const userText = messages.find((message) => message.role === 'user')?.content ?? '';
    let sourceText = userText;
    const jsonStart = userText.indexOf('\n');
    if (jsonStart >= 0) {
      try {
        const payload = JSON.parse(userText.slice(jsonStart + 1)) as { sourceText?: unknown };
        if (typeof payload.sourceText === 'string') sourceText = payload.sourceText;
      } catch { /* The demo provider may receive a plain test prompt. */ }
    }
    const demoText = `[DEMONSTRAÇÃO — SEM IA]\n${sourceText}`;
    const demo = userText.includes('<revisao>') ? `<revisao>${demoText}</revisao>` : demoText;
    options.onToken?.(demo);
    return demo;
  }
  const fetcher = options.fetcher ?? fetch;
  const base = normalizedBase(config.baseUrl);
  let url: string;
  let body: Record<string, unknown>;
  const headers: Record<string, string> = { 'content-type': 'application/json' };

  if (config.type === 'ollama') {
    const baseWithApi = base.endsWith('/api') ? base : `${base}/api`;
    url = endpoint(baseWithApi, '/chat');
    body = { model: config.model, messages, stream: true };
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
      messages: messages.filter((message) => message.role !== 'system').map((message) => ({ role: message.role, content: message.content }))
    };
    Object.assign(headers, anthropicHeaders(config.apiKey));
  } else {
    url = endpoint(base, '/chat/completions');
    body = { model: config.model, messages, stream: true, temperature: 0.2 };
    if (config.apiKey?.trim()) headers.authorization = `Bearer ${config.apiKey.trim()}`;
  }

  const response = await fetcher(url, { method: 'POST', headers, body: JSON.stringify(body), signal: options.signal });
  if (!response.ok) {
    try { await response.body?.cancel(); } catch { /* Ignore cleanup errors while reporting the HTTP status. */ }
    if (response.status === 401 || response.status === 403) throw new Error(`Provedor recusou a credencial (HTTP ${response.status}). Confira a chave de API nas opções${config.type === 'ollama' ? ' ou inicie o Ollama com OLLAMA_ORIGINS=chrome-extension://*' : ''}.`);
    throw new Error(`Provedor respondeu HTTP ${response.status}. Verifique a URL, as credenciais e os limites do provedor; o corpo da resposta foi omitido por segurança.`);
  }
  const output = config.type === 'ollama'
    ? await readOllamaStream(response, options.onToken)
    : config.type === 'anthropic'
      ? await readAnthropicStream(response, options.onToken)
      : await readOpenAIStream(response, options.onToken);
  if (!output.trim()) throw new Error('O provedor retornou uma resposta vazia.');
  return output;
}
