import { describe, expect, it } from 'vitest';
import { composeInsertBelow, extractRevisedText, extractTagged, matchEdgeWhitespace, removeIntroducedDashes, stripResidualTags, stripRevisionTags } from '../src/recipes/output.js';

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

  it('composes "paste below": original, a line break, the revision and another break', () => {
    expect(composeInsertBelow('Texto original selecionado.', 'Texto corrigido.')).toBe('Texto original selecionado.\nTexto corrigido.\n');
    expect(composeInsertBelow('palavra ', ' Correção ')).toBe('palavra\nCorreção\n');
    expect(composeInsertBelow('Parágrafo inteiro.\n', 'Revisado.')).toBe('Parágrafo inteiro.\nRevisado.\n');
  });

  it('ignores leaked reasoning and takes the last complete revision', () => {
    expect(extractRevisedText('vou usar as tags.</think><revisao>Os dados mostram.</revisao>'))
      .toEqual({ text: 'Os dados mostram.', structured: true });
    expect(extractRevisedText('<think>devo responder com <revisao>x</revisao></think><revisao>Final.</revisao>'))
      .toEqual({ text: 'Final.', structured: true });
    expect(stripRevisionTags('<think>pensando em <revisao>')).toBe('');
    expect(stripRevisionTags('<think>a</think><revisao>Parcial')).toBe('Parcial');
  });

  it('aceita marcas com erro de digitação e nunca deixa marca no texto', () => {
    expect(extractTagged('<revisao>Texto revisado.</trevisao>', 'revisao')).toEqual({ text: 'Texto revisado.', structured: true });
    expect(extractTagged('< revisão >Outro.</ revisao >', 'revisao').text).toBe('Outro.');
    expect(stripResidualTags('Texto final.</trevisao>')).toBe('Texto final.');
  });

  it('troca travessões introduzidos por vírgulas, mas mantém os do original e os hífens', () => {
    expect(removeIntroducedDashes('cientistas, mulheres e homens, estudam', 'Political scientists—women and men—study elections.'))
      .toBe('Political scientists, women and men, study elections.');
    expect(removeIntroducedDashes('Texto — com travessão', 'Texto — com travessão')).toBe('Texto — com travessão');
    expect(removeIntroducedDashes('auto-organização', 'Uma auto-organização eficaz – em geral.')).toBe('Uma auto-organização eficaz, em geral.');
  });
});


describe('marcas do prompt nunca chegam ao documento', () => {
  it.each([
    ['<revisao>Texto corrigido.</trecho></revisao>', 'Texto corrigido.'],
    ['<revisao><trecho>\nTexto corrigido.\n</trecho></revisao>', 'Texto corrigido.'],
    ['<trecho>Texto corrigido.</trecho>', 'Texto corrigido.'],
    ['<revisao>Texto </contexto>corrigido.</versao_anterior></revisao>', 'Texto corrigido.'],
    ['<resposta>Análise.</ trecho ></resposta>', 'Análise.']
  ])('%s', (raw, expected) => {
    const tag = raw.includes('<resposta>') ? 'resposta' : 'revisao';
    expect(stripResidualTags(extractTagged(raw, tag).text, 'Texto original.')).toBe(expected);
  });

  it('preserva marcas que já estavam no original', () => {
    expect(stripResidualTags('Use <trecho> no XML.', 'Use <trecho> no XML')).toBe('Use <trecho> no XML.');
  });
});
