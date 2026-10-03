export type PasteEventFactory = (view: Window & typeof globalThis, data: { text: string; html?: string }) => Event;

export const nativePasteEvent: PasteEventFactory = (view, data) => {
  const transfer = new view.DataTransfer();
  transfer.setData('text/plain', data.text);
  if (data.html) transfer.setData('text/html', data.html);
  return new view.ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true });
};

/**
 * Entrega o texto ao editor como uma colagem. O Docs processa a colagem como edição do próprio
 * usuário (com Ctrl+Z nativo). `handledByEditor` é true quando o editor chamou preventDefault,
 * o sinal observável de que ele tratou o evento.
 */
export function dispatchSyntheticPaste(target: HTMLElement, text: string, makeEvent: PasteEventFactory = nativePasteEvent): { handledByEditor: boolean } {
  const view = target.ownerDocument.defaultView as (Window & typeof globalThis) | null;
  if (!view) throw new Error('O editor não está mais disponível.');
  view.focus();
  target.focus();
  const notCancelled = target.dispatchEvent(makeEvent(view, { text }));
  return { handledByEditor: !notCancelled };
}
