export type OutputTag = 'revisao' | 'resposta';

/**
 * Remove o "raciocínio" que alguns modelos vazam no texto (<think>…</think>, inclusive quando só
 * o fechamento aparece) para que ele nunca chegue ao painel nem ao documento.
 */
export function stripThinking(raw: string): string {
  const withoutBlocks = raw.replace(/<think>[\s\S]*?<\/think>/gi, '');
  const closing = withoutBlocks.toLowerCase().lastIndexOf('</think>');
  return closing >= 0 ? withoutBlocks.slice(closing + '</think>'.length) : withoutBlocks;
}

/**
 * Extrai a resposta das marcas <tag>…</tag> (o último bloco completo). Sem marcas, devolve o texto
 * sem raciocínio, com `structured: false`, para que a UI avise em vez de adivinhar.
 */
export function extractTagged(raw: string, tag: OutputTag): { text: string; structured: boolean } {
  const clean = normalizeTags(stripThinking(raw));
  const lower = clean.toLowerCase();
  const end = lower.lastIndexOf(`</${tag}>`);
  const start = end >= 0 ? lower.lastIndexOf(`<${tag}>`, end) : -1;
  if (start >= 0) return { text: stripCodeFence(clean.slice(start + tag.length + 2, end).trim()), structured: true };
  return { text: stripCodeFence(clean.replace(new RegExp(`</?${tag}>`, 'gi'), '').trim()), structured: false };
}

export function extractRevisedText(raw: string): { text: string; structured: boolean } {
  return extractTagged(raw, 'revisao');
}

/**
 * Texto exibível durante o streaming: **só** o que já está dentro da marca de resposta. Tudo o que vem
 * antes (raciocínio, preâmbulos) fica invisível; uma marca parcial no fim também é ocultada.
 */
export function visibleWhileStreaming(raw: string, tag: OutputTag): string {
  const clean = normalizeTags(stripThinking(raw));
  if (/<think>/i.test(clean)) return '';
  const lower = clean.toLowerCase();
  const opening = lower.lastIndexOf(`<${tag}>`);
  if (opening < 0) return '';
  const partialClose = new RegExp(`<(?:/(?:${[...tag].map((_, index) => tag.slice(0, index + 1)).join('|')})?)?$`, 'i');
  return clean
    .slice(opening + tag.length + 2)
    .replace(new RegExp(`</${tag}>[\\s\\S]*$`, 'i'), '')
    .replace(partialClose, '')
    .replace(/^\s+/, '');
}

/** Compatibilidade: exibição em streaming de revisões. */
export function stripRevisionTags(raw: string): string {
  return visibleWhileStreaming(raw, 'revisao');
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

/** Contagem de palavras para os metadados do painel. */
export function countWords(text: string): number {
  return (text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? []).length;
}

/**
 * Corrige marcas escritas com erro pelo modelo (ex.: </trevisao>, < revisão >, </resposta >) para que
 * nenhuma variação chegue ao documento.
 */
export function normalizeTags(text: string): string {
  return text.replace(/<\s*(\/?)\s*[a-z]{0,3}(revis[aã]o|respos?ta)[a-z]{0,2}\s*>/gi, (_match, slash: string, name: string) =>
    `<${slash}${/^revis/i.test(name) ? 'revisao' : 'resposta'}>`);
}

/** Marcas que a extensão usa no prompt ou pede na saída; nenhuma pode chegar ao documento. */
const PROMPT_TAGS = /<\s*\/?\s*(revisao|resposta|think|trecho|contexto|versao_anterior|vers[aã]o anterior)\s*>/gi;

/**
 * Remove qualquer marca residual (saída, raciocínio ou delimitadores do prompt como <trecho>) do
 * texto final. Marcas que já estavam no original do usuário são preservadas.
 */
export function stripResidualTags(text: string, original = ''): string {
  const kept = new Set((original.match(PROMPT_TAGS) ?? []).map((tag) => tag.toLowerCase()));
  return normalizeTags(text)
    .replace(PROMPT_TAGS, (tag) => (kept.has(tag.toLowerCase()) ? tag : ''))
    .replace(/[ \t]+\n/g, '\n')
    .trim();
}

/**
 * Se o original não tem travessões, troca os que o modelo introduziu por vírgulas
 * ("—mulheres e homens—" → ", mulheres e homens,"), sem tocar em hífens.
 */
export function removeIntroducedDashes(original: string, text: string): string {
  if (/[—–]/.test(original) || !/[—–]/.test(text)) return text;
  return text
    .replace(/\s*[—–]\s*/g, ', ')
    .replace(/,\s*,/g, ',')
    .replace(/,\s*([.;:!?])/g, '$1')
    .replace(/(^|\n),\s*/g, '$1')
    .replace(/,\s*$/g, '');
}
