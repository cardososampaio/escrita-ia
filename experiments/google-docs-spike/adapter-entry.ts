// Canário do Google Docs: expõe o GoogleDocsAdapter real para validação manual no Docs real.
// Gere com `npm run canary:docs`, cole experiments/google-docs-spike/out/canary.js no Console
// do DevTools de um documento DESCARTÁVEL e siga docs/GOOGLE_DOCS_MANUAL_TESTS.md.
import { GoogleDocsAdapter } from '../../src/editors/google-docs/adapter.js';
import { findDocsAnchorRect } from '../../src/editors/google-docs/anchor.js';
import { findDocsEditableTarget } from '../../src/editors/google-docs/frame.js';

const log: unknown[] = [];
const adapter = new GoogleDocsAdapter(document, () => false);
adapter.onCaptureChange((capture) => log.push({ at: new Date().toISOString(), capture: capture ? { text: capture.text, formatting: capture.formatting } : null }));
const mode = adapter.start();

/** Relatório rápido: rode com um trecho selecionado no documento. */
async function canary(replacement?: string): Promise<Record<string, unknown>> {
  const located = findDocsEditableTarget(document);
  const capture = adapter.captureNow();
  const report: Record<string, unknown> = {
    mode: adapter.mode,
    inputIframe: Boolean(located),
    inputLabel: located?.target.getAttribute('aria-label') ?? null,
    selectionRead: capture?.text ?? null,
    formatting: capture?.formatting ?? null,
    anchorRect: findDocsAnchorRect(document)?.toJSON() ?? null
  };
  if (capture && replacement !== undefined) {
    report.apply = await adapter.apply(capture, replacement);
    report.next = 'Confira o texto no documento e pressione Ctrl+Z uma vez: o trecho original deve voltar selecionado.';
  }
  return report;
}

Object.assign(window, { __docsAdapter: adapter, __docsLog: log, __docsCanary: canary });
console.log('[canário Docs] modo:', mode, '| selecione um trecho e rode: await __docsCanary() ou await __docsCanary("texto novo")');
