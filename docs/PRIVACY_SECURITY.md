# Privacidade e segurança

## O que sai do navegador

- **Só quando você aciona uma ação**, e só para o provedor configurado nas opções. A requisição leva:
  - o trecho selecionado;
  - a ação escolhida (ou sua instrução livre);
  - até cerca de 500 caracteres de contexto ao redor, em editores comuns (no Google Docs só o trecho é enviado);
  - o título do documento ou da página, só nas ações de análise. O endereço (URL) da página não é enviado.
- A extensão não tem servidor próprio, não coleta telemetria e não grava o texto do usuário em armazenamento persistente.
- Retenção e uso dos dados dependem do provedor escolhido. Não envie material confidencial, sob embargo ou identificável sem autorização e sem conferir os termos do provedor. Para processamento local, use Ollama ou LM Studio.
- **Testar conexão** e **Listar modelos** fazem só um `GET` à lista de modelos, sem texto seu.
- O modo **Demonstração** não faz nenhuma requisição de rede.

## Chaves de API

- Por padrão, a chave fica em `chrome.storage.session`, só na memória do navegador. Ela é apagada ao fechar o navegador e é inacessível a content scripts.
- Com **Lembrar a chave neste computador**, ela vai para `chrome.storage.local`. O service worker restringe esse armazenamento a contextos da extensão (`setAccessLevel: TRUSTED_CONTEXTS`). A chave fica no perfil do Chrome **sem criptografia própria**; quem controla o computador e o perfil pode lê-la.
- A chave é lida só pelo service worker, no momento da requisição. Nunca vai para a página, para mensagens ao content script ou para logs. Corpos de resposta de erro dos provedores não são exibidos, porque podem repetir o prompt.
- Endpoints remotos exigem HTTPS. HTTP é aceito só em `localhost`, `127.0.0.1` e `[::1]`.

## ChatGPT (sua assinatura)

- Login oficial “Sign in with ChatGPT” (OAuth + PKCE). O trecho e a ação vão para `api.openai.com` e consomem o seu plano. Nenhuma conversa do ChatGPT é lida.
- Tokens (access, refresh, ID) ficam **só em `chrome.storage.session`** (memória, apagada ao fechar o navegador), por exigência da OpenAI. Em `storage.local` ficam apenas o identificador da instalação, o `client_id` emitido, o identificador, o nome e o e-mail da conta.
- Origens pedidas em tempo de execução ao clicar em “Continuar com ChatGPT”: `auth.openai.com`, `api.openai.com` e `127.0.0.1`. Esta última serve para ler a URL de retorno do login na aba; nenhuma porta é aberta.
- “Desconectar” revoga o refresh token na OpenAI. Detalhes em `docs/CHATGPT_PLAN_SETUP.md`.

## Google Docs

- **Modo nativo (padrão):** a extensão pede ao próprio editor que serialize a seleção atual num evento de cópia **sintético**, o que não lê nem altera a sua área de transferência. Depois entrega a revisão como uma colagem sintética, que o Docs registra no histórico (Ctrl+Z desfaz).
- Antes de escrever, a seleção é **relida** e precisa ser idêntica ao trecho revisado. Qualquer tecla ou clique no documento depois da captura invalida a aplicação. Cada sugestão é aplicada no máximo uma vez, e nunca há uma segunda tentativa automática.
- Não são usados cookies, tokens, endpoints privados, a permissão `debugger` nem acesso amplo a sites.
- **Modo avançado (opcional, desligado):** usa a Google Docs API com OAuth (escopo `documents`, leitura e edição dos documentos da conta). Exige build com Client ID próprio e a permissão opcional `identity`. Veja `docs/GOOGLE_DOCS_SETUP.md`.

## Permissões

| Permissão | Por quê |
|---|---|
| `activeTab` | Abrir o assistente pelo atalho ou pelo menu na aba atual, sem acesso permanente ao site |
| `scripting` | Injetar o assistente nos sites que você ativou |
| `storage` | Guardar configuração do provedor, sites ativados e, se você quiser, a chave |
| `contextMenus` | Item "Revisar com IA" no menu do botão direito |
| `declarativeNetRequestWithHostAccess` | Remover o cabeçalho `Origin` só das requisições da própria extensão ao servidor local configurado (o Ollama recusa a origem `chrome-extension://`). Não afeta páginas da web |
| `sidePanel` | Espaço de leitura |
| `https://docs.google.com/document/*` (na instalação) | Mostrar o assistente nos documentos do Google Docs sem ativação manual |
| Acesso a outros sites (opcional, por origem) | Pedido quando você ativa um site ou salva um provedor |
| `identity` (opcional) | Só no modo avançado da Docs API |

## Limitações

- Conteúdo de páginas, PDFs e transcrições é dado não confiável e pode conter instruções dirigidas ao modelo. O prompt envia esse conteúdo delimitado, como dado e nada é aplicado sem o seu clique, mas isso não é uma barreira formal contra prompt injection.
- Sempre confira fatos, nomes, citações e referências na sugestão antes de aceitar.
- Este documento descreve o código-fonte local; não é uma auditoria independente.
