export interface ProviderCredentialConfig {
  type: string;
  baseUrl: string;
}

export type ApiKeyAction = 'replace' | 'keep' | 'remove';

const KEY_PROVIDERS = new Set(['openai-compatible', 'anthropic']);

export function providerUsesKey(type: string): boolean {
  return KEY_PROVIDERS.has(type);
}

/** Ollama aceita chave opcional (Ollama Cloud); os demais tipos de chave seguem KEY_PROVIDERS. */
export function providerAcceptsKey(type: string): boolean {
  return KEY_PROVIDERS.has(type) || type === 'ollama';
}

export function decideApiKeyAction(
  previous: ProviderCredentialConfig | undefined,
  next: ProviderCredentialConfig,
  enteredKey: string
): ApiKeyAction {
  if (!providerAcceptsKey(next.type)) return 'remove';
  if (enteredKey.trim()) return 'replace';
  if (previous?.type === next.type && previous.baseUrl === next.baseUrl) return 'keep';
  return 'remove';
}
