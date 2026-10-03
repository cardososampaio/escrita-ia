import { describe, expect, it, vi } from 'vitest';
import { generateText } from '../src/providers/generate.js';

describe('fake provider', () => {
  it('returns an explicit no-AI demonstration without making a network request', async () => {
    const fetcher = vi.fn<typeof fetch>();
    const result = await generateText(
      { type: 'fake', baseUrl: '', model: 'demo' },
      [{ role: 'user', content: 'Texto selecionado: exemplo' }],
      { fetcher }
    );

    expect(result).toContain('[DEMONSTRAÇÃO — SEM IA]');
    expect(result).toContain('Texto selecionado: exemplo');
    expect(fetcher).not.toHaveBeenCalled();
  });
});
