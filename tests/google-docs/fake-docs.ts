/**
 * Simulação do Google Docs para jsdom, calibrada pelo spike no Docs real (2026-10-03):
 *  - o iframe `docs-texteventtarget-iframe` contém um contenteditable;
 *  - o handler de `copy` preenche o DataTransfer do evento (inclusive de eventos sintéticos);
 *  - o handler de `paste` NÃO chama preventDefault e aplica a colagem de forma assíncrona;
 *  - depois da colagem, a seleção colapsa no fim do texto inserido; Ctrl+Z restaura texto e seleção.
 */
export interface FakeDocs {
  frameDocument: Document;
  editable: HTMLElement;
  text(): string;
  selection(): string;
  select(start: number, end: number): void;
  userCopy(): void;
  undo(): void;
  pastes: number;
  lastPasteHtml: string;
}

type Store = Map<string, string>;

function clipboardEvent(view: Window & typeof globalThis, type: 'copy' | 'paste', store: Store): Event {
  const event = new view.Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', {
    value: { getData: (format: string) => store.get(format) ?? '', setData: (format: string, value: string) => { store.set(format, value); } }
  });
  return event;
}

export const fakeCopyEvent = (view: Window & typeof globalThis) => {
  const store: Store = new Map();
  return { event: clipboardEvent(view, 'copy', store), read: () => ({ text: store.get('text/plain') ?? '', html: store.get('text/html') ?? '' }) };
};

export const fakePasteEvent = (view: Window & typeof globalThis, data: { text: string; html?: string }) => {
  const store: Store = new Map([['text/plain', data.text]]);
  if (data.html) store.set('text/html', data.html);
  return clipboardEvent(view, 'paste', store);
};

export function mountFakeDocs(initialText: string, options: { handlePaste?: boolean } = {}): FakeDocs {
  const iframe = document.createElement('iframe');
  iframe.className = 'docs-texteventtarget-iframe';
  document.body.append(iframe);
  const frameDocument = iframe.contentDocument!;
  frameDocument.body.innerHTML = '<div contenteditable="true" aria-label="Conteúdo do documento"></div>';
  const editable = frameDocument.querySelector<HTMLElement>('div')!;
  const view = frameDocument.defaultView as Window & typeof globalThis;
  let model = initialText;
  let selection: [number, number] = [0, 0];
  const history: Array<{ model: string; selection: [number, number] }> = [];
  const state: FakeDocs = {
    frameDocument,
    editable,
    pastes: 0,
    lastPasteHtml: '',
    text: () => model,
    selection: () => model.slice(selection[0], selection[1]),
    select(start: number, end: number) { selection = [start, end]; },
    userCopy() { editable.dispatchEvent(clipboardEvent(view, 'copy', new Map())); },
    undo() {
      const previous = history.pop();
      if (previous) { model = previous.model; selection = previous.selection; }
    }
  };
  editable.addEventListener('copy', (event) => {
    const data = (event as ClipboardEvent).clipboardData as unknown as { setData(format: string, value: string): void };
    const selected = model.slice(selection[0], selection[1]);
    data.setData('text/plain', selected);
    data.setData('text/html', selected ? `<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><span style="font-weight:400;">${selected}</span></b>` : '');
    event.preventDefault();
  });
  if (options.handlePaste !== false) {
    editable.addEventListener('paste', (event) => {
      const data = (event as ClipboardEvent).clipboardData as unknown as { getData(format: string): string };
      const text = data.getData('text/plain');
      state.lastPasteHtml = data.getData('text/html');
      setTimeout(() => {
        history.push({ model, selection: [...selection] as [number, number] });
        model = model.slice(0, selection[0]) + text + model.slice(selection[1]);
        const caret = selection[0] + text.length;
        selection = [caret, caret];
        state.pastes += 1;
      }, 5);
    });
  }
  return state;
}
