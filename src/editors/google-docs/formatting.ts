export interface FormattingReport {
  /** Há trechos com formatação diferente (ex.: uma palavra em negrito no meio de texto normal). */
  mixed: boolean;
  /** Há links; a substituição por texto os removeria. */
  links: boolean;
}

interface OpenTag { tag: string; style: string; href: boolean }

const VOID_TAGS = new Set(['meta', 'br', 'img', 'hr', 'input', 'link', 'col', 'wbr']);

function flagsOf(stack: OpenTag[]): string {
  const flags = new Set<string>();
  for (const { tag, style } of stack) {
    if (((tag === 'b' || tag === 'strong') && !style.includes('font-weight:normal')) || /font-weight:(bold|[6-9]00)/.test(style)) flags.add('bold');
    if (tag === 'i' || tag === 'em' || style.includes('font-style:italic')) flags.add('italic');
    if (tag === 'u' || /text-decoration[^;]*underline/.test(style)) flags.add('underline');
    if (tag === 's' || /text-decoration[^;]*line-through/.test(style)) flags.add('strike');
    if (tag === 'sup' || style.includes('vertical-align:super')) flags.add('sup');
    if (tag === 'sub' || style.includes('vertical-align:sub')) flags.add('sub');
  }
  return [...flags].sort().join('|');
}

/**
 * Analisa o text/html que o Docs gera ao copiar (tudo envolto em <b style="font-weight:normal">).
 * Usa um tokenizador simples em vez de DOMParser: o Docs impõe Trusted Types, e um parser de
 * strings não depende de APIs de DOM que essa política pode bloquear.
 */
export function analyzeFormatting(html: string | undefined): FormattingReport {
  if (!html) return { mixed: false, links: false };
  const stack: OpenTag[] = [];
  const signatures = new Set<string>();
  let links = false;
  const token = /<!--[\s\S]*?-->|<\/?([a-zA-Z][a-zA-Z0-9]*)([^>]*)>|([^<]+)/g;
  for (let match = token.exec(html); match; match = token.exec(html)) {
    const [whole, rawTag, attributes = '', text] = match;
    if (text !== undefined) {
      if (!text.replace(/&nbsp;/g, ' ').trim()) continue;
      if (stack.some((open) => open.href)) links = true;
      signatures.add(flagsOf(stack));
      continue;
    }
    if (!rawTag) continue;
    const tag = rawTag.toLowerCase();
    if (whole.startsWith('</')) {
      const index = stack.map((open) => open.tag).lastIndexOf(tag);
      if (index >= 0) stack.splice(index);
      continue;
    }
    if (VOID_TAGS.has(tag) || /\/\s*$/.test(attributes)) continue;
    const style = (attributes.match(/style\s*=\s*("([^"]*)"|'([^']*)')/i)?.slice(2).find(Boolean) ?? '').replace(/\s+/g, '').toLowerCase();
    const href = tag === 'a' && /\bhref\s*=/i.test(attributes);
    stack.push({ tag, style, href });
  }
  return { mixed: signatures.size > 1, links };
}

export function formattingWarning(report: FormattingReport): string | null {
  if (report.mixed && report.links) return 'O trecho tem formatação mista e links. A substituição usa texto simples: negrito/itálico internos e links serão perdidos.';
  if (report.links) return 'O trecho contém links. A substituição usa texto simples e os links serão perdidos.';
  if (report.mixed) return 'O trecho tem formatação mista (ex.: negrito ou itálico em parte). A substituição usa texto simples e a formatação interna será perdida.';
  return null;
}
