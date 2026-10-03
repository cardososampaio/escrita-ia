# Third-party architecture and license review

**Reviewed:** 2026-10-02  
**Status:** no source code or snippets were copied from the projects below. This is a design/licensing record, not legal advice.

The product's project license is MIT (provisional; see `README.md`). Runtime dependencies are listed separately in `THIRD_PARTY_NOTICES.md` and their license texts are copied into each build.

## ChatGPTBox — `ChatGPTBox-dev/chatGPTBox`

- **License:** MIT. Repository snapshot inspected at commit `7df2e6c748bfb76dd59797dd12d0fc66d51a9dc7` (`master`, 2026-10-01); preserve upstream notices if code is ever reused.
- **Files reviewed:** [`LICENSE`](https://github.com/ChatGPTBox-dev/chatGPTBox/blob/7df2e6c748bfb76dd59797dd12d0fc66d51a9dc7/LICENSE), [`README.md`](https://github.com/ChatGPTBox-dev/chatGPTBox/blob/7df2e6c748bfb76dd59797dd12d0fc66d51a9dc7/README.md), [`src/manifest.json`](https://github.com/ChatGPTBox-dev/chatGPTBox/blob/7df2e6c748bfb76dd59797dd12d0fc66d51a9dc7/src/manifest.json), [`src/content-script/index.jsx`](https://github.com/ChatGPTBox-dev/chatGPTBox/blob/7df2e6c748bfb76dd59797dd12d0fc66d51a9dc7/src/content-script/index.jsx), [`src/content-script/selection-tools/index.mjs`](https://github.com/ChatGPTBox-dev/chatGPTBox/blob/7df2e6c748bfb76dd59797dd12d0fc66d51a9dc7/src/content-script/selection-tools/index.mjs), [`src/content-script/site-adapters/index.mjs`](https://github.com/ChatGPTBox-dev/chatGPTBox/blob/7df2e6c748bfb76dd59797dd12d0fc66d51a9dc7/src/content-script/site-adapters/index.mjs), [`src/content-script/site-adapters/arxiv/index.mjs`](https://github.com/ChatGPTBox-dev/chatGPTBox/blob/7df2e6c748bfb76dd59797dd12d0fc66d51a9dc7/src/content-script/site-adapters/arxiv/index.mjs), [`src/services/apis/provider-registry.mjs`](https://github.com/ChatGPTBox-dev/chatGPTBox/blob/7df2e6c748bfb76dd59797dd12d0fc66d51a9dc7/src/services/apis/provider-registry.mjs), and [`src/services/apis/openai-compatible-core.mjs`](https://github.com/ChatGPTBox-dev/chatGPTBox/blob/7df2e6c748bfb76dd59797dd12d0fc66d51a9dc7/src/services/apis/openai-compatible-core.mjs).
- **Mechanism observed:** selection actions read `window.getSelection()` and expose a floating toolbar; site adapters add page-specific extraction. The provider registry supports built-in/custom API-compatible providers.
- **Google Docs:** no Docs-specific adapter or verified editor write-back was found in the reviewed snapshot. This does not prove every possible workflow fails. Rafael's report that ChatGPTBox did not read/write his Docs is a user test report, not independently reproduced upstream behavior.
- **Permissions:** the manifest includes broad host/content-script access, including `<all_urls>`, and permissions such as `cookies`, `tabs`, and `webRequest`. This is not adopted as the permission model for this project.
- **Code reused:** none. The implementation is an architectural reference only; do not reuse web-session tokens, cookies, private endpoints, or a hidden ChatGPT interface.
- **Upstream:** https://github.com/ChatGPTBox-dev/chatGPTBox

## Summarize — `steipete/summarize`

- **License:** MIT, per upstream repository metadata and `LICENSE`.
- **Files reviewed:** [`README.md`](https://github.com/steipete/summarize/blob/main/README.md), [`LICENSE`](https://github.com/steipete/summarize/blob/main/LICENSE), [`package.json`](https://github.com/steipete/summarize/blob/main/package.json), [`packages/core/README.md`](https://github.com/steipete/summarize/blob/main/packages/core/README.md), [`docs/chrome-extension.md`](https://github.com/steipete/summarize/blob/main/docs/chrome-extension.md), [`apps/chrome-extension/README.md`](https://github.com/steipete/summarize/blob/main/apps/chrome-extension/README.md), [`docs/website.md`](https://github.com/steipete/summarize/blob/main/docs/website.md), [`docs/youtube.md`](https://github.com/steipete/summarize/blob/main/docs/youtube.md), [`docs/media.md`](https://github.com/steipete/summarize/blob/main/docs/media.md), and [`docs/quickstart.md`](https://github.com/steipete/summarize/blob/main/docs/quickstart.md).
- **Relevant architecture:** `@steipete/summarize-core` is the core extraction/prompt package; the browser extension is a separate MV3/WXT app with content script, service worker, side panel, and offscreen page.
- **Extraction scope and caveat:** the project covers web and media/PDF paths, but CLI/daemon support for OCR, `yt-dlp`, or other native tools does not prove those paths work in a self-contained browser extension. Its README says Node 24+ while the package manifest says `engines.node >=22`; check a pinned revision before reusing the package.
- **Code reused:** none. The package is not a dependency; this project's page, transcript, and PDF extractors were implemented independently.
- **Decision:** product/coverage reference only; do not import the whole product or claim parity with its audio/video extraction.
- **Upstream:** https://github.com/steipete/summarize

## WebBrain — `webbrain-one/webbrain`

- **License:** GPL-3.0-or-later for WebBrain 33.0.0 and later because the distributed extension integrates the GPL-licensed Xapian/libzim WebAssembly runtime; earlier releases retain a separate MIT license text.
- **Files reviewed:** [`LICENSE`](https://github.com/webbrain-one/webbrain/blob/main/LICENSE), [`package.json`](https://github.com/webbrain-one/webbrain/blob/main/package.json), [README licensing section](https://github.com/webbrain-one/webbrain/blob/main/README.md#licensing), [`src/chrome/manifest.json`](https://github.com/webbrain-one/webbrain/blob/main/src/chrome/manifest.json), [`src/chrome/src/cdp/cdp-client.js`](https://github.com/webbrain-one/webbrain/blob/main/src/chrome/src/cdp/cdp-client.js), [`src/chrome/ARCHITECTURE.md`](https://github.com/webbrain-one/webbrain/blob/main/src/chrome/ARCHITECTURE.md), and [`docs/security-model.md`](https://github.com/webbrain-one/webbrain/blob/main/docs/security-model.md).
- **Mechanism observed:** the Chrome build declares `debugger`; its CDP client attaches to tabs, sends protocol commands, then detaches. Its architecture separates agent, content, provider, network, UI, trace, and CDP concerns.
- **Google Docs:** Google Docs appears in the supported-site list, but this is not proof of a dedicated, reliable Docs write-back adapter. No such behavior is claimed here.
- **Permissions:** the manifest requests many capabilities, including `debugger`, `cookies`, `<all_urls>`, and broad host access. This project's stable build does not inherit that permission set.
- **Code reused:** none. No GPL code, WebAssembly runtime, source snippet, asset, or packaged dependency was copied.
- **Decision:** architecture reference only. The Docs spike independently calls documented Chrome debugger/CDP APIs, isolated in a separate experimental manifest; it does not copy WebBrain's implementation.
- **Upstream:** https://github.com/webbrain-one/webbrain

## Sign in with ChatGPT DevKit — `openai/sign-in-with-chatgpt-devkit`

- **Reviewed:** 2026-10-03, documentation only (developers.openai.com/siwc).
- **Code reused:** none. The devkit is not MIT; the protocol was implemented independently from the public documentation in `src/providers/chatgpt/`.
- **Assets:** the official `chatgpt-logo-white.svg` (developers.openai.com/assets/siwc/), used next to the “Continuar com ChatGPT” button as the UI guidelines require.

## Scope and limitations of this review

This review was completed after the first prototype was already present, but no upstream source code was copied during that prototype. The review is limited to the files and claims listed above; it is not an exhaustive audit of the upstream repositories. Before adding any upstream algorithm, code fragment, asset, or dependency, inspect the exact pinned revision and license and record it here.

This review does not replace the dependency notices for code actually bundled in `dist/`. See `THIRD_PARTY_NOTICES.md`.
