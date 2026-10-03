import { DISCOVERY_URL, ISSUER } from './constants.js';

export interface Discovery {
  authorizationEndpoint: string;
  tokenEndpoint: string;
  jwksUri: string;
  revocationEndpoint?: string;
}

type Fetcher = typeof fetch;
let cached: Discovery | null = null;

function sameIssuerUrl(value: unknown, field: string): string {
  if (typeof value !== 'string') throw new Error(`Configuração de login inválida (${field}).`);
  const url = new URL(value);
  if (url.origin !== ISSUER) throw new Error(`Configuração de login inválida: ${field} fora de ${ISSUER}.`);
  return url.toString();
}

/** Lê o discovery OIDC; endpoints precisam estar exatamente em https://auth.openai.com. */
export async function getDiscovery(fetcher: Fetcher = fetch): Promise<Discovery> {
  if (cached) return cached;
  let data: Record<string, unknown>;
  try {
    const response = await fetcher(DISCOVERY_URL, { headers: { accept: 'application/json' }, cache: 'no-store', credentials: 'omit' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    data = await response.json() as Record<string, unknown>;
  } catch {
    throw new Error('Não foi possível contatar o login da OpenAI. Verifique a conexão e tente de novo.');
  }
  if (data.issuer !== ISSUER) throw new Error('O emissor do login da OpenAI não confere. Nada foi enviado.');
  const discovery: Discovery = {
    authorizationEndpoint: sameIssuerUrl(data.authorization_endpoint, 'authorization_endpoint'),
    tokenEndpoint: sameIssuerUrl(data.token_endpoint, 'token_endpoint'),
    jwksUri: sameIssuerUrl(data.jwks_uri, 'jwks_uri'),
    revocationEndpoint: data.revocation_endpoint === undefined ? undefined : sameIssuerUrl(data.revocation_endpoint, 'revocation_endpoint')
  };
  cached = discovery;
  return discovery;
}

export function resetDiscoveryCache(): void {
  cached = null;
}
