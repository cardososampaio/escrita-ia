import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyGoogleDocsReplacement,
  findUniqueTextRange,
  getGoogleDocsDocument,
  parseGoogleDocumentId,
  type GoogleDocsRange
} from '../src/editors/google-docs-api.js';

function documentWithText(text: string, startIndex = 1) {
  return {
    documentId: 'doc-123',
    revisionId: 'rev-1',
    body: {
      content: [{
        startIndex,
        endIndex: startIndex + text.length,
        paragraph: { elements: [{ startIndex, endIndex: startIndex + text.length, textRun: { content: text } }] }
      }]
    }
  };
}

describe('Google Docs exact selection mapping', () => {
  it('maps a unique copied selection across formatting runs to an API range', () => {
    const doc = {
      documentId: 'doc-123', revisionId: 'rev-1',
      body: { content: [{ startIndex: 1, endIndex: 21, paragraph: { elements: [
        { startIndex: 1, endIndex: 8, textRun: { content: 'Início ' } },
        { startIndex: 8, endIndex: 14, textRun: { content: 'trecho' } },
        { startIndex: 14, endIndex: 21, textRun: { content: ' alvo.\n' } }
      ] } }] }
    };
    expect(findUniqueTextRange(doc, 'trecho alvo')).toEqual({
      ok: true,
      range: { startIndex: 8, endIndex: 19, tabId: undefined, revisionId: 'rev-1' }
    });
  });

  it('uses Google Docs UTF-16 indices for supplementary Unicode characters', () => {
    expect(findUniqueTextRange(documentWithText('A😀B\n', 5), '😀')).toEqual({
      ok: true,
      range: { startIndex: 6, endIndex: 8, tabId: undefined, revisionId: 'rev-1' }
    });
  });

  it('matches a selection spanning adjacent paragraph text runs', () => {
    const doc = {
      documentId: 'doc-123', revisionId: 'rev-2',
      body: { content: [{ startIndex: 1, endIndex: 9, paragraph: { elements: [
        { startIndex: 1, endIndex: 5, textRun: { content: 'abc\n' } },
        { startIndex: 5, endIndex: 9, textRun: { content: 'def\n' } }
      ] } }] }
    };
    expect(findUniqueTextRange(doc, 'abc\ndef')).toMatchObject({ ok: true, range: { startIndex: 1, endIndex: 8 } });
  });

  it('refuses repeated matches instead of guessing which occurrence was selected', () => {
    expect(findUniqueTextRange(documentWithText('rare — rare\n'), 'rare')).toEqual({
      ok: false, reason: 'ambiguous'
    });
  });

  it('refuses non-contiguous API indices, missing text, empty text, and paragraph-ending selections', () => {
    const gap = {
      documentId: 'doc-123', revisionId: 'rev-1',
      body: { content: [{ startIndex: 1, endIndex: 12, paragraph: { elements: [
        { startIndex: 1, endIndex: 4, textRun: { content: 'abc' } },
        { startIndex: 7, endIndex: 10, textRun: { content: 'def' } }
      ] } }] }
    };
    expect(findUniqueTextRange(gap, 'abcdef')).toEqual({ ok: false, reason: 'not-found' });
    expect(findUniqueTextRange(documentWithText('text\n'), 'missing')).toEqual({ ok: false, reason: 'not-found' });
    expect(findUniqueTextRange(documentWithText('text\n'), '')).toEqual({ ok: false, reason: 'invalid-selection' });
    expect(findUniqueTextRange(documentWithText('text\n'), 'text\n')).toEqual({ ok: false, reason: 'unsupported-boundary' });
  });

  it('searches document tabs and refuses identical selections across tabs', () => {
    const text = 'same\n';
    const tab = (tabId: string) => ({ tabProperties: { tabId }, documentTab: {
      body: { content: [{ startIndex: 1, endIndex: 1 + text.length, paragraph: {
        elements: [{ startIndex: 1, endIndex: 1 + text.length, textRun: { content: text } }]
      } }] }
    } });
    const doc = { documentId: 'doc-123', revisionId: 'rev-3', tabs: [tab('tab-a'), tab('tab-b')] };
    expect(findUniqueTextRange(doc, 'same')).toEqual({ ok: false, reason: 'ambiguous' });
    expect(findUniqueTextRange({ ...doc, tabs: [tab('tab-a')] }, 'same')).toEqual({
      ok: true, range: { startIndex: 1, endIndex: 5, tabId: 'tab-a', revisionId: 'rev-3' }
    });
  });
});

const apiToken = 'test-access-token';
const apiDocument = documentWithText('Texto original\n');
const captured: GoogleDocsRange = { startIndex: 1, endIndex: 15, tabId: undefined, revisionId: 'rev-1' };
const jsonResponse = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

beforeEach(() => vi.restoreAllMocks());

describe('Google Docs API client', () => {
  it('refuses a body match when the same text also appears in an unsupported header segment', () => {
    const doc = {
      ...documentWithText('target in body\\n'),
      headers: { header1: { content: [{ paragraph: { elements: [{ startIndex: 1, endIndex: 7, textRun: { content: 'target\\n' } }] } }] } }
    };
    expect(findUniqueTextRange(doc, 'target')).toEqual({ ok: false, reason: 'unsupported-boundary' });
  });

  it('refuses a selection found only in a footer or footnote', () => {
    const doc = {
      ...documentWithText('body only\\n'),
      footers: { footer1: { content: [{ paragraph: { elements: [{ startIndex: 1, endIndex: 7, textRun: { content: 'target\\n' } }] } }] } }
    };
    expect(findUniqueTextRange(doc, 'target')).toEqual({ ok: false, reason: 'unsupported-boundary' });
  });

  it('checks unsupported segments nested in document tabs before choosing a body match', () => {
    const text = 'target in body\\n';
    const selection = 'target';
    const tab = {
      tabProperties: { tabId: 'tab-a' },
      documentTab: {
        body: { content: [{ startIndex: 1, endIndex: 1 + text.length, paragraph: { elements: [{ startIndex: 1, endIndex: 1 + text.length, textRun: { content: text } }] } }] },
        headers: {
          header1: {
            content: [{
              startIndex: 1,
              endIndex: 8,
              paragraph: { elements: [{ startIndex: 1, endIndex: 8, textRun: { content: 'target\\n' } }] }
            }]
          }
        }
      }
    };
    expect(findUniqueTextRange({ documentId: 'doc-123', revisionId: 'rev-tab', tabs: [tab] }, selection)).toEqual({ ok: false, reason: 'unsupported-boundary' });
  });

  it('extracts only Google Docs document URLs', () => {
    expect(parseGoogleDocumentId('https://docs.google.com/document/d/abc_123/edit?tab=t.0')).toBe('abc_123');
    expect(parseGoogleDocumentId('https://docs.google.com/spreadsheets/d/abc/edit')).toBeNull();
    expect(parseGoogleDocumentId('https://evil.example/document/d/abc/edit')).toBeNull();
    expect(parseGoogleDocumentId('https://docs.google.com/document/d/%2F/edit')).toBeNull();
  });

  it('reads through the official API with bearer auth and tabs enabled', async () => {
    const fetcher = vi.fn().mockResolvedValue(jsonResponse(apiDocument));
    await getGoogleDocsDocument('doc-123', apiToken, fetcher);
    expect(fetcher).toHaveBeenCalledWith('https://docs.googleapis.com/v1/documents/doc-123?includeTabsContent=true&suggestionsViewMode=SUGGESTIONS_INLINE', expect.objectContaining({ headers: { authorization: `Bearer ${apiToken}` } }));
  });

  it('rejects a document response whose ID does not match the requested document', async () => {
    const fetcher = vi.fn().mockResolvedValue(jsonResponse({ ...apiDocument, documentId: 'different-document' }));
    await expect(getGoogleDocsDocument('doc-123', apiToken, fetcher)).rejects.toThrow('documento inválido ou sem revisão');
  });

  it('does not expose API response bodies or access tokens in errors', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response('private server detail', { status: 403 }));
    await expect(getGoogleDocsDocument('doc-123', apiToken, fetcher)).rejects.toThrow('Google Docs recusou o acesso');
    await expect(getGoogleDocsDocument('doc-123', apiToken, fetcher)).rejects.not.toThrow('private server detail');
    await expect(getGoogleDocsDocument('doc-123', apiToken, fetcher)).rejects.not.toThrow(apiToken);
  });

  it('applies an exact replacement with requiredRevisionId after caller consent', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(apiDocument)).mockResolvedValueOnce(jsonResponse({ documentId: 'doc-123' }));
    await applyGoogleDocsReplacement({ documentId: 'doc-123', selectedText: 'Texto original', replacement: 'Texto revisado', capturedRange: captured, accessToken: apiToken, fetcher });
    expect(fetcher).toHaveBeenCalledTimes(2);
    const [, init] = fetcher.mock.calls[1]!;
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({
      requests: [
        { deleteContentRange: { range: { startIndex: 1, endIndex: 15 } } },
        { insertText: { location: { index: 1 }, text: 'Texto revisado' } }
      ],
      writeControl: { requiredRevisionId: 'rev-1' }
    });
  });

  it('reports a Docs batch-update rejection safely when the API returns HTTP 400', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(jsonResponse(apiDocument))
      .mockResolvedValueOnce(new Response('private revision mismatch details', { status: 400 }));
    let message = '';
    try {
      await applyGoogleDocsReplacement({ documentId: 'doc-123', selectedText: 'Texto original', replacement: 'Texto revisado', capturedRange: captured, accessToken: apiToken, fetcher });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toContain('Google Docs recusou a atualização');
    expect(message).not.toContain('private revision mismatch details');
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('makes no write request if the document changed after the preview', async () => {
    const fetcher = vi.fn().mockResolvedValue(jsonResponse({ ...apiDocument, revisionId: 'rev-2' }));
    await expect(applyGoogleDocsReplacement({ documentId: 'doc-123', selectedText: 'Texto original', replacement: 'Texto revisado', capturedRange: captured, accessToken: apiToken, fetcher })).rejects.toThrow('documento mudou');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('makes no write request when the selection is repeated', async () => {
    const repeated = documentWithText('Texto original e Texto original\n');
    const fetcher = vi.fn().mockResolvedValue(jsonResponse(repeated));
    await expect(applyGoogleDocsReplacement({ documentId: 'doc-123', selectedText: 'Texto original', replacement: 'Texto revisado', capturedRange: captured, accessToken: apiToken, fetcher })).rejects.toThrow('não pôde ser localizado com segurança');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
