export type EditorKind = 'textarea' | 'text-input' | 'contenteditable' | 'google-docs' | 'readonly';

export interface SelectionSnapshot {
  kind: EditorKind;
  text: string;
  beforeContext: string;
  afterContext: string;
  capturedAt: number;
  url: string;
  field?: HTMLInputElement | HTMLTextAreaElement;
  start?: number;
  end?: number;
  range?: Range;
}

export interface ApplyResult {
  applied: boolean;
  reason?: string;
  undoPreserved: boolean;
}

const TEXT_INPUT_TYPES = new Set(['text', 'search', 'url', 'tel', 'email']);
const CONTEXT_WINDOW = 120;

function editableField(element: Element | null): HTMLInputElement | HTMLTextAreaElement | null {
  if (element instanceof HTMLTextAreaElement) return element;
  if (element instanceof HTMLInputElement && TEXT_INPUT_TYPES.has(element.type)) return element;
  return null;
}

function contextAround(value: string, start: number, end: number): Pick<SelectionSnapshot, 'beforeContext' | 'afterContext'> {
  return {
    beforeContext: value.slice(Math.max(0, start - CONTEXT_WINDOW), start),
    afterContext: value.slice(end, end + CONTEXT_WINDOW)
  };
}

function findAnchoredTextRange(value: string, snapshot: SelectionSnapshot): { start: number; end: number } | null {
  const matches: Array<{ start: number; end: number }> = [];
  let candidate = value.indexOf(snapshot.text);
  while (candidate >= 0) {
    const end = candidate + snapshot.text.length;
    const before = value.slice(Math.max(0, candidate - snapshot.beforeContext.length), candidate);
    const after = value.slice(end, end + snapshot.afterContext.length);
    if (before === snapshot.beforeContext && after === snapshot.afterContext) matches.push({ start: candidate, end });
    candidate = value.indexOf(snapshot.text, candidate + 1);
  }
  return matches.length === 1 ? matches[0]! : null;
}

function contextAroundRange(doc: Document, range: Range, root: Node = doc.body): Pick<SelectionSnapshot, 'beforeContext' | 'afterContext'> {
  try {
    const before = doc.createRange();
    before.selectNodeContents(root);
    before.setEnd(range.startContainer, range.startOffset);
    const after = doc.createRange();
    after.selectNodeContents(root);
    after.setStart(range.endContainer, range.endOffset);
    return { beforeContext: before.toString().slice(-CONTEXT_WINDOW), afterContext: after.toString().slice(0, CONTEXT_WINDOW) };
  } catch {
    return { beforeContext: '', afterContext: '' };
  }
}

export function captureSelection(doc: Document = document, url = doc.location?.href ?? ''): SelectionSnapshot | null {
  const field = editableField(doc.activeElement);
  if (field && field.selectionStart !== null && field.selectionEnd !== null && field.selectionEnd > field.selectionStart) {
    const start = field.selectionStart;
    const end = field.selectionEnd;
    const value = field.value;
    return {
      kind: field instanceof HTMLTextAreaElement ? 'textarea' : 'text-input',
      text: value.slice(start, end),
      ...contextAround(value, start, end),
      capturedAt: Date.now(),
      url,
      field,
      start,
      end
    };
  }

  const selection = doc.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0).cloneRange();
  const text = selection.toString();
  if (!text.trim()) return null;

  const root = range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
    ? range.commonAncestorContainer as Element
    : range.commonAncestorContainer.parentElement;
  const editable = root?.closest('[contenteditable="true"], [contenteditable="plaintext-only"]') as HTMLElement | null;
  let isGoogleDocs = false;
  try { isGoogleDocs = new URL(url).hostname === 'docs.google.com'; } catch { /* no valid URL */ }
  const kind: EditorKind = editable ? 'contenteditable' : isGoogleDocs ? 'google-docs' : 'readonly';
  const contextRoot = editable ?? doc.body ?? doc.documentElement;
  const context = contextRoot
    ? contextAroundRange(doc, range, contextRoot)
    : { beforeContext: '', afterContext: '' };
  return {
    kind,
    text,
    ...context,
    capturedAt: Date.now(),
    url,
    range: editable || isGoogleDocs ? range : undefined
  };
}

function dispatchInput(field: HTMLInputElement | HTMLTextAreaElement, insertedText: string): void {
  let event: Event;
  try {
    event = new InputEvent('input', { bubbles: true, inputType: 'insertText', data: insertedText });
  } catch {
    event = new Event('input', { bubbles: true });
  }
  field.dispatchEvent(event);
}

export function applyReplacement(snapshot: SelectionSnapshot, replacement: string, doc: Document = document): ApplyResult {
  if (!replacement.trim()) return { applied: false, reason: 'A sugestão está vazia.', undoPreserved: false };

  if (snapshot.kind === 'textarea' || snapshot.kind === 'text-input') {
    const field = snapshot.field;
    if (!field?.isConnected || snapshot.start === undefined || snapshot.end === undefined) {
      return { applied: false, reason: 'O editor original não está mais disponível.', undoPreserved: false };
    }
    const target = findAnchoredTextRange(field.value, snapshot);
    if (!target) {
      return { applied: false, reason: 'A seleção mudou ou não pôde ser localizada sem ambiguidade. Selecione novamente para evitar substituir o trecho errado.', undoPreserved: false };
    }
    const { start, end } = target;

    field.focus();
    field.setSelectionRange(start, end);
    const originalValue = field.value;
    if (typeof doc.execCommand === 'function') {
      const inserted = doc.execCommand('insertText', false, replacement);
      if (inserted && field.value === originalValue.slice(0, start) + replacement + originalValue.slice(end)) {
        return { applied: true, undoPreserved: true };
      }
      if (field.value !== originalValue) {
        field.value = originalValue;
        dispatchInput(field, snapshot.text);
        return { applied: false, reason: 'O editor aceitou uma substituição inesperada; o valor anterior foi restaurado. Tente novamente.', undoPreserved: false };
      }
    }

    field.setRangeText(replacement, start, end, 'end');
    dispatchInput(field, replacement);
    const expected = originalValue.slice(0, start) + replacement + originalValue.slice(end);
    if (field.value !== expected) return { applied: false, reason: 'O editor não confirmou a substituição.', undoPreserved: false };
    return { applied: true, undoPreserved: false };
  }

  if (snapshot.kind === 'contenteditable') {
    const range = snapshot.range;
    if (!range || !range.startContainer.isConnected || range.toString() !== snapshot.text) {
      return { applied: false, reason: 'A seleção do editor mudou desde a captura. Selecione novamente.', undoPreserved: false };
    }
    const editable = range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
      ? range.commonAncestorContainer as Element
      : range.commonAncestorContainer.parentElement;
    const editor = editable?.closest('[contenteditable="true"], [contenteditable="plaintext-only"]') as HTMLElement | null;
    if (!editor) return { applied: false, reason: 'O editor deixou de ser editável.', undoPreserved: false };
    const currentContext = contextAroundRange(doc, range, editor);
    if (currentContext.beforeContext !== snapshot.beforeContext || currentContext.afterContext !== snapshot.afterContext) {
      return { applied: false, reason: 'O contexto próximo à seleção mudou desde a captura. Gere uma nova sugestão para evitar perda de texto.', undoPreserved: false };
    }
    editor.focus();
    const selection = doc.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    if (typeof doc.execCommand === 'function' && doc.execCommand('insertText', false, replacement)) {
      return { applied: true, undoPreserved: true };
    }
    return { applied: false, reason: 'Este editor não confirmou uma inserção com histórico de desfazer. Nenhuma alteração foi aplicada.', undoPreserved: false };
  }

  if (snapshot.kind === 'google-docs') {
    return { applied: false, reason: 'A seleção do Google Docs só pode ser aplicada pelo adapter experimental com chrome.debugger, depois de validar o texto e o contexto atuais.', undoPreserved: false };
  }
  return { applied: false, reason: 'Esta página permite revisar e copiar a sugestão, mas não é um editor que a extensão possa alterar com segurança.', undoPreserved: false };
}
