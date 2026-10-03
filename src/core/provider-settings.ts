import { providerAcceptsKey, type ApiKeyAction } from './provider-key.js';
import type { ProviderKind } from '../providers/presets.js';

export interface ProviderSettingsConfig {
  type: ProviderKind;
  baseUrl: string;
  model: string;
  presetId?: string;
  /** Quando verdadeiro, a chave fica em storage.local (persistente); senão, em storage.session. */
  rememberKey?: boolean;
  /** Respostas rápidas: desliga/minimiza o raciocínio do modelo. Padrão: ligado. */
  fastMode?: boolean;
}

export interface ProviderSettingsStorage {
  readApiKey(): Promise<unknown>;
  writeApiKey(key: string, remember: boolean): Promise<void>;
  clearApiKey(): Promise<void>;
  writeConfig(config: ProviderSettingsConfig): Promise<void>;
}

export async function saveProviderSettings(
  storage: ProviderSettingsStorage,
  config: ProviderSettingsConfig,
  keyAction: ApiKeyAction,
  enteredKey: string,
  previousRemember = false
): Promise<void> {
  const previousKey = await storage.readApiKey();
  const remember = Boolean(config.rememberKey);
  let keyMutationAttempted = false;
  try {
    if (!providerAcceptsKey(config.type) || keyAction === 'remove') {
      keyMutationAttempted = true;
      await storage.clearApiKey();
    } else if (keyAction === 'replace') {
      const normalizedKey = enteredKey.trim();
      if (!normalizedKey) throw new Error('A nova chave de API não pode estar vazia.');
      keyMutationAttempted = true;
      await storage.clearApiKey();
      await storage.writeApiKey(normalizedKey, remember);
    } else if (typeof previousKey === 'string' && previousKey && remember !== previousRemember) {
      // Mesma chave; mudou apenas onde ela é guardada.
      keyMutationAttempted = true;
      await storage.clearApiKey();
      await storage.writeApiKey(previousKey, remember);
    }
    await storage.writeConfig(config);
  } catch {
    if (keyMutationAttempted) {
      try {
        if (typeof previousKey === 'string' && previousKey.length > 0) await storage.writeApiKey(previousKey, previousRemember);
        else await storage.clearApiKey();
      } catch {
        try { await storage.clearApiKey(); } catch { /* No safer rollback is available if storage is unavailable. */ }
      }
    }
    throw new Error('Não foi possível salvar a configuração do provedor. A configuração anterior foi preservada quando possível.');
  }
}
