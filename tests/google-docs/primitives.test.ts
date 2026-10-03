import { afterEach, describe, expect, it } from 'vitest';
import { watchDocsCopies } from '../../src/editors/google-docs/copy.js';
import { analyzeFormatting, formattingWarning } from '../../src/editors/google-docs/formatting.js';
import { findDocsEditableTarget, isGoogleDocsDocumentUrl } from '../../src/editors/google-docs/frame.js';
import { createSelectionGuard } from '../../src/editors/google-docs/guard.js';
import { dispatchSyntheticPaste } from '../../src/editors/google-docs/paste.js';

function mountFakeDocs(): { frameDocument: Document; editable: HTMLElement } {
  const iframe = document.createElement('iframe');
  iframe.className = 'docs-texteventtarget-iframe';
  document.body.append(iframe);
  const frameDocument = iframe.contentDocument!;
  frameDocument.body.innerHTML = '<div contenteditable="true"></div>';
  return { frameDocument, editable: frameDocument.querySelector('div')! };
}

afterEach(() => { document.body.innerHTML = ''; });

describe('SelectionGuard', () => {
  it('ignores the extension UI and invalidates on any document interaction', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const reasons: string[] = [];
    const guard = createSelectionGuard([document], (event) => event.composedPath().includes(host), (reason) => reasons.push(reason));
    host.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, composed: true }));
    expect(guard.valid).toBe(true);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'a' }));
    expect(guard.valid).toBe(false);
    expect(guard.reason).toMatch(/keydown/);
    expect(reasons).toHaveLength(1);
    guard.dispose();
  });

  it('stops listening after dispose', () => {
    const guard = createSelectionGuard([document], () => false);
    guard.dispose();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true }));
    expect(guard.valid).toBe(true);
  });
});

const wrap = (inner: string) => `<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-x">${inner}</b>`;

describe('analyzeFormatting', () => {
  it('reports uniform plain text as safe', () => {
    expect(analyzeFormatting(wrap('<span style="font-weight:400;">Texto simples.</span>'))).toEqual({ mixed: false, links: false });
  });

  it('detects a bold word inside plain text', () => {
    const report = analyzeFormatting(wrap('<span style="font-weight:400;">Um </span><span style="font-weight:700;">termo</span><span style="font-weight:400;"> central.</span>'));
    expect(report.mixed).toBe(true);
    expect(formattingWarning(report)).toMatch(/formatação interna/);
  });

  it('treats uniformly bold or italic text as not mixed', () => {
    expect(analyzeFormatting(wrap('<span style="font-weight:700;">Tudo em negrito.</span>')).mixed).toBe(false);
    expect(analyzeFormatting(wrap('<span style="font-style:italic;">Tudo </span><span style="font-style:italic;">itálico.</span>')).mixed).toBe(false);
  });

  it('always reports links because a plain paste removes them', () => {
    const report = analyzeFormatting(wrap('<a href="https://doi.org/10.1/x"><span>DOI</span></a>'));
    expect(report.links).toBe(true);
    expect(formattingWarning(report)).toMatch(/links/);
  });

  it('handles missing html', () => {
    expect(analyzeFormatting(undefined)).toEqual({ mixed: false, links: false });
    expect(formattingWarning({ mixed: false, links: false })).toBeNull();
  });
});

describe('Google Docs frame, copy and paste primitives', () => {
  it('recognizes Google Docs document URLs only', () => {
    expect(isGoogleDocsDocumentUrl('https://docs.google.com/document/d/abc/edit')).toBe(true);
    expect(isGoogleDocsDocumentUrl('https://docs.google.com/spreadsheets/d/abc/edit')).toBe(false);
    expect(isGoogleDocsDocumentUrl('https://example.com/document/d/abc')).toBe(false);
  });

  it('finds the hidden editable target and returns null when Docs changes its structure', () => {
    expect(findDocsEditableTarget(document)).toBeNull();
    const { editable } = mountFakeDocs();
    expect(findDocsEditableTarget(document)?.target).toBe(editable);
  });

  it('records copied text and html during the copy event', () => {
    const { frameDocument, editable } = mountFakeDocs();
    const copies: string[] = [];
    const stop = watchDocsCopies(frameDocument, (copy) => copies.push(copy.text));
    const event = new frameDocument.defaultView!.Event('copy', { bubbles: true });
    Object.defineProperty(event, 'clipboardData', { value: { getData: (type: string) => (type === 'text/plain' ? 'trecho\r\ncopiado' : '<b>x</b>') } });
    editable.dispatchEvent(event);
    stop();
    editable.dispatchEvent(event);
    expect(copies).toEqual(['trecho\ncopiado']);
  });

  it('ignores empty copies (collapsed selection)', () => {
    const { frameDocument, editable } = mountFakeDocs();
    const copies: string[] = [];
    watchDocsCopies(frameDocument, (copy) => copies.push(copy.text));
    const event = new frameDocument.defaultView!.Event('copy', { bubbles: true });
    Object.defineProperty(event, 'clipboardData', { value: { getData: () => '  ' } });
    editable.dispatchEvent(event);
    expect(copies).toEqual([]);
  });

  it('reports whether the editor handled the synthetic paste', () => {
    const { editable } = mountFakeDocs();
    const factory = (view: Window & typeof globalThis, data: { text: string }) => {
      const event = new view.Event('paste', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'clipboardData', { value: { getData: () => data.text } });
      return event;
    };
    expect(dispatchSyntheticPaste(editable, 'novo texto', factory)).toEqual({ handledByEditor: false });
    editable.addEventListener('paste', (event) => event.preventDefault());
    expect(dispatchSyntheticPaste(editable, 'novo texto', factory)).toEqual({ handledByEditor: true });
  });
});
