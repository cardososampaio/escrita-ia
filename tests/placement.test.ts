import { describe, expect, it } from 'vitest';
import { anchorFromDrag, placeAboveSelection } from '../src/ui/placement.js';

const size = { width: 140, height: 36 };
const viewport = { width: 1200, height: 800 };

describe('posição do ícone no Google Docs', () => {
  it('arraste para baixo: ícone acima da primeira linha, no início da seleção', () => {
    const anchor = anchorFromDrag({ x: 400, y: 300 }, { x: 250, y: 380 });
    expect(anchor).toMatchObject({ x: 400, lineTop: 289 });
    const position = placeAboveSelection(anchor, size, viewport);
    expect(position.top + size.height).toBeLessThanOrEqual(anchor.lineTop);
    expect(position.left).toBe(386);
  });

  it('arraste para cima e na mesma linha usam o ponto mais alto / mais à esquerda', () => {
    expect(anchorFromDrag({ x: 300, y: 500 }, { x: 600, y: 420 }).x).toBe(600);
    expect(anchorFromDrag({ x: 600, y: 300 }, { x: 200, y: 304 }).x).toBe(200);
  });

  it('fica abaixo e à esquerda do ponto quando não há espaço em cima (longe da bolha do Docs)', () => {
    const anchor = anchorFromDrag({ x: 500, y: 20 }, { x: 600, y: 20 });
    const position = placeAboveSelection(anchor, size, viewport);
    expect(position.top).toBeGreaterThanOrEqual(anchor.lineBottom);
    expect(position.left + size.width).toBeLessThan(anchor.x);
  });

  it('não sai da tela pela esquerda', () => {
    expect(placeAboveSelection(anchorFromDrag({ x: 5, y: 300 }, { x: 80, y: 300 }), size, viewport).left).toBe(8);
  });
});
