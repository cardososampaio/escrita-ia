export interface LineAnchor {
  /** Posição horizontal de referência (início da seleção). */
  x: number;
  /** Topo e base da linha de referência. */
  lineTop: number;
  lineBottom: number;
}

/**
 * Posição do ícone no Google Docs. O Docs mostra a bolha dele (comentário/emoji) logo abaixo do FIM
 * da seleção; por isso o ícone vai ACIMA da linha onde a seleção começa. Sem espaço em cima, vai para
 * baixo, deslocado à esquerda do ponto, longe da bolha.
 */
export function placeAboveSelection(anchor: LineAnchor, size: { width: number; height: number }, viewport: { width: number; height: number }, gap = 6): { left: number; top: number } {
  const clampLeft = (value: number): number => Math.max(8, Math.min(value, viewport.width - size.width - 8));
  const above = anchor.lineTop - size.height - gap;
  if (above >= 8) return { left: clampLeft(anchor.x - 14), top: above };
  const below = Math.min(anchor.lineBottom + gap, viewport.height - size.height - 8);
  return { left: clampLeft(anchor.x - size.width - 16), top: Math.max(8, below) };
}

/** Linha de referência a partir dos pontos do arraste do mouse: o ponto mais alto (ou, na mesma linha, o mais à esquerda). */
export function anchorFromDrag(down: { x: number; y: number }, up: { x: number; y: number }, lineHeight = 22): LineAnchor {
  const sameLine = Math.abs(down.y - up.y) < lineHeight / 2;
  const start = sameLine ? (down.x <= up.x ? down : up) : (down.y < up.y ? down : up);
  return { x: start.x, lineTop: start.y - lineHeight / 2, lineBottom: start.y + lineHeight / 2 };
}
