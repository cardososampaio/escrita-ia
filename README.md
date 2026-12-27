# ✦ Escrita Acadêmica com IA: extensão para Chrome

Revise trechos com **a IA que você escolher, usando a sua própria chave de API**, e cole o resultado de volta: no **Google Docs** ou em qualquer editor da web. O fluxo é o de ferramentas como MaxAI ou TextCortex:

> selecionar o texto → ✦ **Revisar com IA** → escolher a ação (ou escrever uma instrução) → conferir o resultado e as diferenças → **Substituir**. Ctrl+Z desfaz.

Nada é alterado sem o seu clique. A extensão não tem servidor: o texto vai do seu navegador direto para o provedor que você configurou.

## O que funciona

- **Google Docs (modo nativo, sem configuração extra):** lê a seleção e cola a revisão pelo próprio editor. O Docs registra a mudança no histórico, então Ctrl+Z desfaz em um passo. A área de transferência não é usada. Validado num Google Doc real em 2026-10-03 (veja [GOOGLE_DOCS_STRATEGY_REPORT.md](GOOGLE_DOCS_STRATEGY_REPORT.md)).
- **Editores comuns** (`textarea`, `input`, `contenteditable`): substituição com undo nativo. Em páginas que não são editores, a revisão pode ser copiada.
- **ChatGPT (sua assinatura) · prévia:** use os modelos da OpenAI com o seu plano Plus/Pro, sem chave de API, pelo fluxo oficial “Sign in with ChatGPT” para apps open source ([docs/CHATGPT_PLAN_SETUP.md](docs/CHATGPT_PLAN_SETUP.md)). Login e revisão confirmados em uso real; a renovação automática e a desconexão ainda seguem no roteiro manual.
- **Provedores (BYOK):** o Ollama local funciona sem configuração extra (validado com `LiquidAI/lfm2.5-350m` e `gemma4:e4b`). Também Ollama Cloud (ollama.com, com chave), OpenAI, Anthropic (API nativa), Google Gemini, OpenRouter, Groq, Mistral, DeepSeek, Ollama e LM Studio (locais), qualquer endpoint compatível com OpenAI, e um modo de demonstração sem IA. O botão "Listar modelos" consulta o provedor sem enviar nenhum texto seu.
- **Ações:**
  - *Revisar* (substituem o trecho): corrigir gramática, melhorar clareza, tornar mais conciso, revisão leve preservando a voz, mais formal, traduzir para inglês acadêmico, instrução livre.
  - *Analisar* (só leitura): resumo, argumento e evidências, coerência metodológica, parecer, auditoria de citações.
  - Refinamentos: "Mais curto" e "Mais formal".
  - **Colar abaixo:** mantém o original e insere a sugestão numa nova linha logo abaixo dele.
  - **Respostas rápidas** (ligado por padrão): desliga o “raciocínio” dos modelos ou usa o nível mínimo (DeepSeek, Ollama local/Cloud, OpenAI o*/gpt-5, Gemini, Groq, OpenRouter). No DeepSeek, que raciocina por padrão, a espera caiu de 20–30 s para poucos segundos.
  - **Meus comandos:** salve instruções próprias como botões do painel, com importação e exportação em JSON.
- **Atalho** `Ctrl+Shift+Y` (configurável) e item **Revisar com IA** no menu do botão direito, fora do Docs.
- **Espaço de leitura** (painel lateral): resumo e perguntas sobre a página atual, a transcrição visível do YouTube ou um PDF local.

## Instalação

Requisitos: Node.js 22+ e Chrome/Chromium 125+.

```bash
npm install
npm run build
```

1. Abra `chrome://extensions`, ative o **Modo do desenvolvedor** e clique em **Carregar sem compactação**. Selecione a pasta `dist/`.
2. As opções abrem sozinhas: escolha o provedor, cole sua chave e clique em **Salvar**. Se quiser, marque "Lembrar a chave neste computador".
3. **Google Docs funciona direto**: recarregue as abas do Docs que já estavam abertas. Para outros sites, clique no ícone da extensão e em **Ativar neste site** (o acesso é pedido por site).

Passo a passo com imagens e dicas: [docs/INSTALL.md](docs/INSTALL.md).

## Segurança e privacidade (resumo)

- Acesso concedido na instalação: só documentos do Google Docs (`https://docs.google.com/document/*`). Permissões: `activeTab`, `contextMenus`, `declarativeNetRequestWithHostAccess` (só para remover o cabeçalho `Origin` das chamadas da extensão a servidores locais como o Ollama), `scripting`, `sidePanel`, `storage`. O acesso a sites e provedores é pedido por origem. `identity` só existe no modo avançado opcional da Docs API.
- A chave de API fica no service worker e nas opções, nunca na página. Por padrão vive só na sessão; ao marcar "lembrar", vai para o armazenamento local restrito à extensão.
- No Docs, a escrita só acontece depois de reler a seleção e confirmar que é exatamente o trecho revisado. Qualquer tecla ou clique no documento depois da captura invalida a aplicação.
- Detalhes em [docs/PRIVACY_SECURITY.md](docs/PRIVACY_SECURITY.md).

## Desenvolvimento

```bash
npm run typecheck
npm test
npm run build
npm run test:e2e
npm run verify
npm run canary:docs
npm run smoke -- LiquidAI/lfm2.5-350m:latest
```

- `npm test`: testes unitários com Vitest e jsdom, incluindo uma simulação do Docs calibrada pelo spike real.
- `npm run test:e2e`: carrega a **extensão real** no Chromium do Playwright e testa textarea, o Docs simulado e a página de opções. Exige `npx playwright-core install chromium` uma vez.
- `npm run canary:docs`: gera o script de verificação para rodar no Google Docs real ([docs/GOOGLE_DOCS_MANUAL_TESTS.md](docs/GOOGLE_DOCS_MANUAL_TESTS.md)).

### Estrutura

```text
src/background.ts              service worker: permissões, geração (streaming), atalho, menu, Docs API opcional
src/content.ts                 orquestra a página: ícone, painel, editores DOM e Google Docs
src/ui/                        ícone flutuante, painel do assistente, cópia, cliente de geração
src/editors/dom.ts             textarea / input / contenteditable
src/editors/google-docs/       adapter nativo do Docs (cópia/colagem sintéticas, guarda, verificação)
src/editors/google-docs-api.ts modo avançado via Google Docs API (opcional)
src/providers/                 OpenAI-compatible, Anthropic, Ollama, presets, teste de conexão
src/recipes/                   ações acadêmicas e extração da saída <revisao>
src/extractors/                página, YouTube e PDF (painel lateral)
```

Planos e decisões: [opus55.md](opus55.md) (plano vigente), [GOOGLE_DOCS_STRATEGY_REPORT.md](GOOGLE_DOCS_STRATEGY_REPORT.md), [AGENTS.md](AGENTS.md), [PLAN.md](PLAN.md) (histórico).

## Limites conhecidos

- No Google Docs, a substituição usa texto simples: negrito ou itálico **internos** ao trecho e links se perdem. O painel avisa antes. A formatação do entorno é mantida.
- Cabeçalho, rodapé, notas de rodapé, tabelas e o modo "Sugestão" do Docs ainda não estão na matriz de testes manuais. Teste num documento descartável antes de usar.
- O modo nativo depende da estrutura interna do Docs. Se o Google mudá-la, a extensão passa sozinha para colagem manual (Copiar + Ctrl+V) até a atualização.
- A geração real foi validada com o Ollama local. OpenAI, Anthropic e os demais provedores pagos são testados com os formatos de streaming documentados, mas ainda não com uma chave real.
- Modelos muito pequenos (centenas de milhões de parâmetros) seguem o formato, mas corrigem pouco. Para revisão acadêmica, prefira modelos maiores.

## Licença

MIT. Veja [LICENSE](LICENSE).
