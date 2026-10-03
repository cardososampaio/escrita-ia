/** Iframe oculto, de mesma origem, que recebe teclado e área de transferência no Google Docs. */
export const DOCS_TEXT_EVENT_IFRAME = 'iframe.docs-texteventtarget-iframe';

export interface DocsEditableTarget {
  iframe: HTMLIFrameElement;
  frameDocument: Document;
  target: HTMLElement;
}

export function findDocsEditableTarget(doc: Document): DocsEditableTarget | null {
  const iframe = doc.querySelector<HTMLIFrameElement>(DOCS_TEXT_EVENT_IFRAME);
  let frameDocument: Document | null | undefined;
  try { frameDocument = iframe?.contentDocument; } catch { frameDocument = null; }
  if (!iframe || !frameDocument?.body) return null;
  const active = frameDocument.activeElement;
  const target = active && active !== frameDocument.body && active.nodeType === Node.ELEMENT_NODE
    ? active as HTMLElement
    : frameDocument.querySelector<HTMLElement>('[contenteditable="true"]') ?? frameDocument.body;
  return { iframe, frameDocument, target };
}

export function isGoogleDocsDocumentUrl(rawUrl: string): boolean {
  try {
    const url = new URL(rawUrl);
    return url.hostname === 'docs.google.com' && url.pathname.startsWith('/document/');
  } catch {
    return false;
  }
}
