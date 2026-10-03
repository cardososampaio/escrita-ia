import { describe, expect, it } from 'vitest';
import { validateGenerationRequest } from '../src/core/generation-request.js';

describe('validateGenerationRequest', () => {
  it('returns only validated fields for a supported request', () => {
    expect(validateGenerationRequest({
      type: 'GENERATE',
      recipeId: 'proofread-pt',
      input: { text: 'Texto para revisar.', pageTitle: 'Artigo', sourceUrl: 'https://example.test/paper', extra: 'ignored' }
    })).toEqual({
      recipeId: 'proofread-pt',
      input: { text: 'Texto para revisar.', pageTitle: 'Artigo', sourceUrl: 'https://example.test/paper' }
    });
  });

  it('rejects unsupported recipes before provider work', () => {
    expect(() => validateGenerationRequest({ type: 'GENERATE', recipeId: 'unknown', input: { text: 'Texto.' } }))
      .toThrow(/tarefa não suportada/i);
  });

  it('rejects blank and oversized source text', () => {
    expect(() => validateGenerationRequest({ type: 'GENERATE', recipeId: 'summarize', input: { text: '  \n ' } }))
      .toThrow(/vazio/i);
    expect(() => validateGenerationRequest({ type: 'GENERATE', recipeId: 'summarize', input: { text: 'x'.repeat(120_001) } }))
      .toThrow(/120\.000/i);
  });

  it('rejects non-string or oversized optional metadata', () => {
    expect(() => validateGenerationRequest({ type: 'GENERATE', recipeId: 'summarize', input: { text: 'Texto.', pageTitle: 42 } }))
      .toThrow(/título/i);
    expect(() => validateGenerationRequest({ type: 'GENERATE', recipeId: 'summarize', input: { text: 'Texto.', sourceUrl: 'x'.repeat(2049) } }))
      .toThrow(/URL/i);
    expect(() => validateGenerationRequest({ type: 'GENERATE', recipeId: 'summarize', input: { text: 'Texto.', context: 'x'.repeat(10_001) } }))
      .toThrow(/contexto/i);
  });
});
