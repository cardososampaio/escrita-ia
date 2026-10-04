# AGENTS.md: instruções para agentes neste repositório

> **Escopo:** este arquivo vale para `C:\Users\cardo\Desktop\extensao_escrita` e **prevalece** sobre o `AGENTS.md` da pasta-pai (`C:\Users\cardo\Desktop\AGENTS.md`). Aquele trata do verbete EBCS "Análise de Conteúdo" e não se aplica a este projeto.

## Missão

Construir uma extensão Chromium (Manifest V3), open source e com licença MIT, para escrita acadêmica com IA. O fluxo central é: **selecionar o texto (inclusive no Google Docs) → ícone → ação → revisar a sugestão com diff → colar sobre a seleção**, com undo nativo. O usuário traz a própria chave de API (OpenAI, Anthropic, Gemini, OpenRouter, Ollama, entre outras).

Leia nesta ordem:

1. `opus55.md`: plano vigente, com fases, decisões, tarefas e **estado de execução** no topo. **É a fonte de verdade do que fazer agora.**
2. `GOOGLE_DOCS_STRATEGY_REPORT.md`: resultado empírico do spike no Docs real. Toda mudança no adapter do Docs precisa ser coerente com ele.
3. `PLAN.md`: plano original, preservado para rastreabilidade. Seus princípios continuam valendo, mas o escopo foi reduzido pelo `opus55.md`.
4. `IMPLEMENTATION_PLAN_2026-10-02.md`: histórico da versão 0.2 (fluxo Docs API), substituído pelo `opus55.md`.

## Prioridades inegociáveis (nesta ordem)

1. **Não perder texto do usuário.**
2. **Não editar no lugar errado.** Na dúvida, recusar e pedir nova seleção. Nunca adivinhar a posição.
3. **Nada é aplicado sem clique explícito** depois de mostrar original, sugestão e diff.
4. **Undo nativo:** uma escrita que quebra o Ctrl+Z está incompleta.
5. **Nunca fazer fallback automático depois de uma possível mutação.** Se a escrita não for confirmada, informar e oferecer "Copiar + Ctrl+V". Nunca colar duas vezes.
6. **Providers substituíveis.** Recipes e UI não conhecem o provedor.
7. Só depois de tudo isso: novas funções de IA.

## Regras técnicas

### Google Docs

- Todo detalhe do Docs (classes `kix-*`, `docs-*`, iframe `docs-texteventtarget-iframe`, handlers de copy/paste) fica **somente** em `src/editors/google-docs/`. UI, recipes e providers não podem citar seletores do Docs.
- Estratégia vigente, validada no Docs real em 2026-10-03:
  - a leitura usa um `ClipboardEvent('copy')` **sintético** com `DataTransfer` próprio, que o Docs preenche sem tocar a área de transferência;
  - a escrita usa um `paste` sintético com `text/plain` + `text/html` (necessário para preservar espaços nas bordas), processado de forma assíncrona pelo Docs;
  - a verificação relê a seleção.
  - O Docs **não** chama `preventDefault` no paste: não use isso como sinal.
  - O fallback é "Copiar + Ctrl+V", e a Docs API (`src/editors/google-docs-api.ts`) é modo avançado opcional.
- A simulação `tests/google-docs/fake-docs.ts` e `tests/fixtures/fake-docs.html` reproduz o comportamento medido. Se o Docs real mudar, atualize primeiro o relatório e depois a simulação.
- Sempre que mexer em `src/editors/google-docs/`, rode o canário (`npm run canary:docs` + `docs/GOOGLE_DOCS_MANUAL_TESTS.md`), se houver um documento descartável disponível.
- **Proibido** definir `window._docs_annotate_canvas_by_ext` com o ID de outra extensão. O canvas anotado só pode ser usado com allowlist oficial concedida a esta extensão.
- **Proibido** usar cookies, tokens de sessão, endpoints privados do Docs ou do ChatGPT/Codex (`chatgpt.com/backend-api/...`), o `client_id` de outro app, e a permissão `debugger` na build estável.
- **ChatGPT (assinatura):** só pelo fluxo oficial “Sign in with ChatGPT” para apps open source (`src/providers/chatgpt/`, ADR `docs/adr/0001-login-chatgpt-plano-oficial.md`). Tokens só em `chrome.storage.session`; nunca em `storage.local`, log ou mensagem para content script.
- Sem validação ao vivo, a documentação diz "implementado, não validado ao vivo". Compatibilidade nunca é declarada sem a matriz manual preenchida com data e versão do Chrome.
- Qualquer bug do Docs que não possa ser automatizado vira um caso no checklist manual (`docs/GOOGLE_DOCS_MANUAL_TESTS.md`).

### Segurança e privacidade

- As chaves de API vivem só no service worker (`src/background.ts`) e nas opções. Nunca vão para o content script, mensagens à página, logs ou mensagens de erro.
- O conteúdo de páginas e documentos é **dado não confiável**. Ele vai ao modelo delimitado na mensagem do usuário (`<trecho>…</trecho>`, com os delimitadores neutralizados no texto), nunca na mensagem de sistema.
- O corpo de respostas de erro de provedores e APIs nunca é exibido nem logado.
- Nenhum texto do usuário é gravado em armazenamento persistente sem opt-in. Telemetria só local, técnica e sem conteúdo.
- Permissões mínimas, com host access pedido por origem. Permissão nova exige justificativa no README e em `docs/PRIVACY_SECURITY.md`.
- Endpoints remotos só em HTTPS; HTTP só em loopback (`src/core/provider-url.ts`).

### Licenças

- Código próprio sob MIT. Antes de reutilizar qualquer trecho de terceiros, registrar em `THIRD_PARTY_REVIEW.md` (licença, commit, arquivos, decisão). Nada de código GPL (ex.: WebBrain) nesta base.

## Stack e comandos

- TypeScript (strict), esbuild, Vitest com jsdom, Playwright (`playwright-core`). UI em TS puro dentro de Shadow DOM, sem framework.
- Ambiente: Windows 11, PowerShell 7 e Git Bash. Node 22 (CI).

```bash
npm install
npm run typecheck
npm test
npm run build
npm run test:e2e
npm run verify
```

- O E2E carrega a extensão real (`dist-test/`) no Chromium do Playwright, que precisa ser instalado uma vez com `npx playwright-core install chromium`; o Chrome com marca não aceita `--load-extension`. Ele cobre textarea, o Docs simulado e a página de opções. Para ver o navegador: `HEADED=1 node scripts/e2e.mjs`. As capturas de tela ficam em `test-results/`.
- `npm run canary:docs` gera o script de verificação no Docs real.
- `DOC_URL=<doc descartável> EXT_DIR=dist node scripts/debug-real-docs.mjs` carrega a extensão real num Google Doc real (o link precisa permitir edição) e salva `test-results/real-docs-debug.png`. A sessão aparece como colaborador anônimo enquanto o script roda.
- No Docs, o ícone ancora no cursor **do próprio usuário**; cursores de colaboradores trazem `.kix-cursor-name` preenchido e devem ser ignorados.
- Build com Docs API (modo avançado): `GOOGLE_OAUTH_CLIENT_ID="…apps.googleusercontent.com" npm run build` (ver `docs/GOOGLE_DOCS_SETUP.md`).

## Mapa do código

```text
src/background.ts            service worker: permissões, geração (port "generate"), gateway Docs API
src/content.ts               orquestração na página (sessões DOM e Docs, ícone, painel)
src/ui/                      ícone, painel do assistente, estilos, cópia, cliente de geração
src/editors/dom.ts           textarea / input / contenteditable (execCommand insertText)
src/editors/google-docs/     adapter nativo do Docs (cópia/colagem sintéticas, guarda, verificação)
src/editors/google-docs-api.ts  modo avançado via Docs API
src/providers/               generate (streaming), probe (teste de conexão sem texto)
src/recipes/                 catálogo de receitas e parsing da saída
src/core/                    validação de mensagens, URL e chave
src/extractors/              página, YouTube, PDF (escopo congelado até o fim da Fase 6)
tests/                       Vitest; tests/fixtures/ para páginas falsas (editor, fake-docs)
experiments/                 spikes descartáveis; nunca importados por src/
scripts/                     build, build de teste, e2e, verificação do pacote
```

## Fluxo de trabalho

1. Ler a tarefa correspondente em `opus55.md` e confirmar o estado real do código antes de editar.
2. **TDD:** teste que falha, depois implementação mínima, depois teste passando. Bug corrigido sempre ganha teste de regressão.
3. Testes nunca chamam provedores reais nem APIs do Google. Usar o provider `fake` e fetchers injetados.
4. Commits pequenos e coerentes (um assunto por commit). Mensagens no formato `tipo: descrição` (`feat`, `fix`, `chore`, `docs`, `test`, `perf`). Não misturar provider, UI e Docs no mesmo commit.
5. **Sempre rodar `npm run build` ao final de qualquer mudança** (o usuário carrega `dist/` direto no Chrome; basta recarregar a extensão).
6. Antes de declarar pronto: rodar `npm run verify` (e `npm run test:e2e` se tocou em UI ou adapters) e relatar a saída real. Se algo falhar, dizer que falhou.
6. Decisão estrutural nova vira ADR curto em `docs/adr/NNNN-titulo.md` (contexto, opções, decisão, consequências, evidência).
7. Escopo: não iniciar trabalho em painel, PDF, YouTube, companion local ou login ChatGPT antes do fim da Fase 6 do `opus55.md` sem pedido explícito do usuário.

## Definition of Done (por funcionalidade)

- [ ] Funciona no caminho normal e falha de forma segura nos caminhos de erro
- [ ] Teste automatizado quando automatizável; senão, caso no checklist manual
- [ ] Não altera documento sem confirmação; respeita cancelamento de geração
- [ ] Não vaza segredos nem conteúdo em logs
- [ ] `npm run verify` verde
- [ ] README e docs atualizados, com estado honesto ("validado" só com evidência)

## Limites para agentes

- Não instalar a extensão no perfil pessoal do usuário. Usar perfis temporários.
- Não pedir, digitar nem armazenar senhas ou chaves reais no chat. O usuário configura as chaves nas opções da extensão.
- Testes no Google Docs real só em **documento descartável** cedido pelo usuário. O navegador integrado pode ser usado se o usuário fornecer o link. Ao terminar, restaure o texto do documento ao estado original.
- Não apagar `PLAN.md` nem os planos históricos.
- Respostas e artefatos em **português brasileiro**. Identificadores de código podem ficar em inglês, seguindo o padrão existente.
