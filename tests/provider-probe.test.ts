import { describe, expect, it, vi } from 'vitest';
import { probeProvider } from '../src/providers/probe.js';
import type { ProviderConfig } from '../src/providers/generate.js';

const jsonResponse = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('provider connection probe', () => {
  it('checks an OpenAI-compatible models endpoint without sending prompt text', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ data: [{ id: 'model-x' }] }));
    const config: ProviderConfig = { type: 'openai-compatible', baseUrl: 'https://api.example.test/v1', model: 'model-x', apiKey: 'test-key-only' };
    const result = await probeProvider(config, fetcher);
    expect(result).toEqual({ reachable: true, modelListed: true, models: ['model-x'], message: 'Conexão confirmada; o modelo selecionado aparece na lista do endpoint.' });
    expect(fetcher).toHaveBeenCalledWith('https://api.example.test/v1/models', expect.objectContaining({ method: 'GET' }));
    expect(fetcher.mock.calls[0]?.[1]?.body).toBeUndefined();
    expect(new Headers(fetcher.mock.calls[0]?.[1]?.headers).get('authorization')).toBe('Bearer test-key-only');
  });

  it('checks Ollama tags and reports when the selected model is not installed', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ models: [{ name: 'other:latest' }] }));
    const config: ProviderConfig = { type: 'ollama', baseUrl: 'http://127.0.0.1:11434', model: 'local:latest' };
    await expect(probeProvider(config, fetcher)).resolves.toMatchObject({ reachable: true, modelListed: false });
    expect(fetcher).toHaveBeenCalledWith('http://127.0.0.1:11434/api/tags', expect.objectContaining({ method: 'GET' }));
    expect(fetcher.mock.calls[0]?.[1]?.body).toBeUndefined();
  });

  it('treats an unsupported OpenAI-compatible model-list route as inconclusive, not as a failed endpoint', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response('route not supported', { status: 404 }));
    const config: ProviderConfig = { type: 'openai-compatible', baseUrl: 'https://api.example.test/v1', model: 'custom-model' };
    await expect(probeProvider(config, fetcher)).resolves.toMatchObject({ reachable: true, modelListed: null });
  });

  it('does not expose provider response bodies or API keys in probe failures', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response('test-key-only private detail', { status: 401 }));
    const config: ProviderConfig = { type: 'openai-compatible', baseUrl: 'https://api.example.test/v1', model: 'model-x', apiKey: 'test-key-only' };
    await expect(probeProvider(config, fetcher)).rejects.toThrow(/HTTP 401/);
    await expect(probeProvider(config, fetcher)).rejects.not.toThrow(/test-key-only|private detail/);
  });

  it('lists Anthropic models with the native headers and no prompt text', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ data: [{ id: 'claude-x', type: 'model' }] }));
    const config: ProviderConfig = { type: 'anthropic', baseUrl: 'https://api.anthropic.com', model: 'claude-x', apiKey: 'sk-ant-test' };
    await expect(probeProvider(config, fetcher)).resolves.toMatchObject({ modelListed: true, models: ['claude-x'] });
    expect(fetcher.mock.calls[0]?.[0]).toBe('https://api.anthropic.com/v1/models');
    const headers = new Headers(fetcher.mock.calls[0]?.[1]?.headers);
    expect(headers.get('x-api-key')).toBe('sk-ant-test');
    expect(headers.get('anthropic-version')).toBe('2023-06-01');
    expect(headers.get('anthropic-dangerous-direct-browser-access')).toBe('true');
    expect(headers.get('authorization')).toBeNull();
  });

  it('lists Ollama Cloud models with the bearer key', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ models: [{ name: 'gpt-oss:120b' }] }));
    await expect(probeProvider({ type: 'ollama', baseUrl: 'https://ollama.com', model: 'gpt-oss:120b', apiKey: 'k' }, fetcher)).resolves.toMatchObject({ modelListed: true });
    expect(fetcher.mock.calls[0]?.[0]).toBe('https://ollama.com/api/tags');
    expect(new Headers(fetcher.mock.calls[0]?.[1]?.headers).get('authorization')).toBe('Bearer k');
  });

  it('explains the Ollama origin restriction on HTTP 403', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 403 }));
    await expect(probeProvider({ type: 'ollama', baseUrl: 'http://127.0.0.1:11434', model: 'x' }, fetcher)).rejects.toThrow(/OLLAMA_ORIGINS/);
  });

  it('does not access the network for the fake provider', async () => {
    const fetcher = vi.fn<typeof fetch>();
    const config: ProviderConfig = { type: 'fake', baseUrl: '', model: 'demo' };
    await expect(probeProvider(config, fetcher)).resolves.toMatchObject({ reachable: true });
    expect(fetcher).not.toHaveBeenCalled();
  });
});
