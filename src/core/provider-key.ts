export interface ProviderCredentialConfig {
  type: string;
  baseUrl: string;
}

export type ApiKeyAction = 'replace' | 'keep' | 'remove';

export function decideApiKeyAction(
  previous: ProviderCredentialConfig | undefined,
  next: ProviderCredentialConfig,
  enteredKey: string
): ApiKeyAction {
  if (enteredKey.trim()) return 'replace';
  if (previous?.type === 'openai-compatible'
    && next.type === 'openai-compatible'
    && previous.baseUrl === next.baseUrl) return 'keep';
  return 'remove';
}
