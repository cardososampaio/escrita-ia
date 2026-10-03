import { describe, expect, it } from 'vitest';
import { buildLocalOriginRule, isLoopbackUrl } from '../src/core/local-origin.js';

describe('local provider origin rule', () => {
  it('recognizes loopback endpoints only', () => {
    expect(isLoopbackUrl('http://127.0.0.1:11434')).toBe(true);
    expect(isLoopbackUrl('http://localhost:1234/v1')).toBe(true);
    expect(isLoopbackUrl('https://api.openai.com/v1')).toBe(false);
    expect(isLoopbackUrl('nonsense')).toBe(false);
  });

  it('removes Origin only for requests initiated by this extension to the local server', () => {
    const rule = buildLocalOriginRule('http://127.0.0.1:11434', 'abcdefghijklmnop');
    expect(rule.action.requestHeaders).toEqual([{ header: 'origin', operation: 'remove' }]);
    expect(rule.condition.urlFilter).toBe('|http://127.0.0.1:11434/');
    expect(rule.condition.initiatorDomains).toEqual(['abcdefghijklmnop']);
  });
});
