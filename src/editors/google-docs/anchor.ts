/**
 * Retângulo do cursor do PRÓPRIO usuário no Docs. Colaboradores também têm `.kix-cursor` na página;
 * o deles traz o nome (`.kix-cursor-name` preenchido), o próprio tem o nome vazio (verificado no
 * Docs real em 2026-10-03). Sem cursor próprio visível, devolve null.
 */
export function findDocsAnchorRect(doc: Document): DOMRect | null {
  const view = doc.defaultView;
  if (!view) return null;
  for (const cursor of Array.from(doc.querySelectorAll<HTMLElement>('.kix-cursor'))) {
    if (cursor.querySelector('.kix-cursor-name')?.textContent?.trim()) continue;
    const caret = cursor.querySelector<HTMLElement>('.kix-cursor-caret') ?? cursor;
    const rect = caret.getBoundingClientRect();
    if (rect.height > 0 && rect.bottom > 0 && rect.top < view.innerHeight) return rect;
  }
  return null;
}
