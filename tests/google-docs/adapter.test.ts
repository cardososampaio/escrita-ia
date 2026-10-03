import { afterEach, describe, expect, it } from 'vitest';
import { GoogleDocsAdapter, type DocsCapture } from '../../src/editors/google-docs/adapter.js';
import { fakeClipboardEvent, mountFakeDocs } from './fake-docs.js';

const pasteFactory = (view: Window & typeof globalThis, data: { text: string }) => fakeClipboardEvent(view, 'paste', { 'text/plain': data.text });

function setup(text = 'A frase original fica aqui.', options: { handlePaste?: boolean; maxCopyAgeMs?: number } = {}) {
  const docs = mountFakeDocs(text, options);
  const host = document.createElement('div');
  document.body.append(host);
  const adapter = new GoogleDocsAdapter(document, (event) => event.composedPath().includes(host), {
    makePasteEvent: pasteFactory,
    pollMs: 0,
    maxCopyAgeMs: options.maxCopyAgeMs
  });
  const changes: Array<DocsCapture | null> = [];
  adapter.onCaptureChange((capture) => changes.push(capture));
  expect(adapter.start()).toBe('native');
  return { docs, host, adapter, changes };
}

describe('GoogleDocsAdapter', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  it('captures the text copied by the user and announces it', () => {
    const { docs, adapter, changes } = setup();
    docs.select(2, 16);
    docs.userCopy();
    expect(changes.at(-1)?.text).toBe('frase original');
    expect(adapter.currentCapture()?.formatting).toEqual({ mixed: false, links: false });
  });

  it('replaces exactly the captured selection through a synthetic paste that the editor can undo', () => {
    const { docs, adapter } = setup();
    docs.select(2, 16);
    docs.userCopy();
    const capture = adapter.currentCapture()!;
    expect(adapter.apply(capture, 'sentença revisada')).toEqual({ status: 'applied' });
    expect(docs.text()).toBe('A sentença revisada fica aqui.');
    docs.undo();
    expect(docs.text()).toBe('A frase original fica aqui.');
  });

  it('invalidates the capture after any keystroke or click in the document', () => {
    const { docs, adapter, changes } = setup();
    docs.select(2, 16);
    docs.userCopy();
    const capture = adapter.currentCapture()!;
    docs.editable.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'x' }));
    expect(changes.at(-1)).toBeNull();
    const result = adapter.apply(capture, 'outra coisa');
    expect(result.status).toBe('refused');
    expect(docs.pastes).toBe(0);
    expect(docs.text()).toBe('A frase original fica aqui.');
  });

  it('ignores interactions with the extension UI', () => {
    const { docs, host, adapter } = setup();
    docs.select(2, 16);
    docs.userCopy();
    host.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, composed: true }));
    host.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, composed: true, key: 'a' }));
    expect(adapter.currentCapture()?.text).toBe('frase original');
  });

  it('does not offer a copy older than the maximum age', () => {
    const { docs, adapter } = setup('Texto antigo aqui.', { maxCopyAgeMs: 1_000 });
    docs.select(0, 5);
    docs.userCopy();
    expect(adapter.currentCapture(Date.now() + 5_000)).toBeNull();
  });

  it('applies a capture only once', () => {
    const { docs, adapter } = setup();
    docs.select(2, 7);
    docs.userCopy();
    const capture = adapter.currentCapture()!;
    expect(adapter.apply(capture, 'oração').status).toBe('applied');
    const second = adapter.apply(capture, 'oração');
    expect(second.status).toBe('refused');
    expect(docs.pastes).toBe(1);
  });

  it('reports an unconfirmed paste and never retries when the editor ignores it', () => {
    const { docs, adapter } = setup('Texto que o editor ignora.', { handlePaste: false });
    docs.select(0, 5);
    docs.userCopy();
    const capture = adapter.currentCapture()!;
    const result = adapter.apply(capture, 'Outro');
    expect(result.status).toBe('unconfirmed');
    expect(adapter.apply(capture, 'Outro').status).toBe('refused');
  });

  it('asks Docs to copy the current selection when the icon is clicked', () => {
    const { docs, adapter } = setup();
    docs.select(17, 21);
    (docs.frameDocument as Document & { execCommand: (command: string) => boolean }).execCommand = (command: string) => {
      if (command === 'copy') docs.userCopy();
      return true;
    };
    expect(adapter.captureByClick()?.text).toBe('fica');
  });

  it('falls back to degraded mode without the Docs input iframe and refuses to write', () => {
    const adapter = new GoogleDocsAdapter(document, () => false, { pollMs: 0 });
    expect(adapter.start()).toBe('degraded');
    const fake: DocsCapture = { text: 'x', html: '', copiedAt: Date.now(), formatting: { mixed: false, links: false } };
    expect(adapter.apply(fake, 'y').status).toBe('refused');
    expect(adapter.captureByClick()).toBeNull();
  });
});
