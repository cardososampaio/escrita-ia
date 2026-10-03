import { nativeCopyEvent, readDocsSelection, watchDocsCopies, type CopiedSelection, type CopyEventFactory } from './copy.js';
import { analyzeFormatting, type FormattingReport } from './formatting.js';
import { findDocsEditableTarget } from './frame.js';
import { createSelectionGuard, type SelectionGuard } from './guard.js';
import { dispatchSyntheticPaste, nativePasteEvent, type PasteEventFactory } from './paste.js';

export interface DocsCapture extends CopiedSelection {
  formatting: FormattingReport;
}

export type DocsApplyResult =
  /** O Docs processou a colagem (a seleção deixou de ser o trecho original). */
  | { status: 'applied' }
  /** Nada mudou no documento: seguro oferecer Copiar + Ctrl+V. */
  | { status: 'not-applied'; reason: string }
  /** Recusado antes de qualquer tentativa de escrita. */
  | { status: 'refused'; reason: string };

export type DocsAdapterMode = 'native' | 'degraded';

interface AdapterOptions {
  maxCaptureAgeMs?: number;
  makePasteEvent?: PasteEventFactory;
  makeCopyEvent?: CopyEventFactory;
  pollMs?: number;
  verifyTimeoutMs?: number;
  verifyIntervalMs?: number;
  /** Atraso entre o fim de uma seleção (mouseup/keyup) e a leitura. */
  detectDelayMs?: number;
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Integração com o Google Docs pelo próprio editor, como o usuário faria (validado no Docs real):
 *  - leitura: evento `copy` sintético no iframe de texto, que o Docs preenche com a seleção
 *    (sem usar a área de transferência), disparado ao terminar uma seleção ou ao clicar no ícone;
 *  - escrita: `paste` sintético no mesmo iframe, registrado no histórico de undo do Docs.
 * Antes de colar, a seleção é relida e precisa ser idêntica ao trecho revisado; qualquer interação
 * com o documento depois da captura a invalida; cada captura só pode ser aplicada uma vez.
 */
export class GoogleDocsAdapter {
  private readonly options: Required<AdapterOptions>;
  private capture: DocsCapture | null = null;
  private guard: SelectionGuard | null = null;
  private frameDocument: Document | null = null;
  private stopWatching: (() => void) | null = null;
  private poll: ReturnType<typeof setInterval> | null = null;
  private detectTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly consumed = new WeakSet<DocsCapture>();
  private readonly listeners = new Set<(capture: DocsCapture | null) => void>();
  private readonly detachInputListeners: Array<() => void> = [];

  constructor(private readonly doc: Document, private readonly isOwnUiEvent: (event: Event) => boolean, options: AdapterOptions = {}) {
    this.options = {
      maxCaptureAgeMs: options.maxCaptureAgeMs ?? 30 * 60_000,
      makePasteEvent: options.makePasteEvent ?? nativePasteEvent,
      makeCopyEvent: options.makeCopyEvent ?? nativeCopyEvent,
      pollMs: options.pollMs ?? 1_500,
      verifyTimeoutMs: options.verifyTimeoutMs ?? 2_500,
      verifyIntervalMs: options.verifyIntervalMs ?? 50,
      detectDelayMs: options.detectDelayMs ?? 60
    };
  }

  get mode(): DocsAdapterMode {
    return this.frameDocument ? 'native' : 'degraded';
  }

  start(): DocsAdapterMode {
    this.attach();
    if (!this.poll && this.options.pollMs > 0) this.poll = setInterval(() => this.attach(), this.options.pollMs);
    const onMouseUp = (event: Event): void => { if (!this.isOwnUiEvent(event)) this.scheduleDetect(); };
    this.doc.addEventListener('mouseup', onMouseUp, true);
    this.detachInputListeners.push(() => this.doc.removeEventListener('mouseup', onMouseUp, true));
    return this.mode;
  }

  stop(): void {
    if (this.poll) clearInterval(this.poll);
    this.poll = null;
    if (this.detectTimer) clearTimeout(this.detectTimer);
    this.detachInputListeners.splice(0).forEach((detach) => detach());
    this.detachFrame();
    this.clearCapture();
  }

  onCaptureChange(listener: (capture: DocsCapture | null) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Captura válida mais recente (não invalidada, não aplicada, não expirada). */
  currentCapture(now = Date.now()): DocsCapture | null {
    const capture = this.capture;
    if (!capture || !this.guard?.valid || this.consumed.has(capture)) return null;
    if (now - capture.copiedAt > this.options.maxCaptureAgeMs) {
      this.clearCapture();
      return null;
    }
    return capture;
  }

  /** Lê a seleção atual do documento agora (ícone, atalho). Devolve null se não houver seleção. */
  captureNow(): DocsCapture | null {
    this.attach();
    const located = findDocsEditableTarget(this.doc);
    if (!located) return null;
    const { text, html } = readDocsSelection(located.target, this.options.makeCopyEvent);
    if (!text.trim()) return this.currentCapture();
    const current = this.currentCapture();
    if (current && current.text === text) return current;
    return this.setCapture({ text, html, copiedAt: Date.now() });
  }

  invalidationReason(): string | null {
    return this.guard?.reason ?? null;
  }

  isValid(capture: DocsCapture): boolean {
    return this.capture === capture && this.currentCapture() === capture;
  }

  async apply(capture: DocsCapture, replacement: string): Promise<DocsApplyResult> {
    if (!replacement.trim()) return { status: 'refused', reason: 'A sugestão está vazia.' };
    if (this.consumed.has(capture)) return { status: 'refused', reason: 'Esta sugestão já foi aplicada. Selecione o trecho novamente para outra revisão.' };
    if (this.capture !== capture || !this.guard?.valid) {
      return { status: 'refused', reason: `A seleção do documento mudou desde a captura${this.guard?.reason ? ` (${this.guard.reason})` : ''}. Nada foi aplicado; selecione o trecho de novo.` };
    }
    const located = findDocsEditableTarget(this.doc);
    if (!located) return { status: 'refused', reason: 'O Google Docs não expôs a área de entrada esperada. Nada foi aplicado; use “Copiar” e cole com Ctrl+V.' };

    // Verificação ao vivo: a seleção atual precisa ser exatamente o trecho revisado.
    try { located.iframe.contentWindow?.focus(); } catch { /* foco opcional */ }
    const live = readDocsSelection(located.target, this.options.makeCopyEvent).text;
    if (live !== capture.text) {
      this.guard.invalidate('a seleção atual é diferente do trecho revisado');
      return { status: 'refused', reason: 'A seleção atual do documento não é mais o trecho revisado. Nada foi aplicado; selecione o trecho de novo.' };
    }

    this.consumed.add(capture);
    this.guard.dispose();
    try {
      dispatchSyntheticPaste(located.target, replacement, this.options.makePasteEvent);
    } catch {
      this.clearCapture();
      return { status: 'not-applied', reason: 'O navegador recusou a colagem. Use “Copiar” e pressione Ctrl+V sobre a seleção.' };
    }

    // O Docs processa a colagem de forma assíncrona: quando a seleção deixa de ser o trecho original, aplicou.
    const deadline = Date.now() + this.options.verifyTimeoutMs;
    let applied = false;
    while (Date.now() <= deadline) {
      await wait(this.options.verifyIntervalMs);
      const after = readDocsSelection(located.target, this.options.makeCopyEvent).text;
      if (after !== capture.text) {
        applied = true;
        break;
      }
    }
    this.clearCapture();
    if (!applied) {
      return { status: 'not-applied', reason: 'O Google Docs não processou a colagem; o documento não mudou. Use “Copiar” e pressione Ctrl+V sobre a seleção.' };
    }
    return { status: 'applied' };
  }

  /** Devolve o foco ao editor do Docs (para o usuário colar com Ctrl+V no fallback). */
  focusEditor(): boolean {
    const located = findDocsEditableTarget(this.doc);
    if (!located) return false;
    try {
      located.iframe.contentWindow?.focus();
      located.target.focus();
      return true;
    } catch {
      return false;
    }
  }

  private scheduleDetect(): void {
    if (this.detectTimer) clearTimeout(this.detectTimer);
    this.detectTimer = setTimeout(() => {
      this.detectTimer = null;
      this.detectSelection();
    }, this.options.detectDelayMs);
  }

  /** Atualiza a captura conforme a seleção atual; seleção vazia remove a captura. */
  detectSelection(): void {
    const located = findDocsEditableTarget(this.doc);
    if (!located) return;
    const { text, html } = readDocsSelection(located.target, this.options.makeCopyEvent);
    if (!text.trim()) {
      this.clearCapture();
      return;
    }
    const current = this.currentCapture();
    if (current && current.text === text) return;
    this.setCapture({ text, html, copiedAt: Date.now() });
  }

  private attach(): void {
    const located = findDocsEditableTarget(this.doc);
    const frameDocument = located?.frameDocument ?? null;
    if (frameDocument === this.frameDocument) return;
    this.detachFrame();
    this.frameDocument = frameDocument;
    if (!frameDocument) return;
    this.stopWatching = watchDocsCopies(frameDocument, (copy) => this.setCapture(copy));
    const onKeyUp = (event: KeyboardEvent): void => {
      if (event.shiftKey || event.key === 'Shift' || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a')) this.scheduleDetect();
    };
    frameDocument.addEventListener('keyup', onKeyUp, true);
    this.detachInputListeners.push(() => frameDocument.removeEventListener('keyup', onKeyUp, true));
  }

  private detachFrame(): void {
    this.stopWatching?.();
    this.stopWatching = null;
    this.frameDocument = null;
  }

  private setCapture(copy: CopiedSelection): DocsCapture {
    this.guard?.dispose();
    const capture: DocsCapture = { ...copy, formatting: analyzeFormatting(copy.html) };
    this.capture = capture;
    const targets: EventTarget[] = [this.doc];
    if (this.frameDocument) targets.push(this.frameDocument);
    this.guard = createSelectionGuard(targets, this.isOwnUiEvent, () => {
      if (this.capture === capture) this.emit(null);
    });
    this.emit(capture);
    return capture;
  }

  private clearCapture(): void {
    const hadCapture = this.capture !== null;
    this.guard?.dispose();
    this.guard = null;
    this.capture = null;
    if (hadCapture) this.emit(null);
  }

  private emit(capture: DocsCapture | null): void {
    for (const listener of this.listeners) listener(capture);
  }
}
