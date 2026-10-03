export type ProviderKind = 'fake' | 'ollama' | 'openai-compatible' | 'anthropic' | 'chatgpt';

export interface ProviderPreset {
  id: string;
  label: string;
  kind: ProviderKind;
  baseUrl: string;
  /** Sugestão inicial; o usuário escolhe o modelo na lista retornada pelo endpoint. */
  modelHint: string;
  needsKey: boolean;
  keyHelpUrl?: string;
}

/**
 * URLs conferidas na documentação pública de cada provedor (2026-10). Os IDs de modelo são
 * apenas sugestões: o botão "Listar modelos" consulta o endpoint e mostra os disponíveis.
 */
export const PROVIDER_PRESETS: readonly ProviderPreset[] = [
  { id: 'chatgpt', label: 'ChatGPT (sua assinatura) · prévia', kind: 'chatgpt', baseUrl: '', modelHint: '', needsKey: false },
  { id: 'openai', label: 'OpenAI (chave de API)', kind: 'openai-compatible', baseUrl: 'https://api.openai.com/v1', modelHint: 'gpt-4.1-mini', needsKey: true, keyHelpUrl: 'https://platform.openai.com/api-keys' },
  { id: 'anthropic', label: 'Anthropic (Claude)', kind: 'anthropic', baseUrl: 'https://api.anthropic.com', modelHint: 'claude-sonnet-5-5', needsKey: true, keyHelpUrl: 'https://console.anthropic.com/settings/keys' },
  { id: 'gemini', label: 'Google Gemini', kind: 'openai-compatible', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', modelHint: 'gemini-2.5-flash', needsKey: true, keyHelpUrl: 'https://aistudio.google.com/apikey' },
  { id: 'openrouter', label: 'OpenRouter', kind: 'openai-compatible', baseUrl: 'https://openrouter.ai/api/v1', modelHint: 'openrouter/auto', needsKey: true, keyHelpUrl: 'https://openrouter.ai/keys' },
  { id: 'groq', label: 'Groq', kind: 'openai-compatible', baseUrl: 'https://api.groq.com/openai/v1', modelHint: 'llama-3.3-70b-versatile', needsKey: true, keyHelpUrl: 'https://console.groq.com/keys' },
  { id: 'mistral', label: 'Mistral', kind: 'openai-compatible', baseUrl: 'https://api.mistral.ai/v1', modelHint: 'mistral-large-latest', needsKey: true, keyHelpUrl: 'https://console.mistral.ai/api-keys' },
  { id: 'deepseek', label: 'DeepSeek', kind: 'openai-compatible', baseUrl: 'https://api.deepseek.com', modelHint: 'deepseek-flash', needsKey: true, keyHelpUrl: 'https://platform.deepseek.com/api_keys' },
  { id: 'ollama-cloud', label: 'Ollama Cloud (ollama.com)', kind: 'ollama', baseUrl: 'https://ollama.com', modelHint: '', needsKey: true, keyHelpUrl: 'https://ollama.com/settings/keys' },
  { id: 'ollama', label: 'Ollama (local)', kind: 'ollama', baseUrl: 'http://127.0.0.1:11434', modelHint: '', needsKey: false },
  { id: 'lmstudio', label: 'LM Studio (local)', kind: 'openai-compatible', baseUrl: 'http://127.0.0.1:1234/v1', modelHint: 'local-model', needsKey: false },
  { id: 'custom', label: 'Outro endpoint compatível com OpenAI', kind: 'openai-compatible', baseUrl: '', modelHint: '', needsKey: false },
  { id: 'fake', label: 'Demonstração (sem IA, sem rede)', kind: 'fake', baseUrl: '', modelHint: 'demo', needsKey: false }
];

export function getPreset(id: string | undefined): ProviderPreset | undefined {
  return PROVIDER_PRESETS.find((preset) => preset.id === id);
}

/** Deduz o preset de configurações salvas antes da existência de presets. */
export function inferPresetId(kind: ProviderKind, baseUrl: string): string {
  const normalized = baseUrl.replace(/\/+$/, '');
  const exact = PROVIDER_PRESETS.find((preset) => preset.kind === kind && preset.baseUrl === normalized);
  if (exact) return exact.id;
  if (kind === 'ollama') return 'ollama';
  if (kind === 'fake') return 'fake';
  if (kind === 'anthropic') return 'anthropic';
  if (kind === 'chatgpt') return 'chatgpt';
  return 'custom';
}
