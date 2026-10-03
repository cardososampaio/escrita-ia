/**
 * Simulação mínima do Google Docs para jsdom: um iframe `docs-texteventtarget-iframe` cujo
 * contenteditable trata copy/paste sobre um modelo de texto com seleção e pilha de undo.
 */
export interface FakeDocs {
  frameDocument: Document;
  editable: HTMLElement;
  text(): string;
  select(start: number, end: number): void;
  userCopy(): void;
  undo(): void;
  pastes: number;
}

export function fakeClipboardEvent(view: Window & typeof globalThis, type: 'copy' | 'paste', initial: Record<string, string> = {}): Event {
  const store = new Map(Object.entries(initial));
  const event = new view.Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', {
    value: { getData: (format: string) => store.get(format) ?? '', setData: (format: string, value: string) => { store.set(format, value); } }
  });
  return event;
}

export function mountFakeDocs(initialText: string, options: { handlePaste?: boolean } = {}): FakeDocs {
  const iframe = document.createElement('iframe');
  iframe.className = 'docs-texteventtarget-iframe';
  document.body.append(iframe);
  const frameDocument = iframe.contentDocument!;
  frameDocument.body.innerHTML = '<div contenteditable="true"></div>';
  const editable = frameDocument.querySelector<HTMLElement>('div')!;
  let model = initialText;
  let selection: [number, number] = [0, 0];
  const history: string[] = [];
  const state = {
    frameDocument,
    editable,
    pastes: 0,
    text: () => model,
    select(start: number, end: number) { selection = [start, end]; },
    userCopy() { editable.dispatchEvent(fakeClipboardEvent(frameDocument.defaultView as Window & typeof globalThis, 'copy')); },
    undo() { const previous = history.pop(); if (previous !== undefined) model = previous; }
  };
  editable.addEventListener('copy', (event) => {
    const data = (event as ClipboardEvent).clipboardData as unknown as { setData(format: string, value: string): void };
    data.setData('text/plain', model.slice(selection[0], selection[1]));
    data.setData('text/html', `<b style="font-weight:normal;" id="docs-internal-guid-1"><span>${model.slice(selection[0], selection[1])}</span></b>`);
    event.preventDefault();
  });
  if (options.handlePaste !== false) {
    editable.addEventListener('paste', (event) => {
      const data = (event as ClipboardEvent).clipboardData as unknown as { getData(format: string): string };
      history.push(model);
      model = model.slice(0, selection[0]) + data.getData('text/plain') + model.slice(selection[1]);
      state.pastes += 1;
      event.preventDefault();
    });
  }
  return state;
}
