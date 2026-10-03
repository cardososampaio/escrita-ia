/**
 * Fontes do painel (OFL, empacotadas na extensão). @font-face não funciona dentro de Shadow DOM,
 * então a declaração vai para o <head> da página com nomes próprios ("EI …") que não colidem com os
 * da página. Recursos chrome-extension:// não são bloqueados pela CSP da página.
 */
const FACES: Array<[family: string, file: string, weight: number]> = [
  ['EI Sans', 'instrument-sans-latin-400-normal.woff2', 400],
  ['EI Sans', 'instrument-sans-latin-500-normal.woff2', 500],
  ['EI Sans', 'instrument-sans-latin-600-normal.woff2', 600],
  ['EI Serif', 'newsreader-latin-400-normal.woff2', 400],
  ['EI Serif', 'newsreader-latin-500-normal.woff2', 500],
  ['EI Mono', 'ibm-plex-mono-latin-400-normal.woff2', 400]
];

export function fontFaceCss(resolveUrl: (path: string) => string): string {
  return FACES.map(([family, file, weight]) =>
    `@font-face{font-family:'${family}';src:url('${resolveUrl(`fonts/${file}`)}') format('woff2');font-weight:${weight};font-style:normal;font-display:swap;}`
  ).join('\n');
}

export function installFonts(doc: Document): void {
  if (doc.getElementById('ei-fonts')) return;
  let resolveUrl: (path: string) => string;
  try {
    resolveUrl = (path) => chrome.runtime.getURL(path);
    resolveUrl('fonts/probe');
  } catch {
    return; // fora da extensão (testes): usa as fontes de sistema do fallback
  }
  const style = doc.createElement('style');
  style.id = 'ei-fonts';
  style.textContent = fontFaceCss(resolveUrl);
  (doc.head ?? doc.documentElement).append(style);
}

export const FONT_FILES = FACES.map(([, file]) => file);
