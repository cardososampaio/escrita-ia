import { normalizeCustomPrompts, type CustomPrompt } from '../core/custom-prompts.js';
import type { RecipeId, RecipeInput } from '../recipes/catalog.js';

export interface GenerationHandlers {
  onStatus(text: string): void;
  onToken(token: string): void;
  onDone(text: string): void;
  onError(message: string, extra?: { manageUsageUrl?: string; openOptions?: boolean }): void;
}

/** Inicia uma geração no service worker. Devolve uma função que cancela a geração. */
export function startGeneration(recipeId: RecipeId, input: RecipeInput, handlers: GenerationHandlers): () => void {
  let finished = false;
  let port: chrome.runtime.Port;
  try {
    port = chrome.runtime.connect({ name: 'generate' });
  } catch (error) {
    handlers.onError(error instanceof Error ? `${error.message} Recarregue a página se a extensão foi atualizada.` : String(error));
    return () => undefined;
  }
  port.onMessage.addListener((message: { type?: string; token?: string; text?: string; error?: string; manageUsageUrl?: string; openOptions?: boolean }) => {
    if (finished) return;
    if (message.type === 'status') handlers.onStatus(message.text ?? 'Processando…');
    if (message.type === 'token' && message.token) handlers.onToken(message.token);
    if (message.type === 'done') {
      finished = true;
      handlers.onDone(message.text ?? '');
      port.disconnect();
    }
    if (message.type === 'error') {
      finished = true;
      handlers.onError(message.error ?? 'Falha ao gerar a sugestão.', { manageUsageUrl: message.manageUsageUrl, openOptions: message.openOptions });
      port.disconnect();
    }
  });
  port.onDisconnect.addListener(() => {
    if (finished) return;
    finished = true;
    const reason = chrome.runtime.lastError?.message;
    handlers.onError(reason ? `A conexão com a extensão caiu: ${reason}. Recarregue a página.` : 'A conexão com o provedor foi encerrada.');
  });
  port.postMessage({ type: 'GENERATE', recipeId, input });
  return () => {
    if (finished) return;
    finished = true;
    port.disconnect();
  };
}

export async function fetchCustomPrompts(): Promise<CustomPrompt[]> {
  try {
    return normalizeCustomPrompts(await chrome.runtime.sendMessage({ type: 'GET_CUSTOM_PROMPTS' }));
  } catch {
    return [];
  }
}

export interface ProviderSummary {
  configured: boolean;
  label: string;
  model: string;
  local: boolean;
  /** Provedor é a assinatura ChatGPT (exibir "Usando o plano ChatGPT"). */
  plan?: boolean;
}

export async function fetchProviderSummary(): Promise<ProviderSummary | null> {
  try {
    const summary = await chrome.runtime.sendMessage({ type: 'GET_PROVIDER_SUMMARY' }) as ProviderSummary | undefined;
    return summary && typeof summary.label === 'string' ? summary : null;
  } catch {
    return null;
  }
}
