import { afterEach, describe, expect, it } from 'vitest';
import { GoogleDocsAdapter, type DocsCapture } from '../../src/editors/google-docs/adapter.js';
import { fakeCopyEvent, fakePasteEvent, mountFakeDocs } from './fake-docs.js';

function setup(text = 'A frase original fica aqui.', options: { handlePaste?: boolean; maxCaptureAgeMs?: number } = {}) {
  const docs = mountFakeDocs(text, options);
  const host = document.createElement('div');
  document.body.append(host);
  const adapter = new GoogleDocsAdapter(document, (event) => event.composedPath().includes(host), {
    makePasteEvent: fakePasteEvent,
    makeCopyEvent: fakeCopyEvent,
    pollMs: 0,
    detectDelayMs: 0,
    verifyTimeoutMs: 300,
    verifyIntervalMs: 10,
    maxCaptureAgeMs: options.maxCaptureAgeMs
  });
  const changes: Array<DocsCapture | null> = [];
  adapter.onCaptureChange((capture) => changes.push(capture));
  expect(adapter.start()).toBe('native');
  return { docs, host, adapter, changes };
}

const tick = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));

describe('GoogleDocsAdapter', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  it('reads the current selection through a synthetic copy, without the clipboard', () => {
    const { docs, adapter } = setup();
    docs.select(2, 16);
    expect(adapter.captureNow()?.text).toBe('frase original');
    expect(adapter.currentCapture()?.formatting).toEqual({ mixed: false, links: false });
  });

  it('detects a new selection when the mouse is released and clears it when the selection collapses', async () => {
    const { docs, adapter, changes } = setup();
    docs.select(2, 7);
    document.body.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    await tick(20);
    expect(changes.at(-1)?.text).toBe('frase');
    docs.select(3, 3);
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    document.body.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    await tick(20);
    expect(adapter.currentCapture()).toBeNull();
  });

  it('also accepts a trusted Ctrl+C by the user', () => {
    const { docs, adapter, changes } = setup();
    docs.select(17, 21);
    docs.userCopy();
    expect(changes.at(-1)?.text).toBe('fica');
    expect(adapter.currentCapture()?.text).toBe('fica');
  });

  it('replaces exactly the captured selection with text and html, and the editor can undo it', async () => {
    const { docs, adapter } = setup();
    docs.select(2, 17);
    const capture = adapter.captureNow()!;
    expect(capture.text).toBe('frase original ');
    expect(await adapter.apply(capture, 'sentença revisada ')).toEqual({ status: 'applied' });
    expect(docs.text()).toBe('A sentença revisada fica aqui.');
    expect(docs.lastPasteHtml).toContain('sentença revisada ');
    docs.undo();
    expect(docs.text()).toBe('A frase original fica aqui.');
  });

  it('refuses when the live selection differs from the reviewed text, even without other events', async () => {
    const { docs, adapter } = setup();
    docs.select(2, 16);
    const capture = adapter.captureNow()!;
    docs.select(17, 21);
    const result = await adapter.apply(capture, 'outra coisa');
    expect(result.status).toBe('refused');
    await tick(20);
    expect(docs.pastes).toBe(0);
  });

  it('invalidates the capture after any keystroke or click in the document', async () => {
    const { docs, adapter, changes } = setup();
    docs.select(2, 16);
    const capture = adapter.captureNow()!;
    docs.editable.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'x' }));
    expect(changes.at(-1)).toBeNull();
    expect((await adapter.apply(capture, 'outra coisa')).status).toBe('refused');
    await tick(20);
    expect(docs.pastes).toBe(0);
    expect(docs.text()).toBe('A frase original fica aqui.');
  });

  it('ignores interactions with the extension UI', () => {
    const { docs, host, adapter } = setup();
    docs.select(2, 16);
    adapter.captureNow();
    host.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, composed: true }));
    host.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, composed: true, key: 'a' }));
    expect(adapter.currentCapture()?.text).toBe('frase original');
  });

  it('does not offer an expired capture', () => {
    const { docs, adapter } = setup('Texto antigo aqui.', { maxCaptureAgeMs: 1_000 });
    docs.select(0, 5);
    adapter.captureNow();
    expect(adapter.currentCapture(Date.now() + 5_000)).toBeNull();
  });

  it('applies a capture only once', async () => {
    const { docs, adapter } = setup();
    docs.select(2, 7);
    const capture = adapter.captureNow()!;
    expect((await adapter.apply(capture, 'oração')).status).toBe('applied');
    expect((await adapter.apply(capture, 'oração')).status).toBe('refused');
    await tick(20);
    expect(docs.pastes).toBe(1);
  });

  it('reports not-applied, without retrying, when the editor ignores the paste', async () => {
    const { docs, adapter } = setup('Texto que o editor ignora.', { handlePaste: false });
    docs.select(0, 5);
    const capture = adapter.captureNow()!;
    const result = await adapter.apply(capture, 'Outro');
    expect(result.status).toBe('not-applied');
    expect((await adapter.apply(capture, 'Outro')).status).toBe('refused');
    expect(docs.text()).toBe('Texto que o editor ignora.');
  });

  it('falls back to degraded mode without the Docs input iframe and refuses to write', async () => {
    const adapter = new GoogleDocsAdapter(document, () => false, { pollMs: 0 });
    expect(adapter.start()).toBe('degraded');
    const fake: DocsCapture = { text: 'x', html: '', copiedAt: Date.now(), formatting: { mixed: false, links: false } };
    expect((await adapter.apply(fake, 'y')).status).toBe('refused');
    expect(adapter.captureNow()).toBeNull();
  });
});
