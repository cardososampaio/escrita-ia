import { logoElement } from './logo.js';
import { placeAboveSelection, type LineAnchor } from './placement.js';
import { placeNear, type UiRoot } from './root.js';

export interface Launcher {
  element: HTMLButtonElement;
  show(options: { label: string; rect: DOMRect | null; idle?: boolean; title?: string; above?: LineAnchor | null }): void;
  hide(): void;
  readonly visible: boolean;
}

export function createLauncher(ui: UiRoot, onActivate: () => void): Launcher {
  const doc = ui.host.ownerDocument;
  const element = doc.createElement('button');
  element.type = 'button';
  element.className = 'launcher';
  element.hidden = true;
  const spark = logoElement(doc, 22);
  spark.classList.add('launcher-logo');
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
    show({ label: text, rect, idle = false, title, above }) {
      label.textContent = text;
      element.classList.toggle('idle', idle);
      element.title = title ?? text;
      element.setAttribute('aria-label', text);
      element.hidden = false;
      if (above) {
        const view = doc.defaultView!;
        const position = placeAboveSelection(above, { width: element.offsetWidth || 150, height: element.offsetHeight || 36 }, { width: view.innerWidth, height: view.innerHeight });
        element.style.right = 'auto';
        element.style.bottom = 'auto';
        element.style.left = `${position.left}px`;
        element.style.top = `${position.top}px`;
      } else {
        placeNear(element, rect, doc);
      }
    },
    hide() { element.hidden = true; }
  };
}
