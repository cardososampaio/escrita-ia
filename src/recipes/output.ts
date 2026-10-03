/**
 * Remove o "raciocínio" que alguns modelos vazam no texto (<think>…</think>, inclusive quando só
 * o fechamento aparece) para que ele nunca chegue ao documento.
 */
export function stripThinking(raw: string): string {
  const withoutBlocks = raw.replace(/<think>[\s\S]*?<\/think>/gi, '');
  const closing = withoutBlocks.toLowerCase().lastIndexOf('</think>');
  return closing >= 0 ? withoutBlocks.slice(closing + '</think>'.length) : withoutBlocks;
}

/**
 * Extrai o texto revisado das marcas <revisao>…</revisao> (a última revisão completa). Sem marcas,
 * devolve o texto inteiro com `structured: false` para que a UI avise o usuário em vez de adivinhar.
 */
export function extractRevisedText(raw: string): { text: string; structured: boolean } {
  const clean = stripThinking(raw);
  const lower = clean.toLowerCase();
  const end = lower.lastIndexOf('</revisao>');
  const start = end >= 0 ? lower.lastIndexOf('<revisao>', end) : -1;
  if (start >= 0) return { text: stripCodeFence(clean.slice(start + '<revisao>'.length, end).trim()), structured: true };
  return { text: stripCodeFence(clean.replace(/<\/?revisao>/gi, '').trim()), structured: false };
}

/** Versão para exibição durante o streaming: oculta raciocínio, marcas completas e uma marca parcial no fim. */
export function stripRevisionTags(raw: string): string {
  const thinkingOpen = /<think>(?![\s\S]*<\/think>)/i.test(raw);
  if (thinkingOpen) return '';
  const clean = stripThinking(raw);
  const opening = clean.toLowerCase().lastIndexOf('<revisao>');
  const visible = opening >= 0 ? clean.slice(opening + '<revisao>'.length) : clean;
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

/**
 * "Colar abaixo": mantém o trecho original e insere a sugestão numa nova linha logo depois dele,
 * com uma quebra antes e outra depois. Espaços no fim da seleção são absorvidos para que o texto
 * seguinte não comece com espaço; se a seleção já termina em quebra de linha, não duplica a quebra.
 */
export function composeInsertBelow(original: string, revised: string): string {
  const body = revised.trim();
  if (/\n\s*$/.test(original)) return `${original.replace(/[ \t]+$/, '')}${body}\n`;
  return `${original.replace(/\s+$/, '')}\n${body}\n`;
}
