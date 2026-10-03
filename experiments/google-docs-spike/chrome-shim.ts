/**
 * Simula `chrome.runtime` para rodar o content script real numa página (ex.: Google Docs) sem a
 * extensão instalada. O "provedor" devolve o texto com a primeira letra de cada frase em maiúscula
 * e o prefixo [REVISADO], em streaming, no formato <revisao>…</revisao>.
 */
type Listener = (message: unknown) => void;

const w = window as unknown as { chrome?: Record<string, unknown>; __shimLog: unknown[] };
w.__shimLog = [];

const runtime = {
  lastError: undefined,
  getManifest: () => ({ permissions: [] }),
  getURL: (path: string) => path,
  onMessage: { addListener: () => undefined },
  sendMessage: async (message: { type?: string }) => {
    w.__shimLog.push(message);
    if (message.type === 'GET_PROVIDER_SUMMARY') return { configured: true, label: 'Demonstração', model: '', local: true };
    if (message.type === 'GET_CONTENT_SETTINGS') return { docsApiMode: false };
    if (message.type === 'GET_CUSTOM_PROMPTS') return [];
    return { ok: false };
  },
  connect: () => {
    const messageListeners: Listener[] = [];
    const disconnectListeners: Array<() => void> = [];
    return {
      onMessage: { addListener: (listener: Listener) => messageListeners.push(listener) },
      onDisconnect: { addListener: (listener: () => void) => disconnectListeners.push(listener) },
      postMessage: (message: { input?: { text?: string; previousOutput?: string } }) => {
        w.__shimLog.push(message);
        const source = message.input?.previousOutput ?? message.input?.text ?? '';
        const revised = `[REVISADO] ${source.trim()}`;
        const full = `<revisao>${revised}</revisao>`;
        const chunks = full.match(/.{1,12}/gs) ?? [];
        chunks.forEach((chunk, index) => setTimeout(() => messageListeners.forEach((listener) => listener({ type: 'token', token: chunk })), 20 * (index + 1)));
        setTimeout(() => messageListeners.forEach((listener) => listener({ type: 'done', text: full })), 20 * (chunks.length + 2));
      },
      disconnect: () => undefined
    };
  }
};

w.chrome = { ...(w.chrome ?? {}), runtime };
