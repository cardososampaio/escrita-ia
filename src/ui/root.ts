import { installFonts } from './fonts.js';
import { icon } from './icons.js';
import { UI_STYLES } from './styles.js';

export const UI_HOST_ID = 'academic-writing-assistant-root';

export interface UiRoot {
  host: HTMLElement;
  root: ShadowRoot;
  layer: HTMLElement;
  isOwnEvent(event: Event): boolean;
  toast(message: string, durationMs?: number): void;
}

export function createUiRoot(doc: Document = document): UiRoot {
  const host = doc.createElement('div');
  host.id = UI_HOST_ID;
  host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;pointer-events:none;';
  const root = host.attachShadow({ mode: 'open' });
  const style = doc.createElement('style');
  style.textContent = UI_STYLES;
  const layer = doc.createElement('div');
  layer.className = 'ui ei-root';
  installFonts(doc);
  root.append(style, layer);
  doc.documentElement.append(host);

  return {
    host,
    root,
    layer,
    isOwnEvent: (event) => event.composedPath().includes(host),
    toast(message, durationMs = 6000) {
      layer.querySelectorAll('.toast').forEach((existing) => existing.remove());
      const toast = doc.createElement('div');
      toast.className = 'toast';
      toast.setAttribute('role', 'status');
      const text = doc.createElement('span');
      text.textContent = message;
      toast.append(icon(doc, 'check', 16), text);
      layer.append(toast);
      doc.defaultView?.setTimeout(() => toast.remove(), durationMs);
    }
  };
}

/** Posiciona um elemento fixo perto de um retângulo, sem sair da viewport. */
export function placeNear(element: HTMLElement, rect: DOMRect | null, doc: Document = document, fallback: 'bottom-right' | 'top-right' = 'bottom-right'): void {
  const view = doc.defaultView!;
  const width = element.offsetWidth || 160;
  const height = element.offsetHeight || 40;
  element.style.right = 'auto';
  element.style.bottom = 'auto';
  if (!rect) {
    element.style.left = `${Math.max(8, view.innerWidth - width - 20)}px`;
    element.style.top = fallback === 'bottom-right' ? `${Math.max(8, view.innerHeight - height - 24)}px` : '16px';
    return;
  }
  let top = rect.bottom + 8;
  if (top + height > view.innerHeight - 8) top = rect.top - height - 8;
  top = Math.max(8, Math.min(top, view.innerHeight - height - 8));
  const left = Math.max(8, Math.min(rect.left, view.innerWidth - width - 8));
  element.style.left = `${left}px`;
  element.style.top = `${top}px`;
}
