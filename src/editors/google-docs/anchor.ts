const ANCHOR_SELECTORS = ['.kix-selection-overlay', '.kix-cursor-caret', '.kix-cursor'];

/** Retângulo útil para ancorar o ícone perto da seleção/cursor do Docs, quando o DOM o expõe. */
export function findDocsAnchorRect(doc: Document): DOMRect | null {
  for (const selector of ANCHOR_SELECTORS) {
    const elements = Array.from(doc.querySelectorAll<HTMLElement>(selector));
    for (let index = elements.length - 1; index >= 0; index -= 1) {
      const rect = elements[index]!.getBoundingClientRect();
      const visible = rect.height > 0 && rect.bottom > 0 && rect.top < doc.defaultView!.innerHeight;
      if (visible) return rect;
    }
  }
  return null;
}
