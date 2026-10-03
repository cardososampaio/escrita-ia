/**
 * Vocabulário a evitar nas revisões (lista do usuário, out/2026). A lista completa é conferida
 * localmente na resposta (sem custo de tempo); só uma amostra curta vai no prompt.
 */
export const AVOIDED_WORDS: readonly string[] = [
  // Adjetivos vagos/promocionais
  'abrangente', 'adepto', 'animado', 'crucial', 'dinâmico', 'disruptivo', 'emocionante', 'envolvente', 'essencial',
  'imperativo', 'inestimável', 'inovador', 'inspirador', 'instigante', 'louvável', 'multifacetado', 'poderoso',
  'revolucionário', 'robusto', 'sinérgico', 'transformador', 'único', 'valioso', 'vibrante', 'vital', 'rico',
  'impressionante', 'extraordinário', 'excepcional', 'notável', 'brilhante', 'cativante', 'espetacular', 'grandioso',
  'magnífico', 'majestoso', 'monumental', 'ímpar', 'perfeito', 'sólido', 'superior',
  // Substantivos abstratos metafóricos
  'cenário', 'panorama', 'paisagem', 'tapeçaria', 'mosaico', 'marco', 'ponto focal', 'legado duradouro', 'testemunho',
  'comprometimento', 'beleza natural', 'interação', 'intricâncias', 'potencial', 'experiência', 'aliado', 'chave',
  'insight', 'sinergia', 'âmbito', 'campo', 'esfera', 'domínio', 'horizonte',
  // Expressões corporativas/promocionais
  'insights valiosos', 'prova de', 'experiência imersiva', 'design elegante', 'compromisso com sustentabilidade',
  'presença ativa nas redes sociais', 'cobertura independente', 'jornada de', 'mudança de jogo', 'estado da arte',
  'pensando fora da caixa', 'aliado estratégico', 'chave para o sucesso', 'motor de crescimento',
  // Arcaísmos
  'outrossim', 'destarte', 'hodierno'
];

/** Amostra curta para o prompt (não pesa na resposta e não "planta" a lista inteira). */
export const PROMPT_SAMPLE = ['outrossim', 'destarte', 'hodierno', 'crucial', 'essencial', 'robusto', 'inovador', 'abrangente', 'cenário', 'panorama', 'potencial', 'insight'];

export const STYLE_RULE = `Use vocabulário acadêmico preciso: prefira o termo exato ao genérico e o verbo específico ao vago. Evite arcaísmos e palavras de ênfase ou promoção, como: ${PROMPT_SAMPLE.join(', ')}. Quando quiser ênfase, dê a razão em vez do adjetivo.`;

const LETTER = '\\p{L}\\p{N}';

function stem(word: string): string {
  // Cobre flexões simples (crucial/cruciais, robusto/robusta/robustos, cenário/cenários).
  const base = word.normalize('NFC').toLowerCase();
  if (base.includes(' ')) return base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const root = base.replace(/(o|a|os|as|al|ais|el|eis|e|es)$/u, '');
  return `${root.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:o|a|os|as|e|es|al|ais|el|eis|s)?`;
}

const PATTERNS = AVOIDED_WORDS.map((word) => ({ word, regex: new RegExp(`(?<![${LETTER}])${stem(word)}(?![${LETTER}])`, 'giu') }));

function count(regex: RegExp, text: string): number {
  regex.lastIndex = 0;
  return text.match(regex)?.length ?? 0;
}

/** Palavras da lista que aparecem mais vezes na sugestão do que no original (introduzidas pelo modelo). */
export function findIntroducedWords(original: string, revised: string): string[] {
  const found: string[] = [];
  for (const { word, regex } of PATTERNS) {
    if (count(regex, revised) > count(regex, original)) found.push(word);
  }
  return found;
}

/** Trechos da sugestão que correspondem às palavras introduzidas, para destacar na interface. */
export function introducedRanges(revised: string, words: string[]): Array<[number, number]> {
  const ranges: Array<[number, number]> = [];
  for (const { word, regex } of PATTERNS) {
    if (!words.includes(word)) continue;
    regex.lastIndex = 0;
    for (const match of revised.matchAll(regex)) ranges.push([match.index!, match.index! + match[0].length]);
  }
  return ranges.sort((a, b) => a[0] - b[0]).filter((range, index, list) => index === 0 || range[0] >= list[index - 1]![1]);
}
