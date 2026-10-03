export interface ProviderCredentialConfig {
  type: string;
  baseUrl: string;
}

export type ApiKeyAction = 'replace' | 'keep' | 'remove';

const KEY_PROVIDERS = new Set(['openai-compatible', 'anthropic']);

export function providerUsesKey(type: string): boolean {
  return KEY_PROVIDERS.has(type);
}

export function decideApiKeyAction(
  previous: ProviderCredentialConfig | undefined,
  next: ProviderCredentialConfig,
  enteredKey: string
): ApiKeyAction {
  if (!providerUsesKey(next.type)) return 'remove';
  if (enteredKey.trim()) return 'replace';
  if (previous?.type === next.type && previous.baseUrl === next.baseUrl) return 'keep';
  return 'remove';
}
