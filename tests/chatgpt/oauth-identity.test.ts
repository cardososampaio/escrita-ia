import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPkce, base64UrlEncode } from '../../src/providers/chatgpt/crypto.js';
import { getDiscovery, resetDiscoveryCache } from '../../src/providers/chatgpt/discovery.js';
import { IdentityUnavailableError, resetJwksCache, verifyIdToken } from '../../src/providers/chatgpt/identity.js';
import { buildAuthorizeUrl, callbackRedirectUri, exchangeCode, parseCallback, refreshTokens, revokeRefreshToken, type PendingAuth } from '../../src/providers/chatgpt/oauth.js';
import { DISCOVERY, json, makeSigner } from './helpers.js';

const pending = (overrides: Partial<PendingAuth> = {}): PendingAuth => ({ state: 'st', nonce: 'no', verifier: 'v', redirectUri: callbackRedirectUri(51234), createdAt: 1_000, ...overrides });

beforeEach(() => { resetDiscoveryCache(); resetJwksCache(); });

describe('PKCE e discovery', () => {
  it('gera challenge = base64url(SHA-256(verifier)) sem padding', async () => {
    const { verifier, challenge } = await createPkce();
    expect(verifier.length).toBeGreaterThanOrEqual(43);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    expect(challenge).toBe(base64UrlEncode(digest));
    expect(challenge).not.toMatch(/[=+/]/);
  });

  it('valida o emissor e a origem dos endpoints', async () => {
    await expect(getDiscovery(vi.fn<typeof fetch>().mockResolvedValue(json({ ...DISCOVERY, token_endpoint: 'https://evil.example/token' })))).rejects.toThrow(/fora de/);
    resetDiscoveryCache();
    await expect(getDiscovery(vi.fn<typeof fetch>().mockResolvedValue(json({ ...DISCOVERY, issuer: 'https://evil.example' })))).rejects.toThrow(/emissor/);
    resetDiscoveryCache();
    expect((await getDiscovery(vi.fn<typeof fetch>().mockResolvedValue(json(DISCOVERY)))).tokenEndpoint).toBe(DISCOVERY.token_endpoint);
  });
});

describe('URL de autorização', () => {
  it('registro inicial usa dynamic_agent_client, agent_name_hint, loopback 127.0.0.1 e /callback', () => {
    const url = new URL(buildAuthorizeUrl(DISCOVERY.authorization_endpoint, { pending: pending(), challenge: 'ch', hostId: 'urn:uuid:x' }));
    const p = url.searchParams;
    expect(p.get('client_id')).toBe('dynamic_agent_client');
    expect(p.get('agent_name_hint')).toBe('Escrita Acadêmica');
    expect(p.get('redirect_uri')).toBe('http://127.0.0.1:51234/callback');
    expect(p.get('scope')).toBe('openid profile email offline_access resource.invoke chatgpt.tokens.use.direct');
    expect(p.get('resource')).toBe('https://api.openai.com/v1');
    expect(p.get('code_challenge_method')).toBe('S256');
    expect(p.get('ext_agent_host_id')).toBe('urn:uuid:x');
    expect(p.has('prompt')).toBe(false);
  });

  it('reautorização usa o client_id emitido, login_hint e omite agent_name_hint', () => {
    const p = new URL(buildAuthorizeUrl(DISCOVERY.authorization_endpoint, { pending: pending({ clientId: 'oaiapp_123' }), challenge: 'ch', hostId: 'h', loginHint: 'a@b.c', forceConsent: true })).searchParams;
    expect(p.get('client_id')).toBe('oaiapp_123');
    expect(p.has('agent_name_hint')).toBe(false);
    expect(p.get('login_hint')).toBe('a@b.c');
    expect(p.get('prompt')).toBe('consent');
  });
});

describe('callback', () => {
  const base = 'http://127.0.0.1:51234/callback';
  it('aceita o retorno válido do registro', () => {
    expect(parseCallback(`${base}?code=c1&state=st&client_id=oaiapp_9&scope=openid+profile`, pending(), 2_000)).toEqual({ code: 'c1', clientId: 'oaiapp_9' });
  });
  it('rejeita state divergente, duplicado ou ausente', () => {
    expect(() => parseCallback(`${base}?code=c&state=x&client_id=a`, pending(), 2_000)).toThrow(/não confere/);
    expect(() => parseCallback(`${base}?code=c&state=st&state=st&client_id=a`, pending(), 2_000)).toThrow(/não confere/);
    expect(() => parseCallback(`${base}?code=c&client_id=a`, pending(), 2_000)).toThrow(/não confere/);
  });
  it('rejeita recusa, código ausente, registro incompleto e client_id inválido', () => {
    expect(() => parseCallback(`${base}?error=access_denied&state=st`, pending(), 2_000)).toThrow(/não autorizou/);
    expect(() => parseCallback(`${base}?state=st&client_id=a`, pending(), 2_000)).toThrow(/incompleto/);
    expect(() => parseCallback(`${base}?code=c&state=st`, pending(), 2_000)).toThrow(/registro/);
    expect(() => parseCallback(`${base}?code=c&state=st&client_id=dynamic_agent_client`, pending(), 2_000)).toThrow(/inválido/);
  });
  it('rejeita troca de client_id numa reautorização e transação expirada', () => {
    expect(() => parseCallback(`${base}?code=c&state=st&client_id=outro`, pending({ clientId: 'oaiapp_1' }), 2_000)).toThrow(/outro registro/);
    expect(() => parseCallback(`${base}?code=c&state=st&client_id=a`, pending(), 1_000 + 11 * 60_000)).toThrow(/demorou/);
  });
});

describe('troca, renovação e revogação', () => {
  const tokenResponse = { access_token: 'AT', refresh_token: 'RT', id_token: 'a.b.c', token_type: 'Bearer', expires_in: 3600, scope: 'openid offline_access resource.invoke chatgpt.tokens.use.direct' };
  it('troca o código com PKCE, sem client secret, e valida a resposta', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json(tokenResponse));
    const tokens = await exchangeCode(DISCOVERY.token_endpoint, { code: 'c', clientId: 'oaiapp_1', verifier: 'v', redirectUri: 'http://127.0.0.1:1/callback' }, fetcher, 0);
    expect(tokens).toMatchObject({ accessToken: 'AT', refreshToken: 'RT', expiresAt: 3_600_000 });
    const form = new URLSearchParams(String(fetcher.mock.calls[0]?.[1]?.body));
    expect(Object.fromEntries(form)).toEqual({ grant_type: 'authorization_code', client_id: 'oaiapp_1', code: 'c', code_verifier: 'v', redirect_uri: 'http://127.0.0.1:1/callback', resource: 'https://api.openai.com/v1' });
  });
  it('exige refresh token quando offline_access foi concedido', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json({ ...tokenResponse, refresh_token: undefined }));
    await expect(exchangeCode(DISCOVERY.token_endpoint, { code: 'c', clientId: 'a', verifier: 'v', redirectUri: 'r' }, fetcher)).rejects.toThrow(/renovação/);
  });
  it('renovação omite scope, usa o client_id emitido e pede novo login em refresh_token_reused', async () => {
    const ok = vi.fn<typeof fetch>().mockResolvedValue(json({ ...tokenResponse, scope: undefined, refresh_token: 'RT2' }));
    const next = await refreshTokens(DISCOVERY.token_endpoint, { clientId: 'oaiapp_1', refreshToken: 'RT', previousScopes: ['x'] }, ok, 0);
    expect(next.refreshToken).toBe('RT2');
    expect(next.scopes).toEqual(['x']);
    const form = new URLSearchParams(String(ok.mock.calls[0]?.[1]?.body));
    expect(form.has('scope')).toBe(false);
    expect(form.get('client_id')).toBe('oaiapp_1');
    const reused = vi.fn<typeof fetch>().mockResolvedValue(json({ error: 'refresh_token_reused' }, 400));
    await expect(refreshTokens(DISCOVERY.token_endpoint, { clientId: 'a', refreshToken: 'RT', previousScopes: [] }, reused)).rejects.toMatchObject({ code: 'relogin' });
  });
  it('revogação: 200 confirma; 5xx tenta mais uma vez; falha persistente não confirma', async () => {
    expect(await revokeRefreshToken('https://auth.openai.com/r', { clientId: 'a', refreshToken: 'r' }, vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 200 })), async () => undefined)).toBe(true);
    const flaky = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('', { status: 502 })).mockResolvedValueOnce(new Response('', { status: 200 }));
    expect(await revokeRefreshToken('https://auth.openai.com/r', { clientId: 'a', refreshToken: 'r' }, flaky, async () => undefined)).toBe(true);
    expect(await revokeRefreshToken('https://auth.openai.com/r', { clientId: 'a', refreshToken: 'r' }, vi.fn<typeof fetch>().mockRejectedValue(new Error('off')), async () => undefined)).toBe(false);
  });
});

describe('verificação do ID token (RS256)', () => {
  const now = 1_700_000_000_000;
  const claims = (extra: Record<string, unknown> = {}) => ({ iss: 'https://auth.openai.com', aud: 'oaiapp_1', sub: 'user-1', email: 'a@b.c', exp: now / 1000 + 600, iat: now / 1000, nonce: 'n1', ...extra });

  it('aceita um token válido e devolve sub/email', async () => {
    const signer = await makeSigner();
    const token = await signer.sign(claims());
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json(signer.jwks));
    await expect(verifyIdToken(token, { clientId: 'oaiapp_1', jwksUri: DISCOVERY.jwks_uri, nonce: 'n1', now, fetcher })).resolves.toEqual({ sub: 'user-1', email: 'a@b.c', name: undefined });
  });

  it('rejeita assinatura de outra chave, emissor, audiência, azp, expiração e nonce', async () => {
    const signer = await makeSigner();
    const other = await makeSigner();
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json(signer.jwks));
    const verify = (token: string, nonce = 'n1') => verifyIdToken(token, { clientId: 'oaiapp_1', jwksUri: DISCOVERY.jwks_uri, nonce, now, fetcher });
    await expect(verify(await other.sign(claims()))).rejects.toThrow(/Assinatura/);
    await expect(verify(await signer.sign(claims({ iss: 'https://x' })))).rejects.toThrow(/Emissor/);
    await expect(verify(await signer.sign(claims({ aud: 'outro' })))).rejects.toThrow(/não foi emitido/);
    await expect(verify(await signer.sign(claims({ aud: ['oaiapp_1', 'x'] })))).rejects.toThrow(/azp/);
    await expect(verify(await signer.sign(claims({ exp: now / 1000 - 60 })))).rejects.toThrow(/expirado/);
    await expect(verify(await signer.sign(claims()), 'outro')).rejects.toThrow(/Nonce/);
  });

  it('recarrega o JWKS uma vez para kid desconhecido e trata JWKS indisponível como recuperável', async () => {
    const signer = await makeSigner('novo');
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json({ keys: [] })).mockResolvedValueOnce(json(signer.jwks));
    await expect(verifyIdToken(await signer.sign(claims()), { clientId: 'oaiapp_1', jwksUri: 'https://auth.openai.com/j2', nonce: 'n1', now, fetcher })).resolves.toMatchObject({ sub: 'user-1' });
    expect(fetcher).toHaveBeenCalledTimes(2);
    const down = vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 503 }));
    await expect(verifyIdToken(await signer.sign(claims()), { clientId: 'oaiapp_1', jwksUri: 'https://auth.openai.com/j3', now, fetcher: down })).rejects.toBeInstanceOf(IdentityUnavailableError);
  });
});
