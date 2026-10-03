import { APP_NAME, CALLBACK_PATH, PLAN_SCOPE, PENDING_TTL_MS, REGISTRATION_CLIENT_ID, RESOURCE, SCOPES } from './constants.js';

type Fetcher = typeof fetch;

export interface PendingAuth {
  state: string;
  nonce: string;
  verifier: string;
  redirectUri: string;
  /** client_id já emitido para esta conta (reautorização); ausente no primeiro registro. */
  clientId?: string;
  createdAt: number;
  tabId?: number;
}

export interface TokenSet {
  accessToken: string;
  refreshToken?: string;
  idToken?: string;
  expiresAt: number;
  earliestRefreshAt?: number;
  scopes: string[];
}

export class OAuthError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}

const ISSUED_CLIENT_ID = /^[a-zA-Z0-9_-]{1,200}$/;
const RELOGIN_CODES = new Set(['invalid_grant', 'invalid_refresh_token', 'token_expired', 'refresh_token_expired', 'refresh_token_invalidated', 'refresh_token_reused']);

/** Porta efêmera para o callback loopback (nenhum servidor escuta: a extensão lê a URL da aba). */
export function callbackRedirectUri(port: number): string {
  return `http://127.0.0.1:${port}${CALLBACK_PATH}`;
}

export function randomPort(): number {
  const buffer = new Uint16Array(1);
  crypto.getRandomValues(buffer);
  return 49152 + (buffer[0]! % 16000);
}

export function buildAuthorizeUrl(endpoint: string, params: {
  pending: PendingAuth;
  challenge: string;
  hostId: string;
  loginHint?: string;
  forceConsent?: boolean;
}): string {
  const url = new URL(endpoint);
  const registering = !params.pending.clientId;
  const query: Record<string, string> = {
    client_id: params.pending.clientId ?? REGISTRATION_CLIENT_ID,
    ext_agent_host_id: params.hostId,
    response_type: 'code',
    redirect_uri: params.pending.redirectUri,
    scope: SCOPES.join(' '),
    resource: RESOURCE,
    state: params.pending.state,
    nonce: params.pending.nonce,
    code_challenge_method: 'S256',
    code_challenge: params.challenge
  };
  if (registering) query.agent_name_hint = APP_NAME;
  if (!registering && params.loginHint) query.login_hint = params.loginHint;
  if (params.forceConsent) query.prompt = 'consent';
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  return url.toString();
}

export function isCallbackUrl(rawUrl: string, pending: PendingAuth): boolean {
  try {
    const url = new URL(rawUrl);
    const expected = new URL(pending.redirectUri);
    return url.origin === expected.origin && url.pathname === expected.pathname;
  } catch {
    return false;
  }
}

/** Valida o retorno do login. Devolve o código e o client_id emitido; nunca loga parâmetros. */
export function parseCallback(rawUrl: string, pending: PendingAuth, now = Date.now()): { code: string; clientId: string } {
  if (now - pending.createdAt > PENDING_TTL_MS) throw new OAuthError('expired', 'O login demorou demais. Tente de novo.');
  const params = new URL(rawUrl).searchParams;
  const states = params.getAll('state');
  if (states.length !== 1 || states[0] !== pending.state) throw new OAuthError('state_mismatch', 'O retorno do login não confere com esta tentativa. Nada foi salvo; tente de novo.');
  const error = params.get('error');
  if (error) {
    throw new OAuthError(error, error === 'access_denied' ? 'Você não autorizou o acesso. Nada foi conectado.' : 'O login da OpenAI recusou a autorização. Tente de novo.');
  }
  const codes = params.getAll('code');
  if (codes.length !== 1 || !codes[0]) throw new OAuthError('missing_code', 'O retorno do login veio incompleto. Tente de novo.');
  const returned = params.get('client_id') ?? '';
  let clientId: string;
  if (pending.clientId) {
    if (returned && returned !== pending.clientId) throw new OAuthError('account_mismatch', 'O login voltou para outro registro de app. Nada foi alterado.');
    clientId = pending.clientId;
  } else {
    if (!returned) throw new OAuthError('registration_incomplete', 'O registro do app não foi concluído. Tente de novo.');
    clientId = returned;
  }
  if (!ISSUED_CLIENT_ID.test(clientId) || clientId === REGISTRATION_CLIENT_ID) throw new OAuthError('invalid_client_id', 'O identificador de app devolvido é inválido.');
  return { code: codes[0], clientId };
}

function parseTokenResponse(data: Record<string, unknown>, previousScopes: string[], now: number): TokenSet {
  const scopes = typeof data.scope === 'string' ? data.scope.split(/\s+/).filter(Boolean) : previousScopes;
  if (typeof data.access_token !== 'string' || !data.access_token) throw new OAuthError('invalid_token_response', 'A OpenAI não devolveu as credenciais esperadas.');
  if (typeof data.token_type !== 'string' || data.token_type.toLowerCase() !== 'bearer') throw new OAuthError('invalid_token_response', 'Tipo de credencial inesperado.');
  const expiresIn = Number(data.expires_in);
  if (!Number.isFinite(expiresIn) || expiresIn <= 0) throw new OAuthError('invalid_token_response', 'Validade da credencial inválida.');
  const earliest = Number(data.earliest_refresh_at);
  return {
    accessToken: data.access_token,
    refreshToken: typeof data.refresh_token === 'string' ? data.refresh_token : undefined,
    idToken: typeof data.id_token === 'string' ? data.id_token : undefined,
    expiresAt: now + expiresIn * 1000,
    earliestRefreshAt: Number.isFinite(earliest) && earliest > 0 ? (earliest > 1e12 ? earliest : earliest * 1000) : undefined,
    scopes
  };
}

async function postForm(endpoint: string, form: Record<string, string>, fetcher: Fetcher): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  let response: Response;
  try {
    response = await fetcher(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: new URLSearchParams(form).toString(),
      cache: 'no-store',
      credentials: 'omit'
    });
  } catch {
    throw new OAuthError('network', 'Não foi possível contatar o login da OpenAI.');
  }
  let data: Record<string, unknown> = {};
  try { data = await response.json() as Record<string, unknown>; } catch { /* corpo vazio */ }
  return { ok: response.ok, status: response.status, data };
}

export async function exchangeCode(tokenEndpoint: string, input: { code: string; clientId: string; verifier: string; redirectUri: string }, fetcher: Fetcher = fetch, now = Date.now()): Promise<TokenSet> {
  const result = await postForm(tokenEndpoint, {
    grant_type: 'authorization_code',
    client_id: input.clientId,
    code: input.code,
    code_verifier: input.verifier,
    redirect_uri: input.redirectUri,
    resource: RESOURCE
  }, fetcher);
  if (!result.ok) {
    const code = typeof result.data.error === 'string' ? result.data.error : `http_${result.status}`;
    throw new OAuthError(code, 'A OpenAI recusou a troca do código de login. Tente conectar de novo.');
  }
  const tokens = parseTokenResponse(result.data, [], now);
  if (!tokens.idToken) throw new OAuthError('invalid_token_response', 'A OpenAI não devolveu o token de identidade.');
  if (tokens.scopes.includes('offline_access') && !tokens.refreshToken) throw new OAuthError('invalid_token_response', 'A OpenAI não devolveu o token de renovação.');
  return tokens;
}

export async function refreshTokens(tokenEndpoint: string, input: { clientId: string; refreshToken: string; previousScopes: string[] }, fetcher: Fetcher = fetch, now = Date.now()): Promise<TokenSet> {
  const result = await postForm(tokenEndpoint, {
    grant_type: 'refresh_token',
    client_id: input.clientId,
    refresh_token: input.refreshToken,
    resource: RESOURCE
  }, fetcher);
  if (!result.ok) {
    const code = typeof result.data.error === 'string' ? result.data.error : `http_${result.status}`;
    if (RELOGIN_CODES.has(code)) throw new OAuthError('relogin', 'A conexão com o ChatGPT expirou. Conecte de novo nas opções.');
    if (code === 'invalid_client') throw new OAuthError('invalid_client', 'O registro do app no ChatGPT ficou inválido. Conecte de novo nas opções.');
    throw new OAuthError(code, 'Não foi possível renovar a conexão com o ChatGPT. Tente de novo.');
  }
  const tokens = parseTokenResponse(result.data, input.previousScopes, now);
  return { ...tokens, refreshToken: tokens.refreshToken ?? input.refreshToken };
}

/** Revoga o refresh token (200 vazio = sucesso). Uma nova tentativa em falha de rede ou 5xx. */
export async function revokeRefreshToken(revocationEndpoint: string, input: { clientId: string; refreshToken: string }, fetcher: Fetcher = fetch, wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))): Promise<boolean> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetcher(revocationEndpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token: input.refreshToken, token_type_hint: 'refresh_token', client_id: input.clientId }).toString(),
        credentials: 'omit'
      });
      if (response.ok) return true;
      if (response.status < 500) return false;
    } catch { /* tenta de novo */ }
    if (attempt === 0) await wait(800);
  }
  return false;
}

export function hasPlanScope(scopes: string[]): boolean {
  return scopes.includes(PLAN_SCOPE);
}
