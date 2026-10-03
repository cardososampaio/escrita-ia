import { describe, expect, it, vi } from 'vitest';
import { fastModeExtras, generateText, type ProviderConfig } from '../src/providers/generate.js';

const messages = [{ role: 'user' as const, content: 'Revise.' }];
const sse = (lines: string[]) => new Response(lines.join('\n'), { status: 200, headers: { 'content-type': 'text/event-stream' } });

describe('fast mode (minimum reasoning)', () => {
  it('disables DeepSeek thinking, which is on by default', () => {
    expect(fastModeExtras({ type: 'openai-compatible', baseUrl: 'https://api.deepseek.com', model: 'deepseek-flash' })).toEqual({ thinking: { type: 'disabled' } });
  });

  it('uses think:false on Ollama and the lowest level for gpt-oss, which only accepts levels', () => {
    expect(fastModeExtras({ type: 'ollama', baseUrl: 'https://ollama.com', model: 'kimi-k2.6' })).toEqual({ think: false });
    expect(fastModeExtras({ type: 'ollama', baseUrl: 'http://127.0.0.1:11434', model: 'gpt-oss:20b' })).toEqual({ think: 'low' });
  });

  it('asks the minimum reasoning effort from OpenAI reasoning models, Gemini, Groq and OpenRouter', () => {
    expect(fastModeExtras({ type: 'openai-compatible', baseUrl: 'https://api.openai.com/v1', model: 'gpt-5-mini' })).toEqual({ reasoning_effort: 'low' });
    expect(fastModeExtras({ type: 'openai-compatible', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4.1-mini' })).toEqual({});
    expect(fastModeExtras({ type: 'openai-compatible', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-2.5-flash' })).toEqual({ reasoning_effort: 'low' });
    expect(fastModeExtras({ type: 'openai-compatible', baseUrl: 'https://api.groq.com/openai/v1', model: 'qwen/qwen3-32b' })).toEqual({ reasoning_effort: 'none' });
    expect(fastModeExtras({ type: 'openai-compatible', baseUrl: 'https://openrouter.ai/api/v1', model: 'x' })).toEqual({ reasoning: { effort: 'low' } });
  });

  it('sends nothing extra when fast mode is off or for unknown endpoints', () => {
    expect(fastModeExtras({ type: 'openai-compatible', baseUrl: 'https://api.deepseek.com', model: 'deepseek-flash', fast: false })).toEqual({});
    expect(fastModeExtras({ type: 'openai-compatible', baseUrl: 'https://llm.example.org/v1', model: 'x' })).toEqual({});
    expect(fastModeExtras({ type: 'anthropic', baseUrl: 'https://api.anthropic.com', model: 'claude' })).toEqual({});
  });

  it('puts the extras in the request body', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(sse(['data: {"choices":[{"delta":{"content":"ok"}}]}', 'data: [DONE]']));
    await generateText({ type: 'openai-compatible', baseUrl: 'https://api.deepseek.com', model: 'deepseek-flash', apiKey: 'k' }, messages, { fetcher });
    expect(fetcher.mock.calls[0]?.[0]).toBe('https://api.deepseek.com/chat/completions');
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body)).thinking).toEqual({ type: 'disabled' });
  });

  it('retries once without the extras when the provider rejects them (HTTP 400)', async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('{"error":{"message":"Unrecognized request argument: reasoning_effort"}}', { status: 400 }))
      .mockResolvedValueOnce(sse(['data: {"choices":[{"delta":{"content":"ok"}}]}', 'data: [DONE]']));
    const config: ProviderConfig = { type: 'openai-compatible', baseUrl: 'https://api.openai.com/v1', model: 'o4-mini', apiKey: 'k' };
    await expect(generateText(config, messages, { fetcher })).resolves.toBe('ok');
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body)).reasoning_effort).toBeUndefined();
  });

  it('reports reasoning chunks and explains an answer made only of reasoning', async () => {
    const reasoning: string[] = [];
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(sse(['data: {"choices":[{"delta":{"reasoning_content":"pensando"}}]}', 'data: [DONE]']));
    const config: ProviderConfig = { type: 'openai-compatible', baseUrl: 'https://api.deepseek.com', model: 'deepseek-v4-pro', apiKey: 'k', fast: false };
    await expect(generateText(config, messages, { fetcher, onReasoning: (chunk) => reasoning.push(chunk) })).rejects.toThrow(/raciocinando/);
    expect(reasoning).toEqual(['pensando']);
  });

  it('reads Ollama thinking separately from the answer', async () => {
    const reasoning: string[] = [];
    const payload = '{"message":{"thinking":"hmm"},"done":false}\n{"message":{"content":"Texto."},"done":true}\n';
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(payload, { status: 200 }));
    await expect(generateText({ type: 'ollama', baseUrl: 'http://127.0.0.1:11434', model: 'm' }, messages, { fetcher, onReasoning: (chunk) => reasoning.push(chunk) })).resolves.toBe('Texto.');
    expect(reasoning).toEqual(['hmm']);
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body)).think).toBe(false);
  });

  it('shows a short provider message for a missing model (404)', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response('{"error":"model \\"kimi\\" not found"}', { status: 404 }));
    await expect(generateText({ type: 'ollama', baseUrl: 'https://ollama.com', model: 'kimi', apiKey: 'k' }, messages, { fetcher })).rejects.toThrow(/not found/);
  });
});
