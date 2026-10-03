const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);
const RULE_ID_BASE = 1000;

export function isLoopbackUrl(rawUrl: string): boolean {
  try {
    return LOOPBACK.has(new URL(rawUrl).hostname);
  } catch {
    return false;
  }
}

/**
 * Ollama (e outros servidores locais) recusam com HTTP 403 requisições cuja origem é
 * chrome-extension://. Esta regra remove o cabeçalho Origin apenas das requisições feitas pela
 * própria extensão para o servidor local configurado; páginas da web não são afetadas.
 */
export function buildLocalOriginRule(origin: string, extensionId: string): chrome.declarativeNetRequest.Rule {
  const url = new URL(origin);
  return {
    id: RULE_ID_BASE,
    priority: 1,
    action: {
      type: 'modifyHeaders' as chrome.declarativeNetRequest.RuleActionType,
      requestHeaders: [{ header: 'origin', operation: 'remove' as chrome.declarativeNetRequest.HeaderOperation }]
    },
    condition: {
      urlFilter: `|${url.origin}/`,
      initiatorDomains: [extensionId],
      resourceTypes: ['xmlhttprequest' as chrome.declarativeNetRequest.ResourceType, 'other' as chrome.declarativeNetRequest.ResourceType]
    }
  };
}

/** Instala (ou remove) a regra para o endpoint local configurado. Falhas não bloqueiam o uso. */
export async function syncLocalOriginRule(baseUrl: string | null): Promise<void> {
  const dnr = chrome.declarativeNetRequest;
  if (!dnr?.updateDynamicRules) return;
  try {
    const addRules = baseUrl && isLoopbackUrl(baseUrl) ? [buildLocalOriginRule(baseUrl, chrome.runtime.id)] : [];
    await dnr.updateDynamicRules({ removeRuleIds: [RULE_ID_BASE], addRules });
  } catch (error) {
    console.warn('Não foi possível ajustar a regra de origem local:', error instanceof Error ? error.message : String(error));
  }
}
