import { afterEach, describe, expect, it } from 'vitest';
import { readDocsSelection, watchDocsCopies } from '../../src/editors/google-docs/copy.js';
import { analyzeFormatting, formattingWarning } from '../../src/editors/google-docs/formatting.js';
import { findDocsEditableTarget, isGoogleDocsDocumentUrl } from '../../src/editors/google-docs/frame.js';
import { createSelectionGuard } from '../../src/editors/google-docs/guard.js';
import { buildPasteHtml, dispatchSyntheticPaste } from '../../src/editors/google-docs/paste.js';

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
    expect(guard.reason).not.toMatch(/\.$/);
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

  it('records copies made by the user and ignores the extension own reads', () => {
    const { frameDocument, editable } = mountFakeDocs();
    const copies: string[] = [];
    const stop = watchDocsCopies(frameDocument, (copy) => copies.push(copy.text));
    const make = () => {
      const event = new frameDocument.defaultView!.Event('copy', { bubbles: true });
      Object.defineProperty(event, 'clipboardData', { value: { getData: (type: string) => (type === 'text/plain' ? 'trecho\r\ncopiado' : '<b>x</b>') } });
      return event;
    };
    readDocsSelection(editable, (view) => ({ event: new view.Event('copy', { bubbles: true }), read: () => ({ text: 'interno', html: '' }) }));
    editable.dispatchEvent(make());
    stop();
    editable.dispatchEvent(make());
    expect(copies).toEqual(['trecho\ncopiado']);
  });

  it('reads the selection from the data the editor writes into a synthetic copy event', () => {
    const { editable } = mountFakeDocs();
    editable.addEventListener('copy', (event) => {
      (event as unknown as { clipboardData: { setData(format: string, value: string): void } }).clipboardData.setData('text/plain', 'seleção\r\natual');
    });
    const result = readDocsSelection(editable, (view) => {
      const store = new Map<string, string>();
      const event = new view.Event('copy', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'clipboardData', { value: { getData: (f: string) => store.get(f) ?? '', setData: (f: string, v: string) => { store.set(f, v); } } });
      return { event, read: () => ({ text: store.get('text/plain') ?? '', html: store.get('text/html') ?? '' }) };
    });
    expect(result).toEqual({ text: 'seleção\natual', html: '' });
  });

  it('sends text/plain plus html that keeps edge spaces and turns lines into <br>', () => {
    const { editable } = mountFakeDocs();
    const received: Array<{ text: string; html?: string }> = [];
    dispatchSyntheticPaste(editable, ' Linha <1>\nLinha 2 ', (view, data) => {
      received.push(data);
      return new view.Event('paste', { bubbles: true, cancelable: true });
    });
    expect(received[0]?.text).toBe(' Linha <1>\nLinha 2 ');
    expect(received[0]?.html).toBe(buildPasteHtml(' Linha <1>\nLinha 2 '));
    expect(buildPasteHtml(' Linha <1>\nLinha 2 ')).toBe('<meta charset="utf-8"><span style="white-space:pre-wrap;"> Linha &lt;1&gt;<br>Linha 2 </span>');
  });
});
