export interface GoogleDocsSelectionState {
  text: string;
  beforeContext: string;
  afterContext: string;
}

export function isGoogleDocsSelectionCurrent(
  captured: GoogleDocsSelectionState,
  current: GoogleDocsSelectionState
): boolean {
  if (!captured.text.trim() || current.text !== captured.text) return false;
  if (captured.beforeContext && !current.beforeContext.endsWith(captured.beforeContext)) return false;
  if (captured.afterContext && !current.afterContext.startsWith(captured.afterContext)) return false;
  return true;
}

export const READ_GOOGLE_DOCS_SELECTION = `(() => {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  const before = document.createRange();
  before.selectNodeContents(document.body);
  before.setEnd(range.startContainer, range.startOffset);
  const after = document.createRange();
  after.selectNodeContents(document.body);
  after.setStart(range.endContainer, range.endOffset);
  return {
    text: selection.toString(),
    beforeContext: before.toString().slice(-120),
    afterContext: after.toString().slice(0, 120)
  };
})()`;
