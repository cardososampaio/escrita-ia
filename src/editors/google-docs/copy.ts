export interface CopiedSelection {
  text: string;
  html: string;
  copiedAt: number;
}

/**
 * Observa as cópias feitas no iframe de texto do Docs. O listener fica na fase de bolha do
 * `window` do iframe: roda depois do handler do Docs (que preenche clipboardData) e enquanto
 * os dados ainda são legíveis. Nada é lido da área de transferência fora do evento.
 */
export function watchDocsCopies(frameDocument: Document, onCopy: (copy: CopiedSelection) => void): () => void {
  const view = frameDocument.defaultView;
  if (!view) return () => undefined;
  const listener = (event: Event): void => {
    const data = (event as ClipboardEvent).clipboardData;
    let text = '';
    let html = '';
    try {
      text = (data?.getData('text/plain') ?? '').replace(/\r\n/g, '\n');
      html = data?.getData('text/html') ?? '';
    } catch { /* Dados inacessíveis: tratar como cópia vazia. */ }
    if (!text.trim()) return;
    onCopy({ text, html, copiedAt: Date.now() });
  };
  view.addEventListener('copy', listener);
  return () => view.removeEventListener('copy', listener);
}

/** Pede ao Docs que copie a seleção atual (C1). Retorna false quando o navegador recusa. */
export function requestProgrammaticCopy(frameDocument: Document): boolean {
  try {
    return frameDocument.execCommand('copy');
  } catch {
    return false;
  }
}
