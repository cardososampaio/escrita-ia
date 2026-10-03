export interface GoogleDocsRange {
  startIndex: number;
  endIndex: number;
  tabId: string | undefined;
  revisionId: string;
}

export type RangeLookupResult =
  | { ok: true; range: GoogleDocsRange }
  | { ok: false; reason: 'invalid-selection' | 'unavailable' | 'not-found' | 'ambiguous' | 'unsupported-boundary' };

type JsonObject = Record<string, unknown>;
type TextRun = { content: string; startIndex: number; tabId?: string };

function object(value: unknown): JsonObject | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as JsonObject : undefined;
}

function index(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

function collectParagraphRuns(body: unknown, tabId?: string): TextRun[][] {
  const result: TextRun[][] = [];
  const content = object(body)?.content;
  if (!Array.isArray(content)) return result;
  let pending: TextRun[] = [];
  const flush = (): void => {
    if (pending.length) result.push(pending);
    pending = [];
  };
  for (const raw of content) {
    const element = object(raw);
    if (!element) { flush(); continue; }
    const paragraph = object(element.paragraph);
    if (paragraph) {
      const paragraphElements = Array.isArray(paragraph.elements) ? paragraph.elements : [];
      for (const rawPart of paragraphElements) {
        const part = object(rawPart);
        const textRun = object(part?.textRun);
        const startIndex = index(part?.startIndex);
        const text = textRun?.content;
        if (typeof text === 'string' && startIndex !== undefined && text.length) {
          pending.push({ content: text, startIndex, tabId });
        } else {
          flush();
        }
      }
      continue;
    }
    flush();
    const table = object(element.table);
    const rows = Array.isArray(table?.tableRows) ? table!.tableRows as unknown[] : [];
    for (const rawRow of rows) {
      const row = object(rawRow);
      const cells = Array.isArray(row?.tableCells) ? row!.tableCells as unknown[] : [];
      for (const rawCell of cells) {
        const cell = object(rawCell);
        result.push(...collectParagraphRuns({ content: cell?.content }, tabId));
      }
    }
  }
  flush();
  return result;
}

function documentBlocks(document: unknown): Array<{ text: string; indexes: number[]; tabId?: string }> {
  const doc = object(document);
  const blocks: Array<{ text: string; indexes: number[]; tabId?: string }> = [];
  const tabs = Array.isArray(doc?.tabs) ? doc!.tabs as unknown[] : [];
  const addBody = (body: unknown, tabId?: string): void => {
    for (const runs of collectParagraphRuns(body, tabId)) {
      let current: { text: string; indexes: number[]; tabId?: string } | undefined;
      for (const run of runs) {
        if (!current || current.tabId !== run.tabId || current.indexes[current.indexes.length - 1]! + 1 !== run.startIndex) {
          current = { text: '', indexes: [], tabId: run.tabId };
          blocks.push(current);
        }
        current.text += run.content;
        for (let offset = 0; offset < run.content.length; offset++) current.indexes.push(run.startIndex + offset);
      }
    }
  };
  const visitTab = (rawTab: unknown): void => {
    const tab = object(rawTab);
    const properties = object(tab?.tabProperties);
    const tabId = typeof properties?.tabId === 'string' ? properties.tabId : undefined;
    const documentTab = object(tab?.documentTab);
    if (documentTab?.body) addBody(documentTab.body, tabId);
    const children = Array.isArray(tab?.childTabs) ? tab!.childTabs as unknown[] : [];
    children.forEach(visitTab);
  };
  if (tabs.length) tabs.forEach(visitTab);
  else if (doc?.body) addBody(doc.body);
  return blocks;
}

function documentContainers(document: unknown): Record<string, unknown>[] {
  const root = object(document);
  if (!root) return [];
  const containers: Record<string, unknown>[] = [];
  const pending: unknown[] = [root];
  const seen = new Set<object>();
  while (pending.length) {
    const current = object(pending.pop());
    if (!current || seen.has(current)) continue;
    seen.add(current);
    containers.push(current);
    if (Array.isArray(current.tabs)) pending.push(...current.tabs);
    if (Array.isArray(current.childTabs)) pending.push(...current.childTabs);
    if (current.documentTab && typeof current.documentTab === 'object') pending.push(current.documentTab);
  }
  return containers;
}

function hasUnsupportedSegmentMatch(document: unknown, selection: string): boolean {
  for (const container of documentContainers(document)) {
    for (const key of ['headers', 'footers', 'footnotes']) {
      const segments = object(container[key]);
      if (!segments) continue;
      for (const segment of Object.values(segments)) {
        for (const runs of collectParagraphRuns(segment)) {
          let text = '';
          let previousEnd: number | undefined;
          for (const run of runs) {
            if (previousEnd !== undefined && previousEnd !== run.startIndex) {
              if (text.includes(selection)) return true;
              text = '';
            }
            text += run.content;
            previousEnd = run.startIndex + run.content.length;
          }
          if (text.includes(selection)) return true;
        }
      }
    }
  }
  return false;
}

function normalizeSelection(text: string): string {
  return text.replace(/\r\n/g, '\n');
}

export function findUniqueTextRange(document: unknown, selectedText: string): RangeLookupResult {
  const doc = object(document);
  const revisionId = typeof doc?.revisionId === 'string' ? doc.revisionId : '';
  const selection = normalizeSelection(selectedText);
  if (!selection.trim() || selection.length > 120_000) return { ok: false, reason: 'invalid-selection' };
  if (!revisionId) return { ok: false, reason: 'unavailable' };
  if (selection.endsWith('\n')) return { ok: false, reason: 'unsupported-boundary' };
  if (hasUnsupportedSegmentMatch(document, selection)) return { ok: false, reason: 'unsupported-boundary' };

  const matches: GoogleDocsRange[] = [];
  for (const block of documentBlocks(document)) {
    let from = 0;
    while (from <= block.text.length - selection.length) {
      const offset = block.text.indexOf(selection, from);
      if (offset < 0) break;
      const indexes = block.indexes.slice(offset, offset + selection.length);
      if (indexes.length === selection.length && indexes.every((value, i) => i === 0 || value === indexes[i - 1]! + 1)) {
        matches.push({
          startIndex: indexes[0]!,
          endIndex: indexes[indexes.length - 1]! + 1,
          tabId: block.tabId,
          revisionId
        });
      }
      from = offset + 1;
    }
  }
  if (matches.length === 0) return { ok: false, reason: 'not-found' };
  if (matches.length !== 1) return { ok: false, reason: 'ambiguous' };
  return { ok: true, range: matches[0]! };
}

const DOC_ID_PATTERN = /^[A-Za-z0-9_-]+$/;
const MAX_DOC_TEXT = 120_000;
type Fetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export function parseGoogleDocumentId(rawUrl: string): string | null {
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== 'https:' || url.hostname !== 'docs.google.com') return null;
    const match = url.pathname.match(/^\/document\/d\/([^/]+)(?:\/|$)/);
    if (!match || !DOC_ID_PATTERN.test(match[1]!)) return null;
    return match[1]!;
  } catch {
    return null;
  }
}

function validateApiInput(documentId: string, accessToken: string): void {
  if (!DOC_ID_PATTERN.test(documentId)) throw new Error('O identificador do documento Google Docs é inválido.');
  if (!accessToken || accessToken.length > 8192) throw new Error('Conecte novamente sua conta Google para continuar.');
}

function apiError(status: number, operation: 'leitura' | 'atualização'): Error {
  if (status === 401 || status === 403) return new Error('Google Docs recusou o acesso. Conecte uma conta com permissão para editar este documento.');
  if (status === 404) return new Error('Documento do Google Docs não encontrado ou sem acesso.');
  if (status === 400) return new Error(`Google Docs recusou a ${operation} (HTTP 400). Atualize a seleção e confira o documento antes de tentar novamente.`);
  if (status === 409 || status === 412) return new Error('O documento mudou durante a revisão. Importe a seleção novamente antes de aplicar.');
  return new Error(`Falha na API do Google Docs (HTTP ${status}). O conteúdo da resposta foi omitido.`);
}

async function ensureApiOk(response: Response, operation: 'leitura' | 'atualização'): Promise<void> {
  if (response.ok) return;
  const status = response.status;
  try { await response.body?.cancel(); } catch { /* Never expose provider/API response details. */ }
  throw apiError(status, operation);
}

export async function getGoogleDocsDocument(documentId: string, accessToken: string, fetcher: Fetcher = fetch): Promise<unknown> {
  validateApiInput(documentId, accessToken);
  let response: Response;
  try {
    response = await fetcher(`https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}?includeTabsContent=true&suggestionsViewMode=SUGGESTIONS_INLINE`, {
      method: 'GET',
      headers: { authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
      credentials: 'omit'
    });
  } catch {
    throw new Error('Não foi possível conectar à API do Google Docs. Verifique sua conexão e tente novamente.');
  }
  await ensureApiOk(response, 'leitura');
  try {
    const document: unknown = await response.json();
    const doc = object(document);
    if (!doc || doc.documentId !== documentId || typeof doc.revisionId !== 'string' || !doc.revisionId) throw new Error('Documento recebido sem identificador correspondente ou revisão legível.');
    return document;
  } catch {
    throw new Error('A API do Google Docs retornou um documento inválido ou sem revisão.');
  }
}

export async function applyGoogleDocsReplacement(input: {
  documentId: string;
  selectedText: string;
  replacement: string;
  capturedRange: GoogleDocsRange;
  accessToken: string;
  fetcher?: Fetcher;
}): Promise<void> {
  if (!input.replacement.trim() || input.replacement.length > MAX_DOC_TEXT) throw new Error('A sugestão está vazia ou excede o limite de 120.000 caracteres.');
  validateApiInput(input.documentId, input.accessToken);
  const fetcher = input.fetcher ?? fetch;
  const current = await getGoogleDocsDocument(input.documentId, input.accessToken, fetcher);
  const doc = object(current)!;
  if (doc.revisionId !== input.capturedRange.revisionId) throw new Error('O documento mudou após a revisão. Importe a seleção novamente antes de aplicar.');
  const located = findUniqueTextRange(current, input.selectedText);
  if (!located.ok || located.range.startIndex !== input.capturedRange.startIndex || located.range.endIndex !== input.capturedRange.endIndex || located.range.tabId !== input.capturedRange.tabId) {
    throw new Error('O trecho selecionado não pôde ser localizado com segurança. Nada foi aplicado; importe a seleção novamente.');
  }

  const range = {
    startIndex: input.capturedRange.startIndex,
    endIndex: input.capturedRange.endIndex,
    ...(input.capturedRange.tabId ? { tabId: input.capturedRange.tabId } : {})
  };
  const location = {
    index: input.capturedRange.startIndex,
    ...(input.capturedRange.tabId ? { tabId: input.capturedRange.tabId } : {})
  };
  let response: Response;
  try {
    response = await fetcher(`https://docs.googleapis.com/v1/documents/${encodeURIComponent(input.documentId)}:batchUpdate`, {
      method: 'POST',
      headers: { authorization: `Bearer ${input.accessToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        requests: [
          { deleteContentRange: { range } },
          { insertText: { location, text: input.replacement } }
        ],
        writeControl: { requiredRevisionId: input.capturedRange.revisionId }
      }),
      cache: 'no-store',
      credentials: 'omit'
    });
  } catch {
    throw new Error('Não foi possível enviar a alteração ao Google Docs. O estado do documento deve ser conferido antes de tentar novamente.');
  }
  await ensureApiOk(response, 'atualização');
}

