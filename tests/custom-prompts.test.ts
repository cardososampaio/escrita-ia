import { describe, expect, it } from 'vitest';
import { exportCustomPromptsJson, MAX_CUSTOM_PROMPTS, normalizeCustomPrompts, parseCustomPromptsJson } from '../src/core/custom-prompts.js';

describe('custom prompts', () => {
  it('keeps valid commands and drops malformed, duplicated or oversized ones', () => {
    const prompts = normalizeCustomPrompts([
      { id: 'a', label: ' Voz ativa ', instruction: ' Use voz ativa. ', mode: 'revision' },
      { id: 'a', label: 'Duplicado', instruction: 'x' },
      { label: '', instruction: 'sem nome' },
      { label: 'Grande', instruction: 'x'.repeat(2001) },
      'lixo',
      { label: 'Análise', instruction: 'Comente.', mode: 'analysis' }
    ]);
    expect(prompts).toHaveLength(2);
    expect(prompts[0]).toEqual({ id: 'a', label: 'Voz ativa', instruction: 'Use voz ativa.', mode: 'revision' });
    expect(prompts[1]?.mode).toBe('analysis');
    expect(prompts[1]?.id).toMatch(/^cmd-/);
  });

  it('caps the number of commands', () => {
    const many = Array.from({ length: MAX_CUSTOM_PROMPTS + 5 }, (_, index) => ({ id: `c-${index}`, label: `C${index}`, instruction: 'x' }));
    expect(normalizeCustomPrompts(many)).toHaveLength(MAX_CUSTOM_PROMPTS);
  });

  it('round-trips export and import, and accepts a bare list', () => {
    const prompts = [{ id: 'a', label: 'A', instruction: 'Faça A.', mode: 'revision' as const }];
    expect(parseCustomPromptsJson(exportCustomPromptsJson(prompts))).toEqual(prompts);
    expect(parseCustomPromptsJson(JSON.stringify(prompts))).toEqual(prompts);
  });

  it('rejects invalid files with a clear message', () => {
    expect(() => parseCustomPromptsJson('{oops')).toThrow(/JSON válido/);
    expect(() => parseCustomPromptsJson('[]')).toThrow(/Nenhum comando/);
  });
});
