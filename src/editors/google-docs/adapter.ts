import { requestProgrammaticCopy, watchDocsCopies, type CopiedSelection } from './copy.js';
import { analyzeFormatting, type FormattingReport } from './formatting.js';
import { findDocsEditableTarget } from './frame.js';
import { createSelectionGuard, type SelectionGuard } from './guard.js';
import { dispatchSyntheticPaste, nativePasteEvent, type PasteEventFactory } from './paste.js';

export interface DocsCapture extends CopiedSelection {
  formatting: FormattingReport;
}

export type DocsApplyResult =
  | { status: 'applied' }
  | { status: 'unconfirmed'; reason: string }
  | { status: 'refused'; reason: string };

export type DocsAdapterMode = 'native' | 'degraded';

interface AdapterOptions {
  maxCopyAgeMs?: number;
  makePasteEvent?: PasteEventFactory;
  pollMs?: number;
}

/**
 * Integração com o Google Docs pelo próprio editor, como o usuário faria:
 *  - captura: evento `copy` no iframe de texto (Ctrl+C do usuário ou cópia pedida no clique);
 *  - escrita: `paste` sintético no mesmo iframe, que o Docs registra no histórico de undo.
 * Toda captura é invalidada por qualquer interação com o documento e só pode ser aplicada uma vez.
 * Sem o iframe (mudança do Docs), o adapter fica em modo `degraded` e não escreve.
 */
export class GoogleDocsAdapter {
  private readonly maxCopyAgeMs: number;
  private readonly makePasteEvent: PasteEventFactory;
  private readonly pollMs: number;
  private capture: DocsCapture | null = null;
  private guard: SelectionGuard | null = null;
  private frameDocument: Document | null = null;
  private stopWatching: (() => void) | null = null;
  private poll: ReturnType<typeof setInterval> | null = null;
  private readonly consumed = new WeakSet<DocsCapture>();
  private readonly listeners = new Set<(capture: DocsCapture | null) => void>();

  constructor(private readonly doc: Document, private readonly isOwnUiEvent: (event: Event) => boolean, options: AdapterOptions = {}) {
    this.maxCopyAgeMs = options.maxCopyAgeMs ?? 10 * 60_000;
    this.makePasteEvent = options.makePasteEvent ?? nativePasteEvent;
    this.pollMs = options.pollMs ?? 1_500;
  }

  get mode(): DocsAdapterMode {
    return this.frameDocument ? 'native' : 'degraded';
  }

  start(): DocsAdapterMode {
    this.attach();
    if (!this.poll && this.pollMs > 0) this.poll = setInterval(() => this.attach(), this.pollMs);
    return this.mode;
  }

  stop(): void {
    if (this.poll) clearInterval(this.poll);
    this.poll = null;
    this.stopWatching?.();
    this.stopWatching = null;
    this.frameDocument = null;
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
    if (now - capture.copiedAt > this.maxCopyAgeMs) {
      this.clearCapture();
      return null;
    }
    return capture;
  }

  /** Pede ao Docs que copie a seleção atual; se o navegador recusar, devolve a última cópia válida. */
  captureByClick(): DocsCapture | null {
    this.attach();
    if (this.frameDocument) {
      const before = this.capture;
      requestProgrammaticCopy(this.frameDocument);
      if (this.capture && this.capture !== before) return this.currentCapture();
    }
    return this.currentCapture();
  }

  invalidationReason(): string | null {
    return this.guard?.reason ?? null;
  }

  isValid(capture: DocsCapture): boolean {
    return this.capture === capture && this.currentCapture() === capture;
  }

  apply(capture: DocsCapture, replacement: string): DocsApplyResult {
    if (!replacement.trim()) return { status: 'refused', reason: 'A sugestão está vazia.' };
    if (this.consumed.has(capture)) return { status: 'refused', reason: 'Esta sugestão já foi aplicada. Selecione e copie o trecho novamente para outra revisão.' };
    if (this.capture !== capture || !this.guard?.valid) {
      return { status: 'refused', reason: `A seleção do documento mudou desde a captura${this.guard?.reason ? ` (${this.guard.reason})` : ''}. Nada foi aplicado; selecione o trecho e copie novamente.` };
    }
    const located = findDocsEditableTarget(this.doc);
    if (!located) return { status: 'refused', reason: 'O editor do Google Docs não expôs a área de entrada esperada. Nada foi aplicado; use “Copiar” e cole com Ctrl+V.' };

    this.consumed.add(capture);
    this.guard.dispose();
    let result: { handledByEditor: boolean };
    try {
      result = dispatchSyntheticPaste(located.target, replacement, this.makePasteEvent);
    } catch {
      this.clearCapture();
      return { status: 'unconfirmed', reason: 'Não foi possível confirmar a colagem. Confira o documento antes de tentar de novo; se nada mudou, use “Copiar” e Ctrl+V.' };
    }
    this.clearCapture();
    if (!result.handledByEditor) {
      return { status: 'unconfirmed', reason: 'O Google Docs não confirmou a colagem. Confira o documento; se nada mudou, use “Copiar” e pressione Ctrl+V sobre a seleção.' };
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

  private attach(): void {
    const located = findDocsEditableTarget(this.doc);
    const frameDocument = located?.frameDocument ?? null;
    if (frameDocument === this.frameDocument) return;
    this.stopWatching?.();
    this.stopWatching = null;
    this.frameDocument = frameDocument;
    if (frameDocument) this.stopWatching = watchDocsCopies(frameDocument, (copy) => this.onCopy(copy));
  }

  private onCopy(copy: CopiedSelection): void {
    this.guard?.dispose();
    const capture: DocsCapture = { ...copy, formatting: analyzeFormatting(copy.html) };
    this.capture = capture;
    const targets: EventTarget[] = [this.doc];
    if (this.frameDocument) targets.push(this.frameDocument);
    this.guard = createSelectionGuard(targets, this.isOwnUiEvent, () => {
      if (this.capture === capture) this.emit(null);
    });
    this.emit(capture);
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
