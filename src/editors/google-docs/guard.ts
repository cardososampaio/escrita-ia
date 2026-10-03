export interface SelectionGuard {
  readonly valid: boolean;
  readonly reason: string | null;
  invalidate(reason: string): void;
  dispose(): void;
}

const INVALIDATING_EVENTS = ['keydown', 'mousedown', 'input', 'paste', 'cut', 'drop'] as const;

/**
 * Depois da captura, qualquer interação com o documento (tecla, clique, colagem…) invalida a
 * seleção capturada, exceto eventos vindos da própria UI da extensão. Assim a colagem nunca
 * acontece sobre uma seleção diferente da que o usuário revisou.
 */
export function createSelectionGuard(targets: EventTarget[], isOwnUiEvent: (event: Event) => boolean, onInvalidate?: (reason: string) => void): SelectionGuard {
  let reason: string | null = null;
  const invalidate = (next: string): void => {
    if (reason !== null) return;
    reason = next;
    onInvalidate?.(next);
  };
  const listener = (event: Event): void => {
    if (reason === null && !isOwnUiEvent(event)) invalidate(`houve interação com o documento (${event.type}) depois da captura`);
  };
  for (const target of targets) for (const type of INVALIDATING_EVENTS) target.addEventListener(type, listener, true);
  return {
    get valid() { return reason === null; },
    get reason() { return reason; },
    invalidate,
    dispose() {
      for (const target of targets) for (const type of INVALIDATING_EVENTS) target.removeEventListener(type, listener, true);
    }
  };
}
