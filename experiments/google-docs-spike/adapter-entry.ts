// Expõe o GoogleDocsAdapter real em window.__docsAdapter para validação manual no Docs real.
import { GoogleDocsAdapter } from '../../src/editors/google-docs/adapter.js';
import { findDocsAnchorRect } from '../../src/editors/google-docs/anchor.js';

const log: unknown[] = [];
const adapter = new GoogleDocsAdapter(document, () => false);
adapter.onCaptureChange((capture) => log.push({ at: Date.now(), capture: capture ? { text: capture.text, formatting: capture.formatting } : null }));
const mode = adapter.start();
Object.assign(window, { __docsAdapter: adapter, __docsLog: log, __docsAnchor: () => findDocsAnchorRect(document)?.toJSON() });
log.push({ mode });
