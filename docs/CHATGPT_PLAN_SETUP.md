# ChatGPT (sua assinatura): prévia

Use os modelos da OpenAI com o uso incluído no seu plano ChatGPT (Plus, Pro…) ou no saldo de créditos, **sem chave de API**, pelo fluxo oficial **Sign in with ChatGPT para apps open source que rodam localmente** (developers.openai.com/siwc/token-sharing-open-source). Não se usa nenhuma rota privada do ChatGPT nem do Codex.

## Como conectar

1. Opções da extensão → Provedor → **ChatGPT (sua assinatura) · prévia**.
2. Clique em **Continuar com ChatGPT**. O Chrome pede acesso a `auth.openai.com`, `api.openai.com` e `127.0.0.1` (retorno do login).
3. Faça login na aba da OpenAI e autorize o app “Escrita Acadêmica”.
4. A aba volta sozinha para as opções. A lista de modelos da sua assinatura é carregada e o provedor é salvo.
5. Na primeira vez aparece o aviso “Você está usando seu plano ChatGPT”.

O painel mostra **“Usando o plano ChatGPT · Gerenciar uso”**. Se o limite do plano for atingido, a mensagem traz **Gerenciar uso** (chatgpt.com/settings/usage). A extensão não troca para outra forma de cobrança.

## O que acontece por trás

- Login OAuth com PKCE (`S256`), `state` e `nonce` novos a cada tentativa. No primeiro registro usa-se `client_id=dynamic_agent_client` com `agent_name_hint="Escrita Acadêmica"`; o `client_id` emitido é salvo e reutilizado.
- Callback em `http://127.0.0.1:PORTA/callback`. Nenhum servidor escuta nessa porta: a extensão lê a URL da aba de login (permissão de host para `127.0.0.1`), conclui o login no service worker e leva a aba para as opções sem código nem `state` na URL.
- O ID token é verificado: RS256 contra o JWKS da OpenAI, `iss`, `aud`/`azp`, validade e `nonce`.
- Geração: `POST https://api.openai.com/v1/responses` com `store:false`, `stream:true`, instruções em `instructions`, sem campos proibidos pela prévia. “Respostas rápidas” pede `reasoning.effort: low` e repete sem o parâmetro se ele não for suportado.
- Renovação do token antes de expirar, uma por vez (o refresh token gira a cada uso). **Desconectar** revoga o refresh token na OpenAI.

## Armazenamento

Por exigência da OpenAI (tokens fora do armazenamento persistente do navegador), **access/refresh/ID tokens ficam só em `chrome.storage.session`**, em memória, inacessível a páginas e content scripts. Ao fechar o Chrome eles somem; ao reabrir, clique em “Continuar com ChatGPT” de novo (a OpenAI reconhece o app já autorizado). Ficam em `storage.local` apenas dados não secretos: o identificador desta instalação (`urn:uuid`), o `client_id` emitido e o e-mail da conta.

## Limites da prévia

- Requer conta ChatGPT elegível. Contas não elegíveis recebem uma mensagem clara, sem novas tentativas.
- O limite de uso é compartilhado com o restante do seu plano.
- **Validação ao vivo (2026-10-03):** a OpenAI aceitou a solicitação de autorização desta extensão e exibiu a tela de login (sem erro de cliente, redirect ou escopo). **Login completo, geração e renovação ainda não foram executados com uma conta real.** Esse teste cabe ao usuário (seção abaixo).

## Teste manual (marque com data)

| # | Passo | Esperado | OK? |
|---|---|---|---|
| 1 | Continuar com ChatGPT → login → autorizar | Volta às opções, “Usando o plano ChatGPT · e-mail”, aviso de primeiro uso uma vez | |
| 2 | Listar modelos | Modelos da assinatura (nomes da OpenAI) | |
| 3 | Revisar um trecho no Docs | Resposta em streaming, “Pronto em X s” | |
| 4 | Depois de 1 h de uso | Continua funcionando (renovação automática) | |
| 5 | Fechar e reabrir o Chrome | Pede “Continuar com ChatGPT” de novo (um clique) | |
| 6 | Desconectar | “Desconectado”; o acesso some em ChatGPT → Configurações | |
| 7 | Recusar a autorização na tela da OpenAI | “Você não autorizou o acesso. Nada foi conectado.” | |
