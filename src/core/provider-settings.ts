import type { ApiKeyAction } from './provider-key.js';

export type ProviderSettingsConfig =
  | { type: 'fake'; baseUrl: ''; model: 'demo' }
  | { type: 'ollama' | 'openai-compatible'; baseUrl: string; model: string };

export interface ProviderSettingsStorage {
  readApiKey(): Promise<unknown>;
  writeApiKey(key: string): Promise<void>;
  clearApiKey(): Promise<void>;
  writeConfig(config: ProviderSettingsConfig): Promise<void>;
}

export async function saveProviderSettings(
  storage: ProviderSettingsStorage,
  config: ProviderSettingsConfig,
  keyAction: ApiKeyAction,
  enteredKey: string
): Promise<void> {
  const previousKey = await storage.readApiKey();
  let keyMutationAttempted = false;
  try {
    if (config.type !== 'openai-compatible' || keyAction === 'remove') {
      keyMutationAttempted = true;
      await storage.clearApiKey();
    } else if (keyAction === 'replace') {
      const normalizedKey = enteredKey.trim();
      if (!normalizedKey) throw new Error('A nova chave de API não pode estar vazia.');
      keyMutationAttempted = true;
      await storage.writeApiKey(normalizedKey);
    }
    await storage.writeConfig(config);
  } catch {
    if (keyMutationAttempted) {
      try {
        if (typeof previousKey === 'string' && previousKey.length > 0) await storage.writeApiKey(previousKey);
        else await storage.clearApiKey();
      } catch {
        try { await storage.clearApiKey(); } catch { /* No safer rollback is available if storage is unavailable. */ }
      }
    }
    throw new Error('Não foi possível salvar a configuração do provedor. A configuração anterior foi preservada quando possível.');
  }
}
