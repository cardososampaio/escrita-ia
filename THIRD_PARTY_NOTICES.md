# Third-party notices

The extension bundles code from the runtime dependencies below. Their full upstream license texts are included in `third-party/` in each generated build. Source project references: `package-lock.json` and the packages' `package.json` files.

- `@mozilla/readability` 0.6.0 — Apache-2.0 (`third-party/@mozilla/readability/LICENSE.md`).
- `diff` 9.0.0 — BSD-3-Clause (`third-party/diff/LICENSE`).
- `pdfjs-dist` 6.3.289 — Apache-2.0 (`third-party/pdfjs-dist/LICENSE`). Additional PDF.js bundled-resource notices are retained under `third-party/pdfjs-dist/` for CMaps, ICC profiles, standard fonts, and WASM components.

The project's own source is licensed under MIT in `LICENSE`. These notices do not change the license of the dependencies. Development-only packages (TypeScript, esbuild, Vitest, jsdom, Playwright, and type definitions) are not bundled in the extension output.

## Fontes (SIL Open Font License 1.1)

- Instrument Sans: pacote `@fontsource/instrument-sans`.
- Newsreader: pacote `@fontsource/newsreader`.
- IBM Plex Mono: pacote `@fontsource/ibm-plex-mono`.

Os arquivos `.woff2` (subconjunto latino) e as licenças vão para `dist/fonts/` e `dist/third-party/@fontsource/`.
