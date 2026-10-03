const TAGGED = /<revisao>([\s\S]*?)(?:<\/revisao>|$)/i;

/**
 * Extrai o texto revisado das marcas <revisao>…</revisao>. Sem marcas, devolve o texto
 * inteiro com `structured: false` para que a UI avise o usuário em vez de adivinhar.
 */
export function extractRevisedText(raw: string): { text: string; structured: boolean } {
  const match = raw.match(TAGGED);
  if (match && /<\/revisao>/i.test(raw)) return { text: stripCodeFence(match[1]!.trim()), structured: true };
  return { text: stripCodeFence(raw.replace(/<\/?revisao>/gi, '').trim()), structured: false };
}

/** Versão para exibição durante o streaming: oculta marcas completas e uma marca parcial no fim. */
export function stripRevisionTags(raw: string): string {
  const opening = raw.search(/<revisao>/i);
  const visible = opening >= 0 ? raw.slice(opening + '<revisao>'.length) : raw;
  return visible
    .replace(/<\/revisao>[\s\S]*$/i, '')
    .replace(/<\/?revisao>/gi, '')
    .replace(/<\/?(?:r(?:e(?:v(?:i(?:s(?:a(?:o)?)?)?)?)?)?)?$/i, '')
    .replace(/^\s+/, '');
}

/** Reaplica os espaços/quebras das bordas da seleção original, para não colar palavras vizinhas. */
export function matchEdgeWhitespace(original: string, revised: string): string {
  const leading = original.match(/^\s*/)?.[0] ?? '';
  const trailing = original.match(/\s*$/)?.[0] ?? '';
  return `${leading}${revised.trim()}${trailing}`;
}

function stripCodeFence(text: string): string {
  const fenced = text.match(/^```[a-z]*\n([\s\S]*?)\n```$/i);
  return fenced ? fenced[1]!.trim() : text;
}
