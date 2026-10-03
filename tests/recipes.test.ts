import { describe, expect, it } from 'vitest';
import { buildMessages, getRecipe } from '../src/recipes/catalog.js';

describe('academic recipes', () => {
  it('keeps provider-independent instructions and exact source text in the request', () => {
    const source = 'A tese foi elaborada por Silva (2024), com base em dados do SciELO.';
    const messages = buildMessages('clarity-pt', { text: source, context: 'Parágrafo sobre participação digital.' });

    expect(messages[0]?.role).toBe('system');
    expect(messages[1]?.content).toContain(source);
    expect(messages[1]?.content).toContain('Parágrafo sobre participação digital.');
    expect(messages[0]?.content).toMatch(/não invente|não crie/i);
  });

  it('exposes distinct scholarly diagnostics that cannot be applied as edited prose', () => {
    for (const id of ['argument-review', 'method-review', 'peer-review', 'citation-audit'] as const) {
      const recipe = getRecipe(id);
      expect(recipe.label).toBeTruthy();
      expect(recipe.outputMode).toBe('analysis');
      expect(recipe.instruction.toLowerCase()).toMatch(/não invente|nunca invente|não crie/);
    }
    const messages = buildMessages('peer-review', { text: 'O estudo apresenta um argumento e dados limitados.' });
    expect(messages[1]?.content).toContain('O estudo apresenta um argumento e dados limitados.');
    expect(messages[0]?.content).toMatch(/evidências|conteúdo fornecido/i);
  });

  it('keeps revision recipes explicitly applicable and rejects unknown ids', () => {
    expect(getRecipe('proofread-pt').label).toBeTruthy();
    expect(getRecipe('proofread-pt').outputMode).toBe('revision');
    expect(getRecipe('translate-en').outputMode).toBe('revision');
    expect(() => getRecipe('unknown' as never)).toThrow();
  });
});
