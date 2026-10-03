import { applyReplacement, captureSelection, type SelectionSnapshot } from './editors/dom.js';
import { GoogleDocsAdapter, type DocsCapture } from './editors/google-docs/adapter.js';
import { findDocsAnchorRect } from './editors/google-docs/anchor.js';
import { formattingWarning } from './editors/google-docs/formatting.js';
import { findDocsEditableTarget, isGoogleDocsDocumentUrl } from './editors/google-docs/frame.js';
import { parseGoogleDocumentId, type GoogleDocsRange } from './editors/google-docs-api.js';
import { extractPageContent, extractVisibleYouTubeTranscript } from './extractors/content.js';
import { openAssistant, type ApplyFeedback, type AssistantHandle, type EditSession } from './ui/assistant.js';
import { createLauncher } from './ui/launcher.js';
import { anchorFromDrag, type LineAnchor } from './ui/placement.js';
import { createUiRoot } from './ui/root.js';

const CONTENT_SCRIPT_GUARD = '__academicWritingAssistantLoaded';
const win = window as Window & { [CONTENT_SCRIPT_GUARD]?: boolean };
if (!win[CONTENT_SCRIPT_GUARD] && document.documentElement && window.top === window.self) {
  win[CONTENT_SCRIPT_GUARD] = true;
  initialize();
}

interface ContentSettings { docsApiMode: boolean; showIdleLauncher: boolean }

function initialize(): void {
  const ui = createUiRoot(document);
  const onDocs = isGoogleDocsDocumentUrl(location.href);
  let assistant: AssistantHandle | null = null;
  let assistantIsManual = false;
  let settings: ContentSettings = { docsApiMode: false, showIdleLauncher: false };
  void chrome.runtime.sendMessage({ type: 'GET_CONTENT_SETTINGS' })
    .then((value: Partial<ContentSettings> | undefined) => {
      settings = { docsApiMode: Boolean(value?.docsApiMode), showIdleLauncher: Boolean(value?.showIdleLauncher) };
      refreshLauncher();
    })
    .catch(() => undefined);

  const openOptions = (): void => { void chrome.runtime.sendMessage({ type: 'OPEN_OPTIONS' }).catch(() => undefined); };

  const closeAssistant = (): void => { assistant?.close(); };
  const open = (session: EditSession | null, anchor: DOMRect | null, manualHint?: string, makeManualSession?: (text: string) => EditSession): void => {
    closeAssistant();
    launcher.hide();
    assistantIsManual = !session;
    assistant = openAssistant({
      ui,
      anchor,
      session,
      manualHint,
      makeManualSession,
      onOpenOptions: openOptions,
      onClose: () => {
        assistant = null;
        assistantIsManual = false;
        refreshLauncher();
      }
    });
  };

  // ---------- Editores comuns (textarea, input, contenteditable, páginas) ----------
  const domSession = (snapshot: SelectionSnapshot): EditSession => {
    const context = [snapshot.beforeContext.slice(-500), '⟦trecho selecionado⟧', snapshot.afterContext.slice(0, 500)].join('');
    const readonly = snapshot.kind === 'readonly';
    return {
      text: snapshot.text,
      context,
      sourceUrl: snapshot.url,
      pageTitle: document.title,
      editorLabel: readonly ? 'Página' : snapshot.kind === 'contenteditable' ? 'Editor da página' : 'Campo de texto',
      canApply: !readonly,
      applyLabel: 'Substituir no documento',
      warning: readonly ? 'Esta página não é um editor: você pode revisar e copiar a sugestão, mas ela não será aplicada aqui.' : null,
      keepEditorFocus: false,
      isValid: () => true,
      invalidReason: () => null,
      async apply(text: string): Promise<ApplyFeedback> {
        const result = applyReplacement(snapshot, text, document);
        if (!result.applied) return { ok: false, message: result.reason ?? 'Não foi possível aplicar a sugestão.' };
        return {
          ok: true,
          message: result.undoPreserved
            ? 'Alteração aplicada. Use Ctrl+Z no editor para desfazer.'
            : 'Alteração aplicada. Este editor não confirmou o histórico de desfazer; confira o texto.'
        };
      }
    };
  };

  let currentSnapshot: SelectionSnapshot | null = null;
  const snapshotRect = (snapshot: SelectionSnapshot): DOMRect | null => {
    try {
      if (snapshot.range) return snapshot.range.getBoundingClientRect();
      if (snapshot.field) return snapshot.field.getBoundingClientRect();
    } catch { /* Range desconectado. */ }
    return null;
  };

  // ---------- Google Docs ----------
  const docsAdapter = onDocs ? new GoogleDocsAdapter(document, (event) => ui.isOwnEvent(event)) : null;
  let lastPointer: DOMRect | null = null;
  let pointerDown: { x: number; y: number } | null = null;
  let dragAnchor: LineAnchor | null = null;
  if (onDocs) {
    document.addEventListener('mousedown', (event) => {
      if (!ui.isOwnEvent(event)) pointerDown = { x: event.clientX, y: event.clientY };
    }, true);
    document.addEventListener('mouseup', (event) => {
      if (ui.isOwnEvent(event)) return;
      lastPointer = new DOMRect(event.clientX, event.clientY + 14, 0, 0);
      const caret = findDocsAnchorRect(document);
      dragAnchor = anchorFromDrag(pointerDown ?? { x: event.clientX, y: event.clientY }, { x: event.clientX, y: event.clientY }, caret?.height && caret.height > 8 ? caret.height + 4 : 22);
    }, true);
    document.addEventListener('keydown', () => { dragAnchor = null; }, true);
    document.addEventListener('scroll', () => { lastPointer = null; dragAnchor = null; }, { capture: true, passive: true });
  }
  const docsAnchor = (): DOMRect | null => findDocsAnchorRect(document) ?? lastPointer;
  /** Linha de referência para o ícone: início do arraste do mouse ou, pelo teclado, o cursor. */
  const launcherAnchor = (): LineAnchor | null => {
    if (dragAnchor) return dragAnchor;
    const caret = findDocsAnchorRect(document);
    return caret ? { x: caret.left, lineTop: caret.top, lineBottom: caret.bottom } : null;
  };

  const applyThroughDocsApi = async (capture: DocsCapture, text: string): Promise<ApplyFeedback> => {
    const documentId = parseGoogleDocumentId(location.href);
    if (!documentId) return { ok: false, message: 'Não consegui identificar este documento.' };
    const located = await chrome.runtime.sendMessage({ type: 'CAPTURE_GOOGLE_DOCS', documentId, selectedText: capture.text }) as { ok?: boolean; error?: string; capturedRange?: GoogleDocsRange };
    if (!located?.ok || !located.capturedRange) return { ok: false, message: located?.error ?? 'Não foi possível localizar o trecho pela Docs API.' };
    const applied = await chrome.runtime.sendMessage({ type: 'APPLY_GOOGLE_DOCS_API', documentId, selectedText: capture.text, replacement: text, capturedRange: located.capturedRange }) as { ok?: boolean; error?: string };
    if (!applied?.ok) return { ok: false, message: applied?.error ?? 'O Google Docs não confirmou a atualização.' };
    return { ok: true, message: 'Docs API confirmou a atualização. Confira o documento (edições via API podem não ser desfeitas com Ctrl+Z).' };
  };

  const docsSession = (capture: DocsCapture): EditSession => {
    const adapter = docsAdapter!;
    return {
      text: capture.text,
      context: '',
      sourceUrl: location.href,
      pageTitle: document.title.replace(/ - Google Docs$/, ''),
      editorLabel: 'Google Docs',
      canApply: true,
      applyLabel: 'Substituir no documento',
      warning: formattingWarning(capture.formatting),
      keepEditorFocus: true,
      isValid: () => adapter.isValid(capture),
      invalidReason: () => adapter.invalidationReason(),
      subscribe: (listener) => adapter.onCaptureChange(() => listener()),
      async apply(text: string): Promise<ApplyFeedback> {
        if (!adapter.isValid(capture)) {
          return { ok: false, message: 'A seleção do documento mudou desde a captura. Nada foi aplicado; selecione o trecho de novo.' };
        }
        if (settings.docsApiMode) return applyThroughDocsApi(capture, text);
        const result = await adapter.apply(capture, text);
        if (result.status === 'applied') return { ok: true, message: 'Aplicado no Google Docs. Ctrl+Z desfaz.' };
        return { ok: false, message: result.reason };
      },
      afterCopy: () => adapter.focusEditor()
        ? 'Sugestão copiada. O foco voltou ao documento: pressione Ctrl+V para substituir a seleção (Ctrl+Z desfaz).'
        : 'Sugestão copiada. Clique no documento, selecione o trecho e pressione Ctrl+V.'
    };
  };

  const docsManualSession = (text: string): EditSession => ({
    text,
    context: '',
    sourceUrl: location.href,
    pageTitle: document.title.replace(/ - Google Docs$/, ''),
    editorLabel: 'Texto colado',
    canApply: false,
    applyLabel: 'Substituir',
    warning: null,
    keepEditorFocus: false,
    isValid: () => true,
    invalidReason: () => null,
    apply: async () => ({ ok: false, message: 'Use “Copiar” e cole no documento com Ctrl+V.' }),
    afterCopy: () => docsAdapter?.focusEditor()
      ? 'Sugestão copiada. Selecione o trecho no documento e pressione Ctrl+V.'
      : 'Sugestão copiada. Volte ao documento, selecione o trecho e pressione Ctrl+V.'
  });

  const DOCS_MANUAL_HINT = 'Nenhum trecho selecionado. Selecione o texto no documento: este painel será preenchido sozinho. Se isso não acontecer, cole o texto abaixo (a sugestão então precisará ser colada com Ctrl+V).';

  const openDocs = (): void => {
    const capture = docsAdapter?.captureNow() ?? null;
    const anchor = docsAnchor();
    if (capture) open(docsSession(capture), anchor);
    else open(null, anchor, DOCS_MANUAL_HINT, docsManualSession);
  };

  // ---------- Acionador ----------
  const launcher = createLauncher(ui, () => {
    if (onDocs) {
      openDocs();
      return;
    }
    const snapshot = captureSelection(document, location.href) ?? currentSnapshot;
    if (snapshot) open(domSession(snapshot), snapshotRect(snapshot));
  });

  function refreshLauncher(): void {
    if (assistant) {
      launcher.hide();
      return;
    }
    if (onDocs) {
      const capture = docsAdapter?.currentCapture();
      if (capture) launcher.show({ label: 'Revisar com IA', rect: docsAnchor(), above: launcherAnchor(), title: 'Revisar a seleção com IA (Ctrl+Shift+Y)' });
      else if (settings.showIdleLauncher) launcher.show({ label: 'Escrita IA', rect: null, idle: true, title: 'Selecione um trecho do documento para revisar com IA' });
      else launcher.hide();
      return;
    }
    if (document.activeElement === ui.host) return;
    const snapshot = captureSelection(document, location.href);
    if (!snapshot || snapshot.text.trim().length < 3) {
      currentSnapshot = null;
      launcher.hide();
      return;
    }
    currentSnapshot = snapshot;
    launcher.show({ label: 'Revisar com IA', rect: snapshotRect(snapshot), title: 'Revisar a seleção com IA (Ctrl+Shift+Y)' });
  }

  if (docsAdapter) {
    docsAdapter.start();
    docsAdapter.onCaptureChange((capture) => {
      if (capture && assistant && assistantIsManual && !assistant.isBusy()) {
        assistantIsManual = false;
        assistant.setSession(docsSession(capture));
        return;
      }
      refreshLauncher();
    });
    // No Docs o foco fica no documento enquanto o painel está aberto: o Esc precisa ser ouvido lá.
    const escTargets = new WeakSet<EventTarget>();
    const onEscape = (event: Event): void => {
      if ((event as KeyboardEvent).key === 'Escape' && assistant && !ui.isOwnEvent(event)) closeAssistant();
    };
    const listenEscape = (): void => {
      for (const target of [document, findDocsEditableTarget(document)?.frameDocument]) {
        if (!target || escTargets.has(target)) continue;
        escTargets.add(target);
        target.addEventListener('keydown', onEscape, true);
      }
    };
    listenEscape();
    window.setInterval(listenEscape, 2_000);
    let scrollFrame = 0;
    document.addEventListener('scroll', () => {
      if (scrollFrame || !launcher.visible) return;
      scrollFrame = requestAnimationFrame(() => { scrollFrame = 0; refreshLauncher(); });
    }, { capture: true, passive: true });
  } else {
    const sync = (): void => { window.setTimeout(refreshLauncher, 0); };
    document.addEventListener('selectionchange', sync);
    document.addEventListener('mouseup', sync);
    document.addEventListener('keyup', sync);
  }
  refreshLauncher();

  chrome.runtime.onMessage.addListener((message: { type?: string }, _sender, sendResponse) => {
    if (message.type === 'OPEN_ASSISTANT') {
      if (onDocs) openDocs();
      else {
        const snapshot = captureSelection(document, location.href) ?? currentSnapshot;
        if (snapshot && snapshot.text.trim()) open(domSession(snapshot), snapshotRect(snapshot));
        else ui.toast('Selecione um trecho de texto e tente de novo.');
      }
      sendResponse({ ok: true });
      return false;
    }
    if (message.type === 'GET_PAGE_CONTENT') {
      sendResponse({ ok: true, content: extractPageContent(document, location.href) });
      return false;
    }
    if (message.type === 'GET_YOUTUBE_TRANSCRIPT') {
      sendResponse({ ok: true, content: extractVisibleYouTubeTranscript(document, location.href) });
      return false;
    }
    if (message.type === 'PING') {
      sendResponse({ ok: true, url: location.href });
      return false;
    }
    return false;
  });
}
