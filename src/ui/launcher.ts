import { placeNear, type UiRoot } from './root.js';

export interface Launcher {
  element: HTMLButtonElement;
  show(options: { label: string; rect: DOMRect | null; idle?: boolean; title?: string }): void;
  hide(): void;
  readonly visible: boolean;
}

export function createLauncher(ui: UiRoot, onActivate: () => void): Launcher {
  const doc = ui.host.ownerDocument;
  const element = doc.createElement('button');
  element.type = 'button';
  element.className = 'launcher';
  element.hidden = true;
  const spark = doc.createElement('span');
  spark.className = 'spark';
  spark.setAttribute('aria-hidden', 'true');
  spark.textContent = '✦';
  const label = doc.createElement('span');
  label.className = 'label';
  element.append(spark, label);
  // Não roubar o foco nem a seleção do editor.
  element.addEventListener('mousedown', (event) => event.preventDefault());
  element.addEventListener('click', onActivate);
  ui.layer.append(element);

  return {
    element,
    get visible() { return !element.hidden; },
    show({ label: text, rect, idle = false, title }) {
      label.textContent = text;
      element.classList.toggle('idle', idle);
      element.title = title ?? text;
      element.setAttribute('aria-label', text);
      element.hidden = false;
      placeNear(element, rect, doc);
    },
    hide() { element.hidden = true; }
  };
}
