import { describe, expect, it } from 'vitest';
import { saveProviderSettings, type ProviderSettingsStorage } from '../src/core/provider-settings.js';

const nextConfig = { type: 'openai-compatible' as const, baseUrl: 'https://new.example.test/v1', model: 'model-b' };

function storageWith(overrides: Partial<ProviderSettingsStorage> = {}): ProviderSettingsStorage & { events: string[] } {
  const events: string[] = [];
  return {
    events,
    readApiKey: async () => 'previous-session-key',
    writeApiKey: async (key) => { events.push(`key:${key}`); },
    clearApiKey: async () => { events.push('clear-key'); },
    writeConfig: async () => { events.push('config'); },
    ...overrides
  };
}

describe('saveProviderSettings', () => {
  it('does not commit a new config when clearing an obsolete key fails', async () => {
    const storage = storageWith({ clearApiKey: async () => { storage.events.push('clear-failed'); throw new Error('storage unavailable'); } });

    await expect(saveProviderSettings(storage, nextConfig, 'remove', '')).rejects.toThrow(/não foi possível salvar/i);

    expect(storage.events).toContain('clear-failed');
    expect(storage.events.at(-1)).toBe('key:previous-session-key');
    expect(storage.events).not.toContain('config');
  });

  it('restores the prior session key if saving the new config fails', async () => {
    const storage = storageWith({ writeConfig: async () => { storage.events.push('config-failed'); throw new Error('storage unavailable'); } });

    await expect(saveProviderSettings(storage, nextConfig, 'replace', 'new-session-key')).rejects.toThrow(/não foi possível salvar/i);

    expect(storage.events).toEqual(['clear-key', 'key:new-session-key', 'config-failed', 'key:previous-session-key']);
  });
});

describe('saveProviderSettings key persistence', () => {
  it('moves an unchanged key to persistent storage when the user opts in', async () => {
    const writes: Array<[string, boolean]> = [];
    const storage: ProviderSettingsStorage = {
      readApiKey: async () => 'kept-key',
      writeApiKey: async (key, remember) => { writes.push([key, remember]); },
      clearApiKey: async () => undefined,
      writeConfig: async () => undefined
    };
    await saveProviderSettings(storage, { ...nextConfig, rememberKey: true }, 'keep', '', false);
    expect(writes).toEqual([['kept-key', true]]);
  });

  it('clears keys for providers that do not use them', async () => {
    const events: string[] = [];
    const storage: ProviderSettingsStorage = {
      readApiKey: async () => 'old',
      writeApiKey: async () => { events.push('write'); },
      clearApiKey: async () => { events.push('clear'); },
      writeConfig: async () => { events.push('config'); }
    };
    await saveProviderSettings(storage, { type: 'ollama', baseUrl: 'http://127.0.0.1:11434', model: 'm' }, 'keep', '');
    expect(events).toEqual(['clear', 'config']);
  });
});
