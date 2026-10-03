import { REFRESH_MARGIN_MS } from './constants.js';
import { createPkce, randomToken, uuidV4 } from './crypto.js';
import { getDiscovery } from './discovery.js';
import { IdentityUnavailableError, verifyIdToken } from './identity.js';
import { buildAuthorizeUrl, callbackRedirectUri, exchangeCode, hasPlanScope, OAuthError, parseCallback, randomPort, refreshTokens, revokeRefreshToken, type PendingAuth, type TokenSet } from './oauth.js';

/** Área de armazenamento mínima (compatível com chrome.storage.local/session). */
export interface Area {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(key: string): Promise<void>;
}

export interface ChatGptDeps {
  /** Persistente: só dados não secretos (host id, client_id emitido, conta). */
  local: Area;
  /** Só memória (chrome.storage.session): tokens e transação de login. Exigência da OpenAI. */
  session: Area;
  fetcher?: typeof fetch;
  now?: () => number;
}

export interface Registration {
  clientId: string;
  subject?: string;
  email?: string;
  name?: string;
}

export interface ChatGptStatus {
  connected: boolean;
  registered: boolean;
  email?: string;
  planUsageEnabled: boolean;
  needsReauth: boolean;
}

const KEYS = { hostId: 'chatgptHostId', registration: 'chatgptRegistration', tokens: 'chatgptTokens', pending: 'chatgptPendingAuth', reauth: 'chatgptNeedsReauth' } as const;

export class ChatGptSession {
  private refreshing: Promise<TokenSet> | null = null;
  private readonly fetcher: typeof fetch;
  private readonly now: () => number;

  constructor(private readonly deps: ChatGptDeps) {
    this.fetcher = deps.fetcher ?? ((...args) => fetch(...args));
    this.now = deps.now ?? Date.now;
  }

  private async read<T>(area: Area, key: string): Promise<T | undefined> {
    return (await area.get(key))[key] as T | undefined;
  }

  async hostId(): Promise<string> {
    const saved = await this.read<string>(this.deps.local, KEYS.hostId);
    if (saved && /^urn:uuid:[0-9a-f-]{36}$/i.test(saved)) return saved;
    const created = `urn:uuid:${uuidV4()}`;
    await this.deps.local.set({ [KEYS.hostId]: created });
    return created;
  }

  async registration(): Promise<Registration | undefined> {
    return this.read<Registration>(this.deps.local, KEYS.registration);
  }

  private async tokens(): Promise<TokenSet | undefined> {
    return this.read<TokenSet>(this.deps.session, KEYS.tokens);
  }

  async status(): Promise<ChatGptStatus> {
    const [registration, tokens, reauth] = await Promise.all([this.registration(), this.tokens(), this.read<boolean>(this.deps.local, KEYS.reauth)]);
    return {
      connected: Boolean(tokens?.accessToken),
      registered: Boolean(registration?.clientId),
      email: registration?.email,
      planUsageEnabled: Boolean(tokens && hasPlanScope(tokens.scopes)),
      needsReauth: Boolean(reauth) && !tokens
    };
  }

  /** Prepara uma tentativa de login e devolve a URL de autorização (abrir numa aba). */
  async beginSignIn(options: { newAccount?: boolean; forceConsent?: boolean } = {}): Promise<{ url: string; pending: PendingAuth }> {
    const discovery = await getDiscovery(this.fetcher);
    if (options.newAccount) await this.deps.local.remove(KEYS.registration);
    const registration = await this.registration();
    const { verifier, challenge } = await createPkce();
    const pending: PendingAuth = {
      state: randomToken(),
      nonce: randomToken(),
      verifier,
      redirectUri: callbackRedirectUri(randomPort()),
      clientId: registration?.clientId,
      createdAt: this.now()
    };
    await this.deps.session.set({ [KEYS.pending]: pending });
    const url = buildAuthorizeUrl(discovery.authorizationEndpoint, {
      pending,
      challenge,
      hostId: await this.hostId(),
      loginHint: registration?.email,
      forceConsent: options.forceConsent
    });
    return { url, pending };
  }

  async pending(): Promise<PendingAuth | undefined> {
    return this.read<PendingAuth>(this.deps.session, KEYS.pending);
  }

  async attachTab(tabId: number): Promise<void> {
    const pending = await this.pending();
    if (pending) await this.deps.session.set({ [KEYS.pending]: { ...pending, tabId } });
  }

  async cancelSignIn(): Promise<void> {
    await this.deps.session.remove(KEYS.pending);
  }

  /** Conclui o login a partir da URL de callback. A transação é de uso único. */
  async completeSignIn(callbackUrl: string): Promise<ChatGptStatus> {
    const pending = await this.pending();
    if (!pending) throw new OAuthError('no_pending', 'Nenhum login em andamento. Clique em “Continuar com ChatGPT” de novo.');
    await this.deps.session.remove(KEYS.pending);
    const { code, clientId } = parseCallback(callbackUrl, pending, this.now());
    const previous = await this.registration();
    // O código é de uso único: salvar o client_id emitido ANTES da troca evita perder o registro.
    if (!previous || previous.clientId !== clientId) await this.deps.local.set({ [KEYS.registration]: { clientId } satisfies Registration });
    const discovery = await getDiscovery(this.fetcher);
    const tokens = await exchangeCode(discovery.tokenEndpoint, { code, clientId, verifier: pending.verifier, redirectUri: pending.redirectUri }, this.fetcher, this.now());
    const claims = await verifyIdToken(tokens.idToken!, { clientId, jwksUri: discovery.jwksUri, nonce: pending.nonce, now: this.now(), fetcher: this.fetcher });
    if (previous?.subject && previous.clientId === clientId && previous.subject !== claims.sub) {
      throw new OAuthError('account_mismatch', 'Você entrou com outra conta do ChatGPT. Use “Trocar de conta” para conectar uma conta diferente.');
    }
    await this.deps.local.set({ [KEYS.registration]: { clientId, subject: claims.sub, email: claims.email, name: claims.name } satisfies Registration });
    await this.deps.session.set({ [KEYS.tokens]: tokens });
    await this.deps.local.remove(KEYS.reauth);
    return this.status();
  }

  /**
   * Devolve um access token válido, renovando quando faltar pouco para expirar. Renovações da
   * mesma sessão são serializadas (o refresh token gira a cada uso).
   */
  async accessToken(): Promise<string> {
    const tokens = await this.tokens();
    if (!tokens) throw new OAuthError('not_connected', 'Conecte sua conta do ChatGPT nas opções da extensão.');
    const now = this.now();
    const needsRefresh = now >= tokens.expiresAt - REFRESH_MARGIN_MS;
    const tooEarly = tokens.earliestRefreshAt !== undefined && now < tokens.earliestRefreshAt;
    if (!needsRefresh || (tooEarly && now < tokens.expiresAt)) return tokens.accessToken;
    if (!this.refreshing) {
      this.refreshing = this.refresh(tokens).finally(() => { this.refreshing = null; });
    }
    return (await this.refreshing).accessToken;
  }

  private async refresh(current: TokenSet): Promise<TokenSet> {
    const registration = await this.registration();
    if (!registration?.clientId || !current.refreshToken) {
      await this.forceReauth();
      throw new OAuthError('relogin', 'A conexão com o ChatGPT expirou. Conecte de novo nas opções.');
    }
    const discovery = await getDiscovery(this.fetcher);
    let next: TokenSet;
    try {
      next = await refreshTokens(discovery.tokenEndpoint, { clientId: registration.clientId, refreshToken: current.refreshToken, previousScopes: current.scopes }, this.fetcher, this.now());
    } catch (error) {
      if (error instanceof OAuthError && (error.code === 'relogin' || error.code === 'invalid_client')) await this.forceReauth();
      throw error;
    }
    // Checkpoint: o refresh token antigo já foi consumido; grava o novo antes de qualquer verificação.
    await this.deps.session.set({ [KEYS.tokens]: next });
    if (next.idToken) {
      try {
        const claims = await verifyIdToken(next.idToken, { clientId: registration.clientId, jwksUri: discovery.jwksUri, now: this.now(), fetcher: this.fetcher });
        if (registration.subject && claims.sub !== registration.subject) {
          await this.forceReauth();
          throw new OAuthError('account_mismatch', 'A renovação voltou para outra conta. Conecte de novo nas opções.');
        }
      } catch (error) {
        if (!(error instanceof IdentityUnavailableError)) throw error;
      }
    }
    return next;
  }

  private async forceReauth(): Promise<void> {
    await this.deps.session.remove(KEYS.tokens);
    await this.deps.local.set({ [KEYS.reauth]: true });
  }

  /** Desconecta: revoga o refresh token, apaga tokens e mantém o registro do app para um login futuro. */
  async signOut(): Promise<{ revocationConfirmed: boolean }> {
    if (this.refreshing) await this.refreshing.catch(() => undefined);
    const [tokens, registration] = await Promise.all([this.tokens(), this.registration()]);
    let revocationConfirmed = true;
    if (tokens?.refreshToken && registration?.clientId) {
      try {
        const discovery = await getDiscovery(this.fetcher);
        revocationConfirmed = discovery.revocationEndpoint
          ? await revokeRefreshToken(discovery.revocationEndpoint, { clientId: registration.clientId, refreshToken: tokens.refreshToken }, this.fetcher)
          : false;
      } catch {
        revocationConfirmed = false;
      }
    }
    await this.deps.session.remove(KEYS.tokens);
    await this.deps.local.remove(KEYS.reauth);
    return { revocationConfirmed };
  }
}
