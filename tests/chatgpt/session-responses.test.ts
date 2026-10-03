import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetDiscoveryCache } from '../../src/providers/chatgpt/discovery.js';
import { resetJwksCache } from '../../src/providers/chatgpt/identity.js';
import { buildResponsesBody, listPlanModels, streamResponse } from '../../src/providers/chatgpt/responses.js';
import { ChatGptSession } from '../../src/providers/chatgpt/session.js';
import { DISCOVERY, json, makeSigner, memoryArea } from './helpers.js';

beforeEach(() => { resetDiscoveryCache(); resetJwksCache(); });

async function connectedSession(options: { expiresIn?: number } = {}) {
  const signer = await makeSigner();
  const local = memoryArea();
  const session = memoryArea();
  let now = 1_700_000_000_000;
  const calls: string[] = [];
  let refreshCount = 0;
  const fetcher = vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input);
    calls.push(url);
    if (url.endsWith('openid-configuration')) return json(DISCOVERY);
    if (url === DISCOVERY.jwks_uri) return json(signer.jwks);
    if (url === DISCOVERY.token_endpoint) {
      const form = new URLSearchParams(String(init?.body));
      const idToken = await signer.sign({ iss: 'https://auth.openai.com', aud: 'oaiapp_7', sub: 'user-1', email: 'pessoa@exemplo.org', exp: now / 1000 + 3600, iat: now / 1000, ...(form.get('grant_type') === 'authorization_code' ? { nonce: pendingNonce } : {}) });
      if (form.get('grant_type') === 'refresh_token') refreshCount += 1;
      return json({ access_token: `AT${refreshCount}`, refresh_token: `RT${refreshCount}`, id_token: idToken, token_type: 'Bearer', expires_in: options.expiresIn ?? 3600, scope: 'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct' });
    }
    if (url === DISCOVERY.revocation_endpoint) return new Response('', { status: 200 });
    return new Response('', { status: 404 });
  });
  let pendingNonce = '';
  const chat = new ChatGptSession({ local, session, fetcher, now: () => now });
  const { url, pending } = await chat.beginSignIn();
  pendingNonce = pending.nonce;
  const status = await chat.completeSignIn(`${pending.redirectUri}?code=abc&state=${pending.state}&client_id=oaiapp_7`);
  return { chat, local, session, status, url, calls, setNow: (value: number) => { now = value; }, getNow: () => now, refreshes: () => refreshCount };
}

describe('ChatGptSession', () => {
  it('conecta: tokens só em memória (session); registro e e-mail em local, sem segredos', async () => {
    const { local, session, status, url } = await connectedSession();
    expect(status).toMatchObject({ connected: true, planUsageEnabled: true, email: 'pessoa@exemplo.org' });
    expect(new URL(url).searchParams.get('client_id')).toBe('dynamic_agent_client');
    expect(JSON.stringify(local.data)).not.toMatch(/AT0|RT0|"accessToken"|"refreshToken"/);
    expect(local.data.chatgptRegistration).toMatchObject({ clientId: 'oaiapp_7', subject: 'user-1' });
    expect(session.data.chatgptTokens).toMatchObject({ accessToken: 'AT0', refreshToken: 'RT0' });
    expect(session.data.chatgptPendingAuth).toBeUndefined();
  });

  it('a transação de login é de uso único', async () => {
    const { chat } = await connectedSession();
    await expect(chat.completeSignIn('http://127.0.0.1:1/callback?code=x&state=y')).rejects.toThrow(/Nenhum login/);
  });

  it('reutiliza o token válido e renova uma única vez para gerações simultâneas', async () => {
    const { chat, setNow, getNow, refreshes } = await connectedSession();
    expect(await chat.accessToken()).toBe('AT0');
    setNow(getNow() + 3600_000);
    const [a, b] = await Promise.all([chat.accessToken(), chat.accessToken()]);
    expect(a).toBe('AT1');
    expect(b).toBe('AT1');
    expect(refreshes()).toBe(1);
  });

  it('reautorização reaproveita o client_id emitido', async () => {
    const { chat } = await connectedSession();
    const { url } = await chat.beginSignIn();
    expect(new URL(url).searchParams.get('client_id')).toBe('oaiapp_7');
    expect(new URL(url).searchParams.get('login_hint')).toBe('pessoa@exemplo.org');
  });

  it('desconectar revoga, apaga tokens e mantém o registro do app', async () => {
    const { chat, local, session } = await connectedSession();
    expect(await chat.signOut()).toEqual({ revocationConfirmed: true });
    expect(session.data.chatgptTokens).toBeUndefined();
    expect(local.data.chatgptRegistration).toMatchObject({ clientId: 'oaiapp_7' });
    await expect(chat.accessToken()).rejects.toThrow(/Conecte/);
  });
});

describe('Responses API pelo plano', () => {
  const messages = [{ role: 'system' as const, content: 'Regras.' }, { role: 'user' as const, content: '<trecho>\nTexto\n</trecho>' }];
  const sse = (events: Array<Record<string, unknown>>) => new Response(events.map((event) => `event: ${String(event.type)}\ndata: ${JSON.stringify(event)}\n\n`).join(''), { status: 200, headers: { 'content-type': 'text/event-stream' } });

  it('corpo: store:false, stream:true, sistema em instructions, sem campos proibidos', () => {
    const body = buildResponsesBody('gpt-x', messages);
    expect(body).toMatchObject({ model: 'gpt-x', store: false, stream: true, instructions: 'Regras.', reasoning: { effort: 'low' } });
    expect(body.input).toEqual([{ role: 'user', content: '<trecho>\nTexto\n</trecho>' }]);
    for (const forbidden of ['temperature', 'max_output_tokens', 'metadata', 'user', 'previous_response_id', 'truncation', 'top_p']) expect(body).not.toHaveProperty(forbidden);
    expect(buildResponsesBody('gpt-x', messages, { fast: false })).not.toHaveProperty('reasoning');
  });

  it('acumula output_text.delta e só conclui com response.completed', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(sse([{ type: 'response.created' }, { type: 'response.output_text.delta', delta: 'Olá ' }, { type: 'response.output_text.delta', delta: 'mundo' }, { type: 'response.completed' }]));
    const tokens: string[] = [];
    await expect(streamResponse('AT', 'gpt-x', messages, { fetcher, onToken: (token) => tokens.push(token) })).resolves.toBe('Olá mundo');
    expect(tokens).toEqual(['Olá ', 'mundo']);
    expect(fetcher.mock.calls[0]?.[0]).toBe('https://api.openai.com/v1/responses');
    expect(new Headers(fetcher.mock.calls[0]?.[1]?.headers).get('authorization')).toBe('Bearer AT');
  });

  it('stream sem response.completed é erro', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(sse([{ type: 'response.output_text.delta', delta: 'parcial' }]));
    await expect(streamResponse('AT', 'gpt-x', messages, { fetcher })).rejects.toThrow(/antes de concluir/);
  });

  it('limite de uso no meio do stream vira erro com "Gerenciar uso"', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(sse([{ type: 'response.output_text.delta', delta: 'x' }, { type: 'response.failed', response: { error: { code: 'subscription_sharing_usage_limit_exceeded' } } }]));
    await expect(streamResponse('AT', 'gpt-x', messages, { fetcher })).rejects.toMatchObject({ code: 'subscription_sharing_usage_limit_exceeded', manageUsage: true });
  });

  it('remove reasoning e tenta uma única vez quando o parâmetro não é suportado', async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ error: { code: 'subscription_sharing_unsupported_capability', param: 'reasoning' } }, 400))
      .mockResolvedValueOnce(sse([{ type: 'response.output_text.delta', delta: 'ok' }, { type: 'response.completed' }]));
    await expect(streamResponse('AT', 'gpt-x', messages, { fetcher })).resolves.toBe('ok');
    expect(JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body))).not.toHaveProperty('reasoning');
  });

  it('usuário não elegível: mensagem clara e nenhuma nova tentativa', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json({ error: { code: 'subscription_sharing_user_not_eligible' } }, 403));
    await expect(streamResponse('AT', 'gpt-x', messages, { fetcher })).rejects.toThrow(/não pode usar o plano/);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('lista modelos com visibility "list", na ordem do servidor', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json({ models: [{ slug: 'b', display_name: 'B', visibility: 'list' }, { slug: 'oculto', visibility: 'hide' }, { slug: 'a', display_name: 'A', visibility: 'list' }] }));
    expect(await listPlanModels('AT', fetcher)).toEqual([{ slug: 'b', displayName: 'B' }, { slug: 'a', displayName: 'A' }]);
  });
});
