export interface FormattingReport {
  /** Há trechos com formatação diferente (ex.: uma palavra em negrito no meio de texto normal). */
  mixed: boolean;
  /** Há links; uma colagem de texto simples os removeria. */
  links: boolean;
}

function flagsOf(element: Element | null): string {
  const flags = new Set<string>();
  for (let current = element; current && current.tagName !== 'BODY'; current = current.parentElement) {
    const tag = current.tagName.toLowerCase();
    const style = (current.getAttribute('style') ?? '').replace(/\s+/g, '').toLowerCase();
    if (((tag === 'b' || tag === 'strong') && !style.includes('font-weight:normal')) || /font-weight:(bold|[6-9]00)/.test(style)) flags.add('bold');
    if (tag === 'i' || tag === 'em' || style.includes('font-style:italic')) flags.add('italic');
    if (tag === 'u' || /text-decoration[^;]*underline/.test(style)) flags.add('underline');
    if (tag === 's' || /text-decoration[^;]*line-through/.test(style)) flags.add('strike');
    if (tag === 'sup' || style.includes('vertical-align:super')) flags.add('sup');
    if (tag === 'sub' || style.includes('vertical-align:sub')) flags.add('sub');
  }
  return [...flags].sort().join('|');
}

/** Analisa o text/html copiado do Docs (que envolve tudo em <b style="font-weight:normal" id="docs-internal-guid-…">). */
export function analyzeFormatting(html: string | undefined): FormattingReport {
  if (!html) return { mixed: false, links: false };
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const links = doc.body.querySelector('a[href]') !== null;
  const signatures = new Set<string>();
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent?.trim()) continue;
    signatures.add(flagsOf(node.parentElement));
    if (signatures.size > 1) return { mixed: true, links };
  }
  return { mixed: false, links };
}

export function formattingWarning(report: FormattingReport): string | null {
  if (report.mixed && report.links) return 'O trecho tem formatação mista e links. A substituição usa texto simples: negrito/itálico internos e links serão perdidos.';
  if (report.links) return 'O trecho contém links. A substituição usa texto simples e os links serão perdidos.';
  if (report.mixed) return 'O trecho tem formatação mista (ex.: negrito ou itálico em parte). A substituição usa texto simples e a formatação interna será perdida.';
  return null;
}
