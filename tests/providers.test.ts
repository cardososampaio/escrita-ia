import { describe, expect, it, vi } from 'vitest';
import { generateText, type ProviderConfig } from '../src/providers/generate.js';

const messages = [{ role: 'user' as const, content: 'Revise este trecho.' }];

describe('provider adapters', () => {
  it('streams OpenAI-compatible chat completion chunks', async () => {
    const config: ProviderConfig = { type: 'openai-compatible', baseUrl: 'https://api.example.test/v1', model: 'test-model', apiKey: 'secret-for-test' };
    const payload = [
      'data: {"choices":[{"delta":{"content":"Texto "}}]}',
      'data: {"choices":[{"delta":{"content":"revisto"}}]}',
      'data: [DONE]',
      ''
    ].join('\n');
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(payload, { status: 200, headers: { 'content-type': 'text/event-stream' } }));
    const chunks: string[] = [];

    const result = await generateText(config, messages, { fetcher, onToken: (token) => chunks.push(token) });

    expect(result).toBe('Texto revisto');
    expect(chunks).toEqual(['Texto ', 'revisto']);
    expect(fetcher.mock.calls[0]?.[0]).toBe('https://api.example.test/v1/chat/completions');
    expect(new Headers(fetcher.mock.calls[0]?.[1]?.headers).get('authorization')).toBe('Bearer secret-for-test');
  });

  it('parses Ollama NDJSON and sends the selected model', async () => {
    const config: ProviderConfig = { type: 'ollama', baseUrl: 'http://127.0.0.1:11434', model: 'local-model' };
    const payload = [
      '{"message":{"content":"Resumo "},"done":false}',
      '{"message":{"content":"fiel"},"done":true}',
      ''
    ].join('\n');
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(payload, { status: 200 }));
    const result = await generateText(config, messages, { fetcher });

    expect(result).toBe('Resumo fiel');
    expect(fetcher.mock.calls[0]?.[0]).toBe('http://127.0.0.1:11434/api/chat');
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body)).model).toBe('local-model');
  });

  it('rejects an OpenAI-compatible stream that ends before the completion marker', async () => {
    const config: ProviderConfig = { type: 'openai-compatible', baseUrl: 'https://api.example.test/v1', model: 'test-model' };
    const payload = 'data: {"choices":[{"delta":{"content":"partial"}}]}\n';
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(payload, { status: 200, headers: { 'content-type': 'text/event-stream' } }));

    await expect(generateText(config, messages, { fetcher })).rejects.toThrow(/marcador de conclusão/);
  });

  it('accepts an OpenAI completion marker in the final unterminated SSE line', async () => {
    const config: ProviderConfig = { type: 'openai-compatible', baseUrl: 'https://api.example.test/v1', model: 'test-model' };
    const payload = 'data: {"choices":[{"delta":{"content":"final"}}]}\ndata: [DONE]';
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(payload, { status: 200, headers: { 'content-type': 'text/event-stream' } }));

    await expect(generateText(config, messages, { fetcher })).resolves.toBe('final');
  });

  it('streams the native Anthropic Messages API and moves system prompts to the system field', async () => {
    const config: ProviderConfig = { type: 'anthropic', baseUrl: 'https://api.anthropic.com', model: 'claude-x', apiKey: 'sk-ant-test' };
    const payload = [
      'event: message_start', 'data: {"type":"message_start","message":{}}', '',
      'event: content_block_delta', 'data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Olá "}}', '',
      'event: content_block_delta', 'data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"mundo"}}', '',
      'event: message_stop', 'data: {"type":"message_stop"}', ''
    ].join('\n');
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(payload, { status: 200, headers: { 'content-type': 'text/event-stream' } }));
    const result = await generateText(config, [{ role: 'system', content: 'Regras.' }, ...messages], { fetcher });
    expect(result).toBe('Olá mundo');
    expect(fetcher.mock.calls[0]?.[0]).toBe('https://api.anthropic.com/v1/messages');
    const body = JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body));
    expect(body.system).toBe('Regras.');
    expect(body.messages).toEqual([{ role: 'user', content: 'Revise este trecho.' }]);
    expect(body.max_tokens).toBeGreaterThan(0);
    expect(new Headers(fetcher.mock.calls[0]?.[1]?.headers).get('x-api-key')).toBe('sk-ant-test');
  });

  it('rejects an Anthropic stream without message_stop', async () => {
    const config: ProviderConfig = { type: 'anthropic', baseUrl: 'https://api.anthropic.com', model: 'claude-x', apiKey: 'k' };
    const payload = 'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"parcial"}}\n';
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(payload, { status: 200, headers: { 'content-type': 'text/event-stream' } }));
    await expect(generateText(config, messages, { fetcher })).rejects.toThrow(/message_stop/);
  });

  it('authenticates Ollama Cloud with a bearer key on the native chat API', async () => {
    const config: ProviderConfig = { type: 'ollama', baseUrl: 'https://ollama.com', model: 'gpt-oss:120b', apiKey: 'ollama-key' };
    const payload = '{"message":{"content":"ok"},"done":true}\n';
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(payload, { status: 200 }));
    await expect(generateText(config, messages, { fetcher })).resolves.toBe('ok');
    expect(fetcher.mock.calls[0]?.[0]).toBe('https://ollama.com/api/chat');
    expect(new Headers(fetcher.mock.calls[0]?.[1]?.headers).get('authorization')).toBe('Bearer ollama-key');
  });

  it('does not send an authorization header to a local Ollama without key', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response('{"message":{"content":"ok"},"done":true}\n', { status: 200 }));
    await generateText({ type: 'ollama', baseUrl: 'http://127.0.0.1:11434', model: 'm' }, messages, { fetcher });
    expect(new Headers(fetcher.mock.calls[0]?.[1]?.headers).get('authorization')).toBeNull();
  });

  it('rejects remote HTTP provider URLs before making a request', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: 'unexpected' } }] }), { status: 200, headers: { 'content-type': 'application/json' } }));
    const config: ProviderConfig = { type: 'openai-compatible', baseUrl: 'http://api.example.test/v1', model: 'test-model' };

    await expect(generateText(config, messages, { fetcher })).rejects.toThrow(/HTTPS/);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('rejects query strings in provider base URLs before making a request', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: 'unexpected' } }] }), { status: 200, headers: { 'content-type': 'application/json' } }));
    const config: ProviderConfig = { type: 'openai-compatible', baseUrl: 'https://api.example.test/v1?route=other', model: 'test-model' };

    await expect(generateText(config, messages, { fetcher })).rejects.toThrow(/parâmetros/);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('does not expose the provider error body to the extension UI', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response('PROMPT_ECHO_SECRET', { status: 500 }));
    const config: ProviderConfig = { type: 'openai-compatible', baseUrl: 'https://api.example.test/v1', model: 'test-model' };

    const result = generateText(config, messages, { fetcher });
    await expect(result).rejects.toThrow(/HTTP 500/);
    await expect(result).rejects.not.toThrow(/PROMPT_ECHO_SECRET/);
  });
});
