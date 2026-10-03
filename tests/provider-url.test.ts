import { describe, expect, it } from 'vitest';
import { parseProviderBaseUrl } from '../src/core/provider-url.js';

describe('provider base URL validation', () => {
  it('accepts HTTPS endpoints', () => {
    expect(parseProviderBaseUrl('https://api.example.test/v1').origin).toBe('https://api.example.test');
  });

  it('allows HTTP only for loopback servers', () => {
    expect(parseProviderBaseUrl('http://127.0.0.1:11434').hostname).toBe('127.0.0.1');
    expect(parseProviderBaseUrl('http://localhost:11434').hostname).toBe('localhost');
    expect(parseProviderBaseUrl('http://[::1]:11434').hostname).toBe('[::1]');
    expect(() => parseProviderBaseUrl('http://192.168.1.12:11434')).toThrow(/HTTPS/);
  });

  it('rejects embedded credentials, query parameters, fragments, and unsupported protocols', () => {
    expect(() => parseProviderBaseUrl('https://user:secret@api.example.test/v1')).toThrow(/credenciais/);
    expect(() => parseProviderBaseUrl('https://api.example.test/v1?key=secret')).toThrow(/parâmetros/);
    expect(() => parseProviderBaseUrl('https://api.example.test/v1#fragment')).toThrow(/parâmetros/);
    expect(() => parseProviderBaseUrl('file:///tmp/provider')).toThrow(/HTTP/);
  });
});
