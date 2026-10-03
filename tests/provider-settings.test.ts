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

    expect(storage.events).toEqual(['key:new-session-key', 'config-failed', 'key:previous-session-key']);
  });
});
