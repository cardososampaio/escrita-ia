# ADR 0001: usar a assinatura ChatGPT pelo fluxo oficial "Sign in with ChatGPT"

**Data:** 2026-10-03 · **Estado:** aceita (prévia)

## Contexto
O usuário pediu para usar os modelos da OpenAI pela assinatura ChatGPT (Plus/Pro) em vez de uma chave de API. A OpenAI oferece um fluxo oficial para **apps open source que rodam localmente**: OAuth com registro dinâmico (`dynamic_agent_client`), escopo `chatgpt.tokens.use.direct` e inferência pela Responses API pública. A extensão é MIT e roda no navegador do usuário.

## Opções
1. Rota privada do Codex (`chatgpt.com/backend-api/codex/...`) com o `client_id` do Codex CLI: **rejeitada**, porque seria se passar por outro cliente e usar endpoints privados (proibido no AGENTS.md).
2. Fluxo oficial com companion local (servidor em 127.0.0.1): funciona, mas exige instalar outro programa.
3. Fluxo oficial **dentro da extensão**, lendo a URL de callback da aba de login (permissão de host para 127.0.0.1), sem servidor.

## Decisão
Opção 3. O callback é `http://127.0.0.1:PORTA/callback`, como na documentação; nenhuma porta é aberta. Ver `src/providers/chatgpt/`.

Desvios do plano que o usuário trouxe, após checagem na documentação oficial:
- caminho `/callback`, não `/auth/callback`;
- tokens só em `chrome.storage.session`, porque a documentação proíbe browser storage persistente; por isso não há "lembrar neste computador";
- captura por leitura da URL da aba, em vez de regra DNR: a navegação final é iniciada por `auth.openai.com`, então um filtro por `initiatorDomains` com o ID da extensão não pegaria;
- uma conta conectada por vez.

## Consequências
- O usuário reconecta com um clique após reiniciar o navegador.
- A extensão depende de uma prévia que a OpenAI pode mudar; o protocolo fica isolado em `src/providers/chatgpt/`.
- Novas origens pedidas em tempo de execução (auth.openai.com, api.openai.com, 127.0.0.1); nenhuma permissão nova na instalação.

## Evidência
- 27 testes unitários do protocolo: PKCE, discovery, URL de autorização, callback, troca, renovação em fila única, revogação, RS256, Responses e SSE, erros oficiais.
- E2E com a extensão real: o callback na aba é capturado, um `state` adulterado é recusado e a URL final não contém código.
- Ao vivo (2026-10-03): discovery real lido; a URL de autorização foi aceita pela OpenAI, que exibiu a tela de login. Login completo e geração com conta real: **pendentes**, dependem do usuário.
