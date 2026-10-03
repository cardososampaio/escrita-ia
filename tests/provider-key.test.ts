import { describe, expect, it } from 'vitest';
import { decideApiKeyAction } from '../src/core/provider-key.js';

const current = { type: 'openai-compatible', baseUrl: 'https://api.example.test/v1' };

describe('session API key handling', () => {
  it('uses an explicitly entered replacement key', () => {
    expect(decideApiKeyAction(current, current, '  new-secret  ')).toBe('replace');
  });

  it('retains a session key only for the unchanged provider endpoint', () => {
    expect(decideApiKeyAction(current, current, '')).toBe('keep');
  });

  it('removes a stale key when the endpoint changes', () => {
    expect(decideApiKeyAction(current, { ...current, baseUrl: 'https://other.example.test/v1' }, '')).toBe('remove');
  });

  it('keeps an Anthropic key for the same endpoint only', () => {
    const anthropic = { type: 'anthropic', baseUrl: 'https://api.anthropic.com' };
    expect(decideApiKeyAction(anthropic, anthropic, '')).toBe('keep');
    expect(decideApiKeyAction(current, anthropic, '')).toBe('remove');
  });

  it('removes a key when switching to a provider that does not use it', () => {
    expect(decideApiKeyAction(current, { type: 'ollama', baseUrl: 'http://127.0.0.1:11434' }, '')).toBe('remove');
  });
});
