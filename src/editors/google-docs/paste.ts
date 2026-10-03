export type PasteEventFactory = (view: Window & typeof globalThis, data: { text: string; html?: string }) => Event;

export const nativePasteEvent: PasteEventFactory = (view, data) => {
  const transfer = new view.DataTransfer();
  transfer.setData('text/plain', data.text);
  if (data.html) transfer.setData('text/html', data.html);
  return new view.ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true });
};

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * HTML mínimo para a colagem. Validado no Docs real: só com text/plain o Docs descarta espaços nas
 * bordas; com um <span> sem estilo, herda a fonte do entorno e preserva espaços; <br> vira quebra de
 * parágrafo sem criar parágrafos vazios (diferente de <p>).
 */
export function buildPasteHtml(text: string): string {
  const lines = text.replace(/\r\n/g, '\n').split('\n').map(escapeHtml);
  return `<meta charset="utf-8"><span style="white-space:pre-wrap;">${lines.join('<br>')}</span>`;
}

/** Entrega o texto ao editor como uma colagem do usuário (o Docs a registra no histórico de undo). */
export function dispatchSyntheticPaste(target: HTMLElement, text: string, makeEvent: PasteEventFactory = nativePasteEvent): void {
  const view = target.ownerDocument.defaultView as (Window & typeof globalThis) | null;
  if (!view) throw new Error('O editor não está mais disponível.');
  try { view.focus(); } catch { /* foco opcional */ }
  target.focus();
  target.dispatchEvent(makeEvent(view, { text, html: buildPasteHtml(text) }));
}
