import { base64UrlEncode } from '../../src/providers/chatgpt/crypto.js';
import type { Area } from '../../src/providers/chatgpt/session.js';

export async function makeSigner(kid = 'k1') {
  const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const sign = async (claims: Record<string, unknown>, headerKid = kid): Promise<string> => {
    const enc = (value: unknown) => base64UrlEncode(new TextEncoder().encode(JSON.stringify(value)));
    const head = enc({ alg: 'RS256', typ: 'JWT', kid: headerKid });
    const body = enc(claims);
    const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(`${head}.${body}`));
    return `${head}.${body}.${base64UrlEncode(new Uint8Array(signature))}`;
  };
  return { jwks: { keys: [{ ...jwk, kid, alg: 'RS256', use: 'sig' }] }, sign };
}

export function memoryArea(): Area & { data: Record<string, unknown> } {
  const data: Record<string, unknown> = {};
  return {
    data,
    async get(key) { return key in data ? { [key]: structuredClone(data[key]) } : {}; },
    async set(items) { Object.assign(data, structuredClone(items)); },
    async remove(key) { delete data[key]; }
  };
}

export const DISCOVERY = {
  issuer: 'https://auth.openai.com',
  authorization_endpoint: 'https://auth.openai.com/api/accounts/authorize',
  token_endpoint: 'https://auth.openai.com/api/accounts/oauth/token',
  jwks_uri: 'https://auth.openai.com/.well-known/jwks.json',
  revocation_endpoint: 'https://auth.openai.com/api/accounts/oauth/revoke'
};

export const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
