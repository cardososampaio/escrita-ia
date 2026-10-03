import { ISSUER } from './constants.js';
import { base64UrlDecode } from './crypto.js';

export interface IdentityClaims {
  sub: string;
  email?: string;
  name?: string;
}

export class IdentityUnavailableError extends Error {
  constructor() {
    super('Não foi possível verificar a identidade agora (chaves da OpenAI indisponíveis). Tente de novo em instantes.');
  }
}

type Fetcher = typeof fetch;
type Jwk = JsonWebKey & { kid?: string };
const jwksCache = new Map<string, Jwk[]>();

async function loadJwks(jwksUri: string, fetcher: Fetcher, force: boolean): Promise<Jwk[]> {
  if (!force && jwksCache.has(jwksUri)) return jwksCache.get(jwksUri)!;
  try {
    const response = await fetcher(jwksUri, { cache: 'no-store', credentials: 'omit' });
    if (!response.ok) throw new Error();
    const data = await response.json() as { keys?: Jwk[] };
    const keys = Array.isArray(data.keys) ? data.keys : [];
    jwksCache.set(jwksUri, keys);
    return keys;
  } catch {
    throw new IdentityUnavailableError();
  }
}

function decodeJson(part: string): Record<string, unknown> {
  return JSON.parse(new TextDecoder().decode(base64UrlDecode(part))) as Record<string, unknown>;
}

/**
 * Verifica o ID token: assinatura RS256 (JWKS do emissor, por kid, recarregando uma vez se o kid
 * for desconhecido), iss, aud/azp contra o client_id emitido, exp/nbf/iat (±5 s) e nonce (no login).
 */
export async function verifyIdToken(idToken: string, options: { clientId: string; jwksUri: string; nonce?: string; now?: number; fetcher?: Fetcher }): Promise<IdentityClaims> {
  const fetcher = options.fetcher ?? fetch;
  const parts = idToken.split('.');
  if (parts.length !== 3) throw new Error('Token de identidade malformado.');
  const header = decodeJson(parts[0]!);
  const claims = decodeJson(parts[1]!);
  if (header.alg !== 'RS256') throw new Error('Token de identidade com algoritmo não suportado.');
  const kid = typeof header.kid === 'string' ? header.kid : undefined;

  let keys = await loadJwks(options.jwksUri, fetcher, false);
  let jwk = keys.find((key) => key.kid === kid && key.kty === 'RSA');
  if (!jwk) {
    keys = await loadJwks(options.jwksUri, fetcher, true);
    jwk = keys.find((key) => key.kid === kid && key.kty === 'RSA');
  }
  if (!jwk) throw new Error('Chave de assinatura do token de identidade desconhecida.');
  const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, base64UrlDecode(parts[2]!), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  if (!valid) throw new Error('Assinatura do token de identidade inválida.');

  if (claims.iss !== ISSUER) throw new Error('Emissor do token de identidade inválido.');
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audiences.includes(options.clientId)) throw new Error('O token de identidade não foi emitido para este app.');
  if (claims.azp !== undefined && claims.azp !== options.clientId) throw new Error('O token de identidade não foi emitido para este app (azp).');
  if (audiences.length > 1 && claims.azp !== options.clientId) throw new Error('O token de identidade não foi emitido para este app (azp ausente).');
  const now = Math.floor((options.now ?? Date.now()) / 1000);
  const skew = 5;
  if (typeof claims.exp !== 'number' || claims.exp + skew < now) throw new Error('Token de identidade expirado.');
  if (typeof claims.nbf === 'number' && claims.nbf - skew > now) throw new Error('Token de identidade ainda não é válido.');
  if (typeof claims.iat === 'number' && claims.iat - skew > now) throw new Error('Token de identidade emitido no futuro.');
  if (options.nonce !== undefined && claims.nonce !== options.nonce) throw new Error('Nonce do token de identidade não confere.');
  if (typeof claims.sub !== 'string' || !claims.sub) throw new Error('Token de identidade sem identificador de conta.');
  return {
    sub: claims.sub,
    email: typeof claims.email === 'string' ? claims.email : undefined,
    name: typeof claims.name === 'string' ? claims.name : undefined
  };
}

export function resetJwksCache(): void {
  jwksCache.clear();
}
