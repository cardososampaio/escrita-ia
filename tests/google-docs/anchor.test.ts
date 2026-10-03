import { afterEach, describe, expect, it, vi } from 'vitest';
import { findDocsAnchorRect } from '../../src/editors/google-docs/anchor.js';

function cursor(name: string, top: number): string {
  return `<div class="kix-cursor"><div class="kix-cursor-name">${name}</div><div class="kix-cursor-caret" data-top="${top}"></div></div>`;
}

describe('findDocsAnchorRect', () => {
  afterEach(() => { document.body.innerHTML = ''; vi.restoreAllMocks(); });

  it('ignores collaborator cursors and uses the own caret', () => {
    document.body.innerHTML = cursor('Raposa anônima', 100) + cursor('', 300) + cursor('Outra pessoa', 500);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const top = Number(this.dataset.top ?? 0);
      return new DOMRect(10, top, 2, 18);
    });
    expect(findDocsAnchorRect(document)?.top).toBe(300);
  });

  it('returns null when only collaborators have a visible caret', () => {
    document.body.innerHTML = cursor('Colaborador', 100);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => new DOMRect(10, 100, 2, 18));
    expect(findDocsAnchorRect(document)).toBeNull();
  });
});
