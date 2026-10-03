import { describe, expect, it } from 'vitest';
import { extractRevisedText, matchEdgeWhitespace, stripRevisionTags } from '../src/recipes/output.js';

describe('revision output', () => {
  it('extracts only the tagged revision and drops model preambles', () => {
    expect(extractRevisedText('Claro! Aqui está:\n<revisao>Texto final.</revisao>\nEspero ter ajudado.'))
      .toEqual({ text: 'Texto final.', structured: true });
  });

  it('flags untagged or unterminated output instead of guessing', () => {
    expect(extractRevisedText('  Texto sem marcas.  ')).toEqual({ text: 'Texto sem marcas.', structured: false });
    expect(extractRevisedText('<revisao>Sem fechamento')).toEqual({ text: 'Sem fechamento', structured: false });
  });

  it('removes a markdown code fence inside the tags', () => {
    expect(extractRevisedText('<revisao>```\nTexto.\n```</revisao>').text).toBe('Texto.');
  });

  it('hides tags and preambles while streaming, including a partial tag', () => {
    expect(stripRevisionTags('Aqui está: <revisao>Texto em curso')).toBe('Texto em curso');
    expect(stripRevisionTags('<revi')).toBe('');
    expect(stripRevisionTags('<revisao>Fim.</revisao> comentário')).toBe('Fim.');
  });

  it('restores the leading and trailing whitespace of the original selection', () => {
    expect(matchEdgeWhitespace(' palavra errada\n', 'palavra certa')).toBe(' palavra certa\n');
    expect(matchEdgeWhitespace('sem bordas', '  com bordas  ')).toBe('com bordas');
  });
});
