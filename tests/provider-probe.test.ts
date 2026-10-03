import { describe, expect, it, vi } from 'vitest';
import { probeProvider } from '../src/providers/probe.js';
import type { ProviderConfig } from '../src/providers/generate.js';

const jsonResponse = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('provider connection probe', () => {
  it('checks an OpenAI-compatible models endpoint without sending prompt text', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ data: [{ id: 'model-x' }] }));
    const config: ProviderConfig = { type: 'openai-compatible', baseUrl: 'https://api.example.test/v1', model: 'model-x', apiKey: 'test-key-only' };
    const result = await probeProvider(config, fetcher);
    expect(result).toEqual({ reachable: true, modelListed: true, message: 'Conexão confirmada; o modelo selecionado aparece na lista do endpoint.' });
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

  it('does not access the network for the fake provider', async () => {
    const fetcher = vi.fn<typeof fetch>();
    const config: ProviderConfig = { type: 'fake', baseUrl: '', model: 'demo' };
    await expect(probeProvider(config, fetcher)).resolves.toMatchObject({ reachable: true });
    expect(fetcher).not.toHaveBeenCalled();
  });
});
