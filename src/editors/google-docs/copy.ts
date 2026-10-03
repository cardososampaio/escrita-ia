export interface CopiedSelection {
  text: string;
  html: string;
  copiedAt: number;
}

/** Eventos `copy` disparados pela própria extensão; o observador de cópias do usuário os ignora. */
const ownCopyEvents = new WeakSet<Event>();

export type CopyEventFactory = (view: Window & typeof globalThis) => { event: Event; read(): { text: string; html: string } };

/** Evento `copy` sintético com DataTransfer próprio: o Docs o preenche sem tocar na área de transferência. */
export const nativeCopyEvent: CopyEventFactory = (view) => {
  const transfer = new view.DataTransfer();
  const event = new view.ClipboardEvent('copy', { clipboardData: transfer, bubbles: true, cancelable: true });
  return { event, read: () => ({ text: transfer.getData('text/plain'), html: transfer.getData('text/html') }) };
};

/**
 * Lê a seleção atual do Docs pedindo ao próprio editor que a serialize num evento `copy`
 * sintético (validado no Docs real em 2026-10-03). Não usa nem altera a área de transferência.
 */
export function readDocsSelection(target: HTMLElement, makeEvent: CopyEventFactory = nativeCopyEvent): { text: string; html: string } {
  const view = target.ownerDocument.defaultView as (Window & typeof globalThis) | null;
  if (!view) return { text: '', html: '' };
  try {
    const { event, read } = makeEvent(view);
    ownCopyEvents.add(event);
    target.dispatchEvent(event);
    const data = read();
    return { text: data.text.replace(/\r\n/g, '\n'), html: data.html };
  } catch {
    return { text: '', html: '' };
  }
}

/**
 * Observa as cópias feitas pelo usuário (Ctrl+C) no iframe de texto do Docs. O listener fica na
 * fase de bolha do `window` do iframe: roda depois do handler do Docs, enquanto os dados são legíveis.
 */
export function watchDocsCopies(frameDocument: Document, onCopy: (copy: CopiedSelection) => void): () => void {
  const view = frameDocument.defaultView;
  if (!view) return () => undefined;
  const listener = (event: Event): void => {
    if (ownCopyEvents.has(event)) return; // leitura feita por readDocsSelection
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
