import { describe, expect, it } from 'vitest';
import { buildMessages } from '../src/recipes/catalog.js';
import { findIntroducedWords, introducedRanges } from '../src/recipes/style-words.js';

describe('palavras a evitar', () => {
  it('marca só as palavras que o modelo introduziu, com flexões', () => {
    const original = 'O estudo mostra um resultado importante.';
    const revised = 'O estudo apresenta um resultado crucial, com dados robustos e um panorama abrangente.';
    expect(findIntroducedWords(original, revised)).toEqual(['abrangente', 'crucial', 'robusto', 'panorama']);
  });

  it('não marca palavra que já estava no original', () => {
    expect(findIntroducedWords('Um cenário difícil.', 'Um cenário complexo.')).toEqual([]);
    expect(findIntroducedWords('Um cenário.', 'Um cenário e outro cenário.')).toEqual(['cenário']);
  });

  it('reconhece expressões e arcaísmos, sem casar pedaços de outras palavras', () => {
    expect(findIntroducedWords('Texto.', 'Outrossim, é o estado da arte.')).toEqual(['estado da arte', 'outrossim']);
    expect(findIntroducedWords('Texto.', 'Uma única mudança; os campos de cultivo.')).toEqual(['único', 'campo']);
    expect(findIntroducedWords('Texto.', 'Encenação e chaveiro.')).toEqual([]);
  });

  it('devolve os trechos para destaque, sem sobreposição', () => {
    const text = 'Um resultado crucial e robusto.';
    expect(introducedRanges(text, ['crucial', 'robusto']).map(([a, b]) => text.slice(a, b))).toEqual(['crucial', 'robusto']);
  });

  it('o critério vai no prompt de clareza e formal, não no de gramática nem no de tradução', () => {
    const system = (id: Parameters<typeof buildMessages>[0]) => buildMessages(id, { text: 'x' })[0]!.content;
    expect(system('clarity-pt')).toMatch(/vocabulário acadêmico preciso.*outrossim.*crucial/s);
    expect(system('formal')).toMatch(/Evite arcaísmos/);
    expect(system('proofread-pt')).not.toMatch(/Evite arcaísmos/);
    expect(system('translate-en')).not.toMatch(/Evite arcaísmos/);
  });
});
