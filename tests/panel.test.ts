import { afterEach, describe, expect, it, vi } from 'vitest';

describe('panel extraction status', () => {
  const originalChrome = Object.getOwnPropertyDescriptor(globalThis, 'chrome');

  afterEach(() => {
    document.body.innerHTML = '';
    vi.resetModules();
    if (originalChrome) Object.defineProperty(globalThis, 'chrome', originalChrome);
    else Reflect.deleteProperty(globalThis, 'chrome');
  });

  it('warns that previously loaded text remains after YouTube extraction fails', { timeout: 30_000 }, async () => {
    document.body.innerHTML = `
      <p id="status"></p><input id="source-title"><textarea id="source-text"></textarea>
      <textarea id="result"></textarea><p id="source-warning"></p><select id="recipe"></select>
      <button id="generate"></button><button id="copy-result"></button><input id="pdf-file" type="file">
      <button id="extract-page"></button><button id="extract-youtube"></button><button id="options"></button>`;
    const source = document.querySelector<HTMLTextAreaElement>('#source-text')!;
    source.value = 'Texto carregado anteriormente';
    const chromeMock = {
      runtime: { getURL: (path: string) => `chrome-extension://fixture/${path}`, connect: vi.fn() },
      tabs: {
        query: vi.fn().mockResolvedValue([{ id: 7 }]),
        sendMessage: vi.fn().mockResolvedValue({ content: { title: '', url: '', text: '', available: false, warning: 'Nenhuma transcrição visível foi encontrada.' } })
      }
    };
    Object.defineProperty(globalThis, 'chrome', { configurable: true, value: chromeMock });
    vi.resetModules();
    await import('../src/panel.js');

    document.querySelector<HTMLButtonElement>('#extract-youtube')!.click();
    await vi.waitFor(() => expect(document.querySelector('#status')?.textContent).toContain('anterior'), { timeout: 10_000 });

    expect(source.value).toBe('Texto carregado anteriormente');
    expect(document.querySelector('#status')?.textContent).toContain('confira');
  });
});
