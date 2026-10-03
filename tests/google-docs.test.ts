import { describe, expect, it } from 'vitest';
import { isGoogleDocsSelectionCurrent } from '../src/editors/google-docs.js';

const captured = { text: 'trecho selecionado', beforeContext: '...contexto anterior ', afterContext: ' contexto posterior...' };

describe('Google Docs adapter guard', () => {
  it('accepts only the same live selection with matching immediate context', () => {
    expect(isGoogleDocsSelectionCurrent(captured, { ...captured })).toBe(true);
  });

  it('rejects a different selected string', () => {
    expect(isGoogleDocsSelectionCurrent(captured, { ...captured, text: 'outro trecho' })).toBe(false);
  });

  it('rejects the same text at a changed location/context', () => {
    expect(isGoogleDocsSelectionCurrent(captured, { ...captured, beforeContext: 'outro contexto ' })).toBe(false);
  });
});
