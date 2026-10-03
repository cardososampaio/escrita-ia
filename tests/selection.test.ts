import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyReplacement, captureSelection } from '../src/editors/dom.js';

describe('DOM selection adapter', () => {
  afterEach(() => {
    document.getSelection()?.removeAllRanges();
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    document.body.innerHTML = '';
  });

  it('captures only the selected textarea range and its surrounding text', () => {
    document.body.innerHTML = '<textarea id="draft"></textarea>';
    const field = document.querySelector('textarea')!;
    field.value = 'Antes [trecho original] depois';
    field.focus();
    field.setSelectionRange(7, 22);

    const snapshot = captureSelection(document, 'https://example.test/editor');

    expect(snapshot).not.toBeNull();
    expect(snapshot?.text).toBe('trecho original');
    expect(snapshot?.beforeContext).toContain('Antes ');
    expect(snapshot?.afterContext).toContain(' depois');
  });

  it('replaces only the captured textarea range when the snapshot is still current', () => {
    document.body.innerHTML = '<textarea id="draft"></textarea>';
    const field = document.querySelector('textarea')!;
    field.value = 'A [original] Z';
    field.focus();
    field.setSelectionRange(3, 11);
    const snapshot = captureSelection(document, 'https://example.test/editor');

    expect(snapshot).not.toBeNull();
    expect(applyReplacement(snapshot!, 'revisado').applied).toBe(true);
    expect(field.value).toBe('A [revisado] Z');
  });

  it('fails closed instead of replacing a changed selection', () => {
    document.body.innerHTML = '<textarea id="draft"></textarea>';
    const field = document.querySelector('textarea')!;
    field.value = 'A [original] Z';
    field.focus();
    field.setSelectionRange(3, 11);
    const snapshot = captureSelection(document, 'https://example.test/editor');
    field.value = 'A [alterado] Z';

    const result = applyReplacement(snapshot!, 'revisado');

    expect(result.applied).toBe(false);
    expect(field.value).toBe('A [alterado] Z');
  });

  it('allows edits far from a textarea selection while preserving them', () => {
    document.body.innerHTML = '<textarea id="draft"></textarea>';
    const field = document.querySelector('textarea')!;
    const prefix = `${'P'.repeat(150)} [`;
    const selected = 'original';
    const suffix = `] ${'S'.repeat(150)}`;
    field.value = `${prefix}${selected}${suffix}`;
    field.focus();
    field.setSelectionRange(prefix.length, prefix.length + selected.length);
    const snapshot = captureSelection(document, 'https://example.test/editor');
    field.value = `X${field.value.slice(1, -1)}Y`;

    const result = applyReplacement(snapshot!, 'revisado');

    expect(result.applied).toBe(true);
    expect(field.value).toBe(`X${prefix.slice(1)}revisado${suffix.slice(0, -1)}Y`);
  });

  it('finds a uniquely anchored selection after text is inserted before it', () => {
    document.body.innerHTML = '<textarea id="draft"></textarea>';
    const field = document.querySelector('textarea')!;
    const prefix = `${'P'.repeat(150)} [`;
    const selected = 'unique target';
    const suffix = `] ${'S'.repeat(150)}`;
    field.value = `${prefix}${selected}${suffix}`;
    field.focus();
    field.setSelectionRange(prefix.length, prefix.length + selected.length);
    const snapshot = captureSelection(document, 'https://example.test/editor');
    field.value = `NEW PREFIX ${field.value}`;

    const result = applyReplacement(snapshot!, 'revisado');

    expect(result.applied).toBe(true);
    expect(field.value).toBe(`NEW PREFIX ${prefix}revisado${suffix}`);
  });

  it('fails closed when identical selection anchors match multiple places', () => {
    document.body.innerHTML = '<textarea id="draft"></textarea>';
    const field = document.querySelector('textarea')!;
    const anchor = 'P'.repeat(130);
    const target = 'same target';
    const block = `${anchor}${target}${anchor}`;
    field.value = `${block}|${block}`;
    field.focus();
    field.setSelectionRange(anchor.length, anchor.length + target.length);
    const snapshot = captureSelection(document, 'https://example.test/editor');

    const result = applyReplacement(snapshot!, 'revisado');

    expect(result.applied).toBe(false);
    expect(field.value).toBe(`${block}|${block}`);
  });

  it('ignores changes elsewhere on the page when applying inside contenteditable', () => {
    document.body.innerHTML = '<p id="notice">aviso antigo</p><div id="editor" contenteditable="true">Antes trecho alvo depois</div>';
    const editor = document.querySelector('#editor')!;
    const textNode = editor.firstChild!;
    const text = textNode.textContent!;
    const start = text.indexOf('trecho alvo');
    const range = document.createRange();
    range.setStart(textNode, start);
    range.setEnd(textNode, start + 'trecho alvo'.length);
    document.getSelection()!.addRange(range);
    const snapshot = captureSelection(document, 'https://example.test/editor');
    const original = Object.getOwnPropertyDescriptor(document, 'execCommand');
    Object.defineProperty(document, 'execCommand', { configurable: true, value: vi.fn(() => true) });
    document.querySelector('#notice')!.textContent = 'aviso atualizado';

    try {
      const result = applyReplacement(snapshot!, 'texto revisado');
      expect(result.applied).toBe(true);
      expect(result.undoPreserved).toBe(true);
    } finally {
      if (original) Object.defineProperty(document, 'execCommand', original);
      else Reflect.deleteProperty(document, 'execCommand');
    }
  });

  it('classifies a DOM selection on docs.google.com as an experimental Google Docs selection', () => {
    document.body.innerHTML = '<p>Texto antes do trecho acadêmico e texto depois.</p>';
    const paragraph = document.querySelector('p')!;
    const textNode = paragraph.firstChild!;
    const sourceText = textNode.textContent!;
    const start = sourceText.indexOf('trecho acadêmico');
    const range = document.createRange();
    range.setStart(textNode, start);
    range.setEnd(textNode, start + 'trecho acadêmico'.length);
    document.getSelection()!.addRange(range);

    const snapshot = captureSelection(document, 'https://docs.google.com/document/d/test/edit');

    expect(snapshot?.kind).toBe('google-docs');
    expect(snapshot?.text).toBe('trecho acadêmico');
  });
});
