# Escrita Acadêmica 0.3: plano de implementação (revisão Opus 5.5)

> **Para agentes:** sub-skill recomendada: `superpowers:subagent-driven-development` (ou `superpowers:executing-plans`) para executar este plano tarefa por tarefa. Os passos usam checkbox (`- [ ]`). Leia também `AGENTS.md`.

**Objetivo:** fazer a extensão funcionar no Google Docs como MaxAI, Compose AI e TextCortex. O usuário seleciona um trecho, abre o ícone, escolhe uma ação, revisa a sugestão (com diff) e a cola sobre a seleção. O Ctrl+Z nativo desfaz. A IA vem de qualquer provedor configurado pelo próprio usuário (BYOK).

**Arquitetura:** o `GoogleDocsAdapter` deixa de depender da Google Docs API e de OAuth. Ele passa a operar no editor como o próprio usuário faria: a captura usa o evento `copy` no iframe oculto de entrada do Docs e a escrita despacha um `paste` sintético no mesmo iframe. Assim o Docs processa a alteração como uma colagem comum, que entra no histórico de undo. Há fallback universal (a área de transferência mais um Ctrl+V do usuário), e a Docs API vira modo avançado opcional. Antes de qualquer código definitivo, um spike de 1–2 dias valida a estratégia em documento real.

**Stack:** TypeScript, Manifest V3, esbuild, Vitest com jsdom, Playwright (Chromium). A interface continua em TS puro dentro de Shadow DOM, sem framework.

**Data:** 2026-10-03. **Base avaliada:** `PLAN.md`, `IMPLEMENTATION_PLAN_2026-10-02.md` e o código em `src/` (2.300 linhas, 66 testes passando, typecheck limpo, repositório sem nenhum commit).

---

## 0. Estado de execução (atualizado em 2026-10-03)

| Fase | Estado | Evidência |
|---|---|---|
| 0: higiene e correções | ✅ concluída | Todas as receitas aceitas pelo background; "Resumir" virou análise; saída `<revisao>` com preservação de espaços; diff com throttling; spike `debugger` removido |
| 1: spike do Google Docs | ✅ concluída, **decisão A** | `GOOGLE_DOCS_STRATEGY_REPORT.md`. A leitura usou cópia **sintética** (melhor que o C1/C2 previsto: sem Ctrl+C, sem área de transferência, sem `clipboardWrite`) |
| 2: GoogleDocsAdapter nativo | ✅ concluída | `src/editors/google-docs/`, 20+ testes, validado no Docs real (ler, substituir, Ctrl+Z, guarda, formatação) |
| 3: UX estilo MaxAI | ✅ concluída | `src/ui/`: ícone automático na seleção, painel com instrução livre, streaming, diff, Substituir/Copiar/Mais curto/Mais formal, Esc, atalho `Ctrl+Shift+Y`, menu de contexto |
| 4: providers BYOK | ✅ concluída | 11 presets, Anthropic nativo, "Listar modelos", chave lembrada opcional com `storage.local` restrito a `TRUSTED_CONTEXTS`. **Ollama real validado** (`LiquidAI/lfm2.5-350m`, `gemma4:e4b`). Uma regra `declarativeNetRequest` remove o `Origin` da extensão para servidores locais, contornando o 403 do Ollama sem configuração |
| 5: recipes | ✅ concluída | Instrução livre, refinamentos, 6 ações de revisão e 5 de análise, "Meus comandos" (salvar/importar/exportar), teste de prompt injection. O prompt foi reescrito em formato simples (tarefa no system, trecho delimitado no user) depois de um modelo de 350M falhar com o formato JSON |
| 6: E2E real + canário | ✅ concluída | `npm run test:e2e` (extensão real; 10 cenários; estável em execuções repetidas; `OLLAMA_MODEL=… ` acrescenta geração real), `npm run smoke -- <modelo>`, `npm run canary:docs` |
| 7: beta | ⏳ parcial | README, INSTALL, PRIVACY e MANUAL_TESTS atualizados. **Pendente:** teste com um provedor pago (requer a chave do usuário), matriz manual completa no Docs (tabela, cabeçalho, notas, modo Sugestão) e material para a Chrome Web Store |

Rodada de 2026-10-03 (retorno do usuário):
- Ícone ancorado só no cursor próprio (os colaboradores também têm cursor) e Docs ativo na instalação.
- Ollama Cloud.
- Lista de modelos com seleção real, em vez da sugestão que filtrava.
- “Respostas rápidas”: raciocínio desligado ou no mínimo por provedor, com nova tentativa sem o parâmetro em caso de HTTP 400. Causa da lentidão do DeepSeek: raciocínio ligado por padrão com esforço alto.
- Remoção do raciocínio vazado (`<think>`).
- Mensagens de erro do provedor para 400/404/422.
- “Colar abaixo” validado no Docs real.

Desvios em relação ao plano abaixo:
1. A permissão `clipboardWrite` **não** foi necessária.
2. O sinal `preventDefault` do paste foi trocado por releitura da seleção, porque o Docs não chama `preventDefault`.
3. A colagem envia `text/html` além de `text/plain`, porque só com texto simples o Docs descarta espaços nas bordas.
4. O ícone é ancorado na posição do `mouseup`, porque o Docs não expõe um retângulo para a seleção.
5. Permissão nova `declarativeNetRequestWithHostAccess` (sem aviso de instalação), necessária para o Ollama funcionar sem `OLLAMA_ORIGINS`.
6. O prompt deixou de ser JSON: a tarefa vai no system e o trecho, delimitado, no user.

## 1. Sumário executivo

1. **O código atual é sólido em segurança, mas resolve o problema errado no Google Docs.** O fluxo implementado é: Ctrl+C, abrir a extensão, Ctrl+V num campo, "Localizar", escolher a ação e aplicar via Docs API. Ele exige que cada usuário crie um projeto no Google Cloud, configure um OAuth Client ID e recompile a extensão. São cerca de 6 passos por edição. O Ctrl+Z provavelmente não desfaz, porque a edição chega como alteração remota. Ninguém usaria isso no dia a dia.
2. **As ferramentas concorrentes não leem a seleção por API. Elas usam o próprio editor.** O Docs renderiza o texto em `<canvas>` desde 2021, mas recebe teclado e área de transferência por um iframe oculto de mesma origem (`iframe.docs-texteventtarget-iframe`, que contém um `contenteditable`). Um `ClipboardEvent('paste')` sintético com `DataTransfer` despachado nesse iframe já foi relatado como capaz de inserir texto no Google Slides, e o mesmo mecanismo é candidato no Docs. Na leitura, o handler de `copy` do Docs preenche `clipboardData`, que a extensão pode ler durante o evento.
3. **A mudança proposta:** um adapter nativo do Docs vira o caminho principal (copy na leitura, paste sintético na escrita). O fallback é "copiar a sugestão e pressionar Ctrl+V", 100% confiável e com undo nativo. A Docs API fica como modo avançado opcional. A permissão `debugger` sai da build.
4. **Há bugs concretos para corrigir já** (Fase 0). Metade das ações do popup está quebrada: as 4 receitas de análise são recusadas pelo background. O "Resumir" pode substituir o texto selecionado pelo resumo. Existe código morto do caminho `debugger`. Os preâmbulos do modelo ("Aqui está o texto revisado:") podem ser colados no documento.
5. **O escopo precisa encolher.** PDF, YouTube, painel lateral e "ChatGPT Plan via OAuth" ficam congelados até o fluxo do Docs funcionar. O valor do produto está em "selecionar, melhorar e colar", não na quantidade de leitores de conteúdo.

---

## 2. Avaliação do planejamento original (`PLAN.md`)

**O que deve ser mantido (está correto e continua valendo):**

- Humano no circuito: gerar, revisar e só então aplicar. Nada é escrito sem clique explícito.
- Separação entre content extractors, editor adapters, provider layer e recipes. A mesma recipe vale para qualquer provedor.
- "Falhar sem destruir conteúdo": na dúvida, não escrever, e nunca tentar adivinhar onde inserir.
- "Undo como requisito": uma escrita que quebra o Ctrl+Z conta como incompleta. **O fluxo atual via Docs API viola esse princípio.**
- Gates com decisão "continuar ou revisar", e o experimento isolado do Google Docs antes de expandir funções.
- Permissões mínimas, revisão de licenças (`THIRD_PARTY_REVIEW.md`) e nada de cookies nem endpoints privados.

**O que precisa ser corrigido:**

| Problema | Consequência | Correção proposta |
|---|---|---|
| Escopo de 18 gates (PDF, YouTube, sidebar, companion local, ChatGPT Plan, OCR, ASR) para um objetivo central pequeno | O esforço se dispersou: há PDF.js de 1,1 MB no painel, mas o Docs não funciona | O MVP passa a ser só "seleção → ação → revisão → colar" em Docs e editores DOM. O resto fica congelado |
| As estratégias de escrita do Gate 3 não citam a técnica que os concorrentes usam (paste sintético no iframe `docs-texteventtarget`) | O experimento comparativo nunca foi feito: `GOOGLE_DOCS_STRATEGY_REPORT.md` não existe | A Fase 1 deste plano é exatamente esse experimento, com harness pronto |
| "ChatGPT Plan pelo fluxo oficial" entra no MVP | Aposta incerta e fora do pedido do usuário, que é usar a chave de API de qualquer ferramenta | Sai do roadmap. Entram presets BYOK: OpenAI, Anthropic, Gemini, OpenRouter, Groq, Mistral, DeepSeek, Ollama, LM Studio |
| Nenhuma meta de UX | Ninguém mediu "quantos passos até colar", que é justamente onde os concorrentes ganham | Metas na §6: no máximo 3 interações, sem sair do documento, Ctrl+Z em 1 passo |
| Estrutura de monorepo (`apps/`, `packages/`) | Complexidade sem retorno para este tamanho | A estrutura plana em `src/` continua, com subpastas por responsabilidade |
| Critério de "100 execuções consecutivas" sem instrumento | É inexequível manualmente | O spike exige 20 repetições. O beta exige 100 aplicações acumuladas no trace local (sem conteúdo) sem erro de posição |

---

## 3. Avaliação do plano 0.2 (`IMPLEMENTATION_PLAN_2026-10-02.md`)

A decisão central do plano 0.2 foi: "Google Docs sem APIs privadas do editor → Docs API + OAuth + correspondência textual única". Ela é **defensável em segurança e inviável como produto**:

1. **Fricção de instalação.** Cada usuário precisa criar um projeto no Google Cloud, ativar a Docs API, configurar a tela de consentimento e criar um OAuth Client do tipo "Chrome Extension" vinculado ao ID local. Depois precisa recompilar com `GOOGLE_OAUTH_CLIENT_ID` e nunca mais mover a pasta `dist/`. Para publicar, o escopo `documents` exige verificação do Google.
2. **Fricção de uso.** São 6 passos por edição, contra 2–3 nas ferramentas concorrentes.
3. **Correspondência textual frágil.**
   - Frases repetidas são recusadas ("ambíguo").
   - Um parágrafo inteiro, selecionado com clique triplo, termina em `\n` e também é recusado (`unsupported-boundary`).
   - Quebras suaves (`\u000b` na API contra `\n` no clipboard), smart chips, listas numeradas e equações não batem.
4. **Undo.** Uma edição via `batchUpdate` entra no documento como alteração de outro cliente. O Ctrl+Z da sessão do usuário provavelmente não a desfaz (a confirmar no spike, item 7 da matriz).
5. **Formatação.** `deleteContentRange` seguido de `insertText` apaga negrito, itálico e links internos ao trecho, sem aviso.
6. **Confusão conceitual.** O plano igualou "não usar endpoints privados nem cookies" (correto) a "não interagir com o DOM do editor" (desnecessário). Despachar eventos de teclado ou área de transferência numa página que o usuário ativou não é engenharia reversa de sessão. É o que um usuário faz. O custo real é a **fragilidade**, porque os seletores do Docs não são documentados. Esse custo se controla com isolamento, um canário e degradação automática para o fallback (§5, D2).

**O que aproveitar do 0.2:** `findUniqueTextRange` e o cliente da Docs API (`src/editors/google-docs-api.ts`) estão bem testados. Ficam como **modo avançado opcional**, e talvez sirvam depois para verificar a escrita. Não são removidos, mas também deixam de ser o fluxo principal.

---

## 4. Auditoria do código atual

### 4.1 O que está bom e deve ser preservado

- `src/editors/dom.ts` faz captura e aplicação em `textarea`, `input` e `contenteditable` via `execCommand('insertText')`, o que preserva o undo nativo. A validação ancorada (`findAnchoredTextRange`) está correta e testada.
- `src/providers/generate.ts`: o streaming exige o marcador de conclusão (`[DONE]` ou `done: true`), então uma resposta truncada nunca é aplicada. O corpo de erro HTTP não vaza.
- `src/core/provider-url.ts` exige HTTPS para endpoints remotos e recusa credenciais na URL.
- Permissões por origem, chave só no service worker, Shadow DOM, foco preso no diálogo e Esc para fechar.
- Os testes (66) e o `npm run verify` funcionam.

### 4.2 Defeitos e lacunas (com localização)

| # | Severidade | Onde | Problema |
|---|---|---|---|
| 1 | **Alta** | `src/core/generation-request.ts:3` | `RECIPE_IDS` só aceita 4 receitas. O popup (`src/content.ts:168-177`) oferece 8, e as 4 de análise (`argument-review`, `method-review`, `peer-review`, `citation-audit`) recebem "Tarefa não suportada pela extensão." Nenhum teste cobre esse caso |
| 2 | **Alta** | `src/recipes/catalog.ts:45-47` | `summarize` tem `outputMode: 'revision'`, então o botão "Aplicar" troca o trecho selecionado pelo resumo, e o diff mostrado não faz sentido |
| 3 | **Alta** | `src/recipes/catalog.ts:83` e `src/content.ts:223` | A saída de reescrita não é estruturada. Se o modelo escrever "Aqui está o texto revisado:", esse texto vai parar no documento. A borda de espaços também se perde: selecionar `"palavra "` e aplicar `"palavra"` cola a palavra seguinte |
| 4 | Média | `src/background.ts:3,68-110,210-220` e `src/editors/google-docs.ts` | Código morto. O content script nunca envia `APPLY_GOOGLE_DOCS`, e `READ_GOOGLE_DOCS_SELECTION` usa `window.getSelection()` no documento de topo, que fica vazio no Docs em canvas. A build `dist-docs-experimental` só difere da estável por pedir `debugger` |
| 5 | Média | `src/content.ts:67-77` | No Docs, o acionador fica fixo no canto inferior direito o tempo todo, haja seleção ou não |
| 6 | Média | `src/content.ts:220,225` | `diffWords` roda de novo sobre o texto inteiro a cada token, um custo O(n²) em textos longos |
| 7 | Média | `src/options.ts` e `src/background.ts:264` | A chave fica só em `chrome.storage.session`, então some a cada reinício do navegador. Só existe um provedor por vez, sem presets. A API nativa da Anthropic (headers `x-api-key` e `anthropic-version`) não funciona com o adapter OpenAI-compatible |
| 8 | Baixa | `panel.html:28-31` | O painel lateral oferece só 4 receitas, fixas no HTML |
| 9 | Baixa | `src/content.ts` | Monólito de 387 linhas com HTML e CSS inline. `content.js` tem 142 KB porque embute o Readability, que só o painel usa |
| 10 | Baixa | `scripts/e2e.mjs` | O E2E não carrega a extensão de verdade: ele injeta `content.js` e simula `chrome.runtime`. Usa o Chrome com marca, e versões recentes do Chrome estável deixaram de aceitar `--load-extension` (confirmar a versão exata). O caminho é usar o Chromium do Playwright |
| 11 | Processo | repositório | `git log` está vazio, sem baseline nem histórico para comparar |
| 12 | Processo | `C:\Users\cardo\Desktop\AGENTS.md` | O AGENTS.md da pasta-pai (verbete EBCS) é carregado por agentes neste projeto e não tem relação com ele. O novo `AGENTS.md` do projeto declara que prevalece |

---

## 5. Decisões de arquitetura

### D1: fluxo de produto (alvo de UX)

```text
Selecionar no Docs → ícone aparece perto do cursor → clicar → menu de ações
  → card com streaming da sugestão + diff → [Substituir] (Enter)
  → Docs aplica como colagem → toast "Aplicado. Ctrl+Z desfaz."
```

Metas: no máximo 3 interações entre seleção e substituição, foco sempre no documento e nenhuma janela extra.

### D2: GoogleDocsAdapter nativo, com estratégias em camadas

Todo seletor ou detalhe do Docs fica em `src/editors/google-docs/`. Nenhuma outra pasta pode citar classes `kix-*` ou `docs-*`.

**Captura (ler a seleção):**

| Id | Mecanismo | Permissões | Status |
|---|---|---|---|
| C1 | Ao clicar no ícone, rodar `execCommand('copy')` no documento do iframe; o listener de `copy` lê `clipboardData` (`text/plain` + `text/html`) | possivelmente `clipboardWrite`, que o spike decide | hipótese; validar **a partir da extensão**, porque o console do DevTools tem gesto de usuário próprio |
| C2 | O usuário pressiona Ctrl+C e um listener passivo de `copy` no `window` do iframe guarda o texto. O ícone aparece como "Revisar trecho copiado" | nenhuma | hipótese forte; é o piso garantido de UX |
| C3 | `getSelection()` dentro do iframe | nenhuma | testar (relatos antigos e inconsistentes) |
| C4 | Canvas anotado (`window._docs_annotate_canvas_by_ext`) | allowlist oficial do Google | **só com allowlist oficial**. É proibido reutilizar o ID de outra extensão (ver AGENTS.md) |
| C5 | Colar manualmente no campo do popup (fluxo atual) | nenhuma | último recurso |

**Posicionamento do ícone:** usar o retângulo de `.kix-cursor` ou do overlay de seleção, se existirem no DOM (o spike verifica). Sem eles, o ícone fica fixo no canto, como hoje.

**Escrita (colar a sugestão):**

| Id | Mecanismo | Undo esperado | Status |
|---|---|---|---|
| W1 | `ClipboardEvent('paste')` sintético com `DataTransfer` no `activeElement` do iframe | nativo, em 1 passo | hipótese principal |
| W2 | `execCommand('insertText')` no iframe | nativo | alternativa |
| W3 | Grava a sugestão na área de transferência e devolve o foco ao Docs. Mensagem: "Pressione Ctrl+V". Os botões "Copiar" + "Ctrl+V" são o caminho garantido | nativo | **fallback universal; sempre disponível** |
| W4 | Docs API `batchUpdate` (código atual) | provavelmente não desfaz | modo avançado opcional, desligado por padrão |
| W5 | CDP `Input.insertText` (`debugger`) | nativo | removido da build; existe só no histórico do spike |

**Guardas obrigatórias:**

- `SelectionGuard`: depois da captura, qualquer `keydown`, `mousedown`, `input`, `paste`, `cut` ou `drop` no documento de topo ou no iframe invalida a captura, exceto eventos vindos da UI da extensão (detectados por `composedPath()`). Com captura inválida, o botão de substituir fica bloqueado e aparece "Selecione novamente".
- Aplicação única: depois de aplicar, a captura é consumida e não pode ser reutilizada.
- Não existe fallback automático depois de uma possível mutação. Se o W1 não for confirmado (o Docs não chamou `preventDefault`), a mensagem é: "Não confirmado. Confira o documento. Se nada mudou, use Copiar + Ctrl+V." Nunca se cola duas vezes sozinho.
- Formatação: `analyzeFormatting(html)` detecta formatação mista (negrito, itálico, sublinhado, sobrescrito) e links no trecho capturado. Antes de substituir, aparece o aviso "A formatação interna será perdida". Uma reconstrução de HTML que preserve a formatação fica para depois do MVP.
- Degradação automática: se `iframe.docs-texteventtarget-iframe` não existir (mudança do Docs), o adapter passa sozinho para o modo C2/C5 + W3 e registra o fato no diagnóstico.

### D3: interface comum de adapters

Os adapters DOM (`dom.ts`) e Docs expõem o mesmo contrato para a UI: `capture()`, `validate()`, `apply()` e `undoHint`. A UI não sabe em que editor está.

### D4: providers BYOK

- Perfis múltiplos de provedor, com presets e lista de modelos via `/models`.
- Adapter nativo para a Anthropic (Messages API com streaming SSE).
- Persistência da chave por escolha do usuário ("Lembrar neste computador", gravando em `storage.local` com aviso claro). O padrão continua sendo a sessão.
- A chave nunca sai do service worker.

### D5: recipes

- A saída de reescrita vem entre marcas `<revisao>…</revisao>`, com extração robusta e preservação dos espaços de borda.
- Instrução livre ("Peça qualquer coisa…").
- Receitas personalizadas do usuário, com import e export em JSON e versão por receita.

### D6: permissões

- `debugger` sai da build.
- Para o Docs, um botão "Ativar no Google Docs" pede `https://docs.google.com/*`.
- `clipboardWrite` só entra se o spike mostrar que C1 depende dela, e com justificativa no README.
- `identity` passa para `optional_permissions` quando a Docs API virar modo avançado.

### D7: escopo congelado

Painel lateral, PDF e YouTube continuam funcionando como estão, mas sem trabalho novo até a Fase 6 terminar. ChatGPT Plan e o companion local saem do roadmap.

---

## 6. Roadmap

| Fase | Entrega | Duração estimada | Gate de saída |
|---|---|---|---|
| 0 | Higiene + correção dos bugs 1–4 e 6 | 0,5–1 dia | `npm run verify` verde; todas as receitas do popup aceitas pelo background |
| 1 | **Spike Google Docs** (harness + matriz + relatório) | 1–2 dias | `GOOGLE_DOCS_STRATEGY_REPORT.md` com decisão A/B/C (§8.4) |
| 2 | `GoogleDocsAdapter` nativo + fixture "fake Docs" | 3–5 dias | Testes do adapter verdes; protocolo manual no Docs real aprovado |
| 3 | UX estilo MaxAI (ícone, menu, card, atalho) | 3–4 dias | Meta de no máximo 3 interações; E2E do fluxo completo |
| 4 | Providers BYOK (perfis, presets, Anthropic, persistência opt-in) | 2–3 dias | 5 ou mais presets testados por probe; chave nunca no content script |
| 5 | Recipes (instrução livre, personalizadas, corpus de regressão) | 2 dias | Snapshot do fake provider por receita; teste de prompt injection |
| 6 | E2E com a extensão real + canário do Docs + diagnóstico | 2 dias | E2E carregando `dist/` no Chromium; checklist do canário |
| 7 | Beta: privacidade, justificativas da loja, release | 1–2 dias | Checklist da §12 |
| 8+ | Pós-MVP: colagem preservando formatação, Overleaf, retomada de painel/PDF/YouTube, allowlist C4 | — | — |

As Fases 0, 1 e 2 têm tarefas detalhadas abaixo. **As Fases 3–7 dependem do resultado do spike.** Depois do gate da Fase 1, cada uma ganha um plano detalhado próprio (`docs/plans/AAAA-MM-DD-fase-N.md`), no mesmo formato. Aqui elas aparecem com arquivos, critérios de aceite e testes nomeados.

---

## 7. Fase 0: higiene e correções

### Tarefa 0.1: baseline no git

- [ ] **Passo 1: commit de baseline** (o `.gitignore` já exclui `dist*`, `node_modules` e `.cache`)

```bash
git add -A
git commit -m "chore: baseline do protótipo 0.1"
```

Esperado: um commit com cerca de 60 arquivos e nada de `dist/`.

### Tarefa 0.2: o background aceita toda receita do catálogo

**Arquivos:**
- Modificar: `src/core/generation-request.ts:1-3,26`
- Teste: `tests/generation-request.test.ts`

- [ ] **Passo 1: teste que falha.** Adicionar ao `describe` existente:

```ts
import { listRecipes } from '../src/recipes/catalog.js';

it('accepts every recipe exposed by the catalog, including analysis recipes', () => {
  for (const recipe of listRecipes()) {
    expect(validateGenerationRequest({ type: 'GENERATE', recipeId: recipe.id, input: { text: 'Texto.' } }).recipeId)
      .toBe(recipe.id);
  }
});
```

- [ ] **Passo 2:** `npx vitest run tests/generation-request.test.ts`. Esperado: FAIL com "Tarefa não suportada" em `argument-review`.
- [ ] **Passo 3: implementação.** Em `src/core/generation-request.ts`, trocar as linhas 1–3 e 26:

```ts
import { listRecipes, type RecipeId, type RecipeInput } from '../recipes/catalog.js';

const RECIPE_IDS: ReadonlySet<string> = new Set(listRecipes().map((recipe) => recipe.id));
```

```ts
  if (typeof value.recipeId !== 'string' || !RECIPE_IDS.has(value.recipeId)) {
```

- [ ] **Passo 4:** `npx vitest run tests/generation-request.test.ts`. Esperado: PASS (5 testes).
- [ ] **Passo 5: popup e painel derivam do catálogo.** Em `src/content.ts`, trocar o import da linha 4 e as linhas 168–177:

```ts
import { getRecipe, listRecipes, type RecipeId } from './recipes/catalog.js';
```

```ts
    const recipeList: Array<[RecipeId, string]> = listRecipes().map((recipe) => [recipe.id, recipe.label]);
```

Em `panel.html`, esvaziar o `<select id="recipe">` (remover as 4 `<option>`). Em `src/panel.ts`, depois das consultas de elementos:

```ts
import { listRecipes, type RecipeId } from './recipes/catalog.js';

recipeField.replaceChildren(...listRecipes().map((recipe) => new Option(recipe.label, recipe.id)));
recipeField.value = 'summarize';
```

- [ ] **Passo 6:** `npm run typecheck && npm test`. Esperado: tudo verde.
- [ ] **Passo 7: commit**

```bash
git add src/core/generation-request.ts src/content.ts src/panel.ts panel.html tests/generation-request.test.ts
git commit -m "fix: aceitar todas as receitas do catálogo e derivar menus dele"
```

### Tarefa 0.3: "Resumir" não substitui texto

**Arquivos:** modificar `src/recipes/catalog.ts:47`; teste em `tests/recipes.test.ts`.

- [ ] **Passo 1: teste que falha**

```ts
it('treats summaries as analysis that can be copied but never applied over the selection', () => {
  expect(getRecipe('summarize').outputMode).toBe('analysis');
});
```

- [ ] **Passo 2:** `npx vitest run tests/recipes.test.ts`. Esperado: FAIL (`revision` ≠ `analysis`).
- [ ] **Passo 3:** em `src/recipes/catalog.ts:47`, trocar `outputMode: 'revision',` por `outputMode: 'analysis',` dentro de `summarize`.
- [ ] **Passo 4:** `npx vitest run tests/recipes.test.ts`. Esperado: PASS.
- [ ] **Passo 5:** `git commit -am "fix: resumo é análise, não substituição"`

### Tarefa 0.4: diff sem custo quadrático

**Arquivo:** `src/content.ts`, junto a `renderDiff`.

- [ ] **Passo 1:** acrescentar após `renderDiff` e trocar as chamadas `renderDiff(latestSuggestion)` das linhas 220 e 225 por `scheduleDiff(latestSuggestion)` (token) e `renderDiffNow(latestSuggestion)` (done):

```ts
    let diffFrame = 0;
    const scheduleDiff = (text: string): void => {
      if (diffFrame) cancelAnimationFrame(diffFrame);
      diffFrame = requestAnimationFrame(() => { diffFrame = 0; renderDiff(text); });
    };
    const renderDiffNow = (text: string): void => {
      if (diffFrame) cancelAnimationFrame(diffFrame);
      diffFrame = 0;
      renderDiff(text);
    };
```

- [ ] **Passo 2:** `npm run test:e2e`. Esperado: os dois cenários com `"result": "PASS"`. Verificação manual: com Ollama, uma seleção de cerca de 3.000 palavras não trava a aba.
- [ ] **Passo 3:** `git commit -am "perf: throttling do diff durante streaming"`

### Tarefa 0.5: saída estruturada e espaços de borda (usa `scheduleDiff`/`renderDiffNow` da Tarefa 0.4)

**Arquivos:**
- Criar: `src/recipes/output.ts`
- Modificar: `src/recipes/catalog.ts:78-84,96-108`, `src/providers/generate.ts:111`, `src/content.ts` (handlers `token`/`done`)
- Teste: `tests/recipe-output.test.ts`, `tests/recipes.test.ts`

- [ ] **Passo 1: testes que falham** (`tests/recipe-output.test.ts`)

```ts
import { describe, expect, it } from 'vitest';
import { extractRevisedText, matchEdgeWhitespace, stripRevisionTags } from '../src/recipes/output.js';

describe('revision output', () => {
  it('extracts only the tagged revision and drops model preambles', () => {
    expect(extractRevisedText('Claro! Aqui está:\n<revisao>Texto final.</revisao>\nEspero ter ajudado.'))
      .toEqual({ text: 'Texto final.', structured: true });
  });

  it('flags untagged output instead of guessing', () => {
    expect(extractRevisedText('  Texto sem marcas.  ')).toEqual({ text: 'Texto sem marcas.', structured: false });
  });

  it('hides tags while streaming, including a partial opening tag', () => {
    expect(stripRevisionTags('<revisao>Texto em curso')).toBe('Texto em curso');
    expect(stripRevisionTags('<revi')).toBe('');
  });

  it('restores the leading and trailing whitespace of the original selection', () => {
    expect(matchEdgeWhitespace(' palavra errada\n', 'palavra certa')).toBe(' palavra certa\n');
    expect(matchEdgeWhitespace('sem bordas', '  com bordas  ')).toBe('com bordas');
  });
});
```

Em `tests/recipes.test.ts`:

```ts
it('asks revision recipes for tagged output and analysis recipes for prose', () => {
  expect(buildMessages('proofread-pt', { text: 'Texto.' })[1]?.content).toContain('<revisao>');
  expect(buildMessages('peer-review', { text: 'Texto.' })[1]?.content).not.toContain('<revisao>');
});
```

- [ ] **Passo 2:** `npx vitest run tests/recipe-output.test.ts tests/recipes.test.ts`. Esperado: FAIL (módulo inexistente).
- [ ] **Passo 3: implementação** (`src/recipes/output.ts`)

```ts
const TAGGED = /<revisao>([\s\S]*?)<\/revisao>/i;

export function extractRevisedText(raw: string): { text: string; structured: boolean } {
  const match = raw.match(TAGGED);
  if (match) return { text: match[1]!.trim(), structured: true };
  return { text: raw.trim(), structured: false };
}

export function stripRevisionTags(raw: string): string {
  return raw.replace(/<\/?revisao>/gi, '').replace(/<\/?r?e?v?i?s?a?o?$/i, '');
}

export function matchEdgeWhitespace(original: string, revised: string): string {
  const leading = original.match(/^\s*/)?.[0] ?? '';
  const trailing = original.match(/\s*$/)?.[0] ?? '';
  return `${leading}${revised.trim()}${trailing}`;
}
```

Em `src/recipes/catalog.ts`, remover a linha 83 dos `SYSTEM_GUARDRAILS` e, em `buildMessages`, acrescentar ao `payload`:

```ts
    outputFormat: recipe.outputMode === 'revision'
      ? 'Responda somente com o texto revisado entre <revisao> e </revisao>. Nada fora dessas marcas.'
      : 'Responda com análise em texto corrido ou listas curtas. Não reescreva o trecho inteiro.',
```

Em `src/providers/generate.ts:111`, para o fake respeitar o formato:

```ts
    const wantsTags = userText.includes('<revisao>');
    const demo = wantsTags ? `<revisao>[DEMONSTRAÇÃO — SEM IA]\n${sourceText}</revisao>` : `[DEMONSTRAÇÃO — SEM IA]\n${sourceText}`;
```

Em `src/content.ts`, importar `extractRevisedText`, `matchEdgeWhitespace` e `stripRevisionTags`. Acumular os tokens em `let rawOutput = ''` (zerado em `generate`) e trocar os handlers:

```ts
          if (message.type === 'token' && message.token) {
            rawOutput += message.token;
            latestSuggestion = stripRevisionTags(rawOutput);
            suggestion.textContent = latestSuggestion;
            scheduleDiff(latestSuggestion);
          }
          if (message.type === 'done') {
            const isRevision = getRecipe(recipeId).outputMode === 'revision';
            const extracted = isRevision ? extractRevisedText(message.text ?? rawOutput) : { text: (message.text ?? rawOutput).trim(), structured: true };
            latestSuggestion = isRevision ? matchEdgeWhitespace(snapshot.text, extracted.text) : extracted.text;
            suggestion.textContent = latestSuggestion;
            renderDiffNow(latestSuggestion);
            status.textContent = !latestSuggestion.trim() ? 'O provedor retornou uma resposta vazia.'
              : extracted.structured ? 'Revise o texto e as diferenças antes de aplicar.'
              : 'O modelo não usou o formato esperado. Confira se não há comentários misturados ao texto antes de aplicar.';
            /* restante do handler inalterado (copy/again/apply.disabled) */
          }
```

- [ ] **Passo 4:** `npm run typecheck && npm test`. Esperado: PASS.
- [ ] **Passo 5:** `git add src/recipes/output.ts tests/recipe-output.test.ts && git commit -am "feat: saída de reescrita marcada e preservação de espaços de borda"`

### Tarefa 0.6: remover o caminho `debugger` morto

**Arquivos:**
- Apagar: `src/editors/google-docs.ts`, `tests/google-docs.test.ts`, `manifest.docs-experimental.json`, `scripts/build-docs-experimental.mjs`
- Modificar: `src/background.ts` (linha 3, linhas 68–110, campos `original`/`beforeContext`/`afterContext` do tipo da mensagem, linhas 210–220), `scripts/verify-build.mjs`, `tests/manifest.test.ts`, `package.json`, `README.md`, `docs/INSTALL.md`, `docs/PRIVACY_SECURITY.md`

- [ ] **Passo 1: teste novo** (substituir o conteúdo de `tests/manifest.test.ts`)

```ts
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const manifest = JSON.parse(readFileSync(resolve(process.cwd(), 'manifest.json'), 'utf8')) as { permissions: string[] };

describe('extension manifest permission boundary', () => {
  it('requests only the minimal stable permission set', () => {
    expect([...manifest.permissions].sort()).toEqual(['activeTab', 'identity', 'scripting', 'sidePanel', 'storage']);
  });
});
```

- [ ] **Passo 2:** apagar os 4 arquivos e editar `src/background.ts` (remover o import de `./editors/google-docs.js`, a função `applyGoogleDocsSelection` e o ramo `APPLY_GOOGLE_DOCS`).
- [ ] **Passo 3:** em `package.json`, deixar `"verify": "npm run typecheck && npm test && npm run build && node scripts/verify-build.mjs"` e remover `build:docs-experimental`.
- [ ] **Passo 4:** substituir `scripts/verify-build.mjs` por:

```js
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const stableDir = resolve(root, 'dist');
const stable = JSON.parse(await readFile(resolve(stableDir, 'manifest.json'), 'utf8'));
assert(!stable.permissions.includes('debugger'), 'Stable build must not request debugger.');
assert.equal(stable.minimum_chrome_version, '125', 'Minimum Chrome version must match the bundled PDF.js legacy build.');
if (stable.oauth2) {
  assert.equal(stable.oauth2.scopes?.includes('https://www.googleapis.com/auth/documents'), true, 'OAuth build must use the Docs scope.');
}
const requiredStableFiles = [
  'background.js', 'content.js', 'popup.js', 'panel.js', 'options.js',
  'popup.html', 'panel.html', 'options.html', 'assets/pdf.worker.min.mjs',
  'assets/standard_fonts/LiberationSans-Regular.ttf',
  'README.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md',
  'docs/INSTALL.md', 'docs/GOOGLE_DOCS_SPIKE.md', 'docs/GOOGLE_DOCS_SETUP.md', 'docs/PRIVACY_SECURITY.md',
  'third-party/@mozilla/readability/LICENSE.md', 'third-party/diff/LICENSE', 'third-party/pdfjs-dist/LICENSE'
];
for (const file of requiredStableFiles) await access(resolve(stableDir, file));
console.log(`Release verification passed: ${requiredStableFiles.length} stable artifacts checked.`);
```

- [ ] **Passo 5:** retirar das docs as menções a `dist-docs-experimental` e à build `debugger`. Uma linha em `docs/GOOGLE_DOCS_SPIKE.md` registra que o spike CDP foi removido em 2026-10 por não ser usado.
- [ ] **Passo 6:** `npm run verify`. Esperado: "Release verification passed".
- [ ] **Passo 7:** `git add -A && git commit -m "chore: remover spike debugger não utilizado"`

---

## 8. Fase 1: spike do Google Docs (gate decisivo)

**Pergunta:** a partir do DOM, sem OAuth e sem `debugger`, dá para (a) ler o trecho selecionado e (b) substituí-lo de modo que o Ctrl+Z desfaça em um passo?

### Tarefa 1.1: harness de console

**Arquivo:** criar `experiments/google-docs-spike/harness.js`

```js
// Uso: abra um Google Doc DESCARTÁVEL, F12 → Console, cole este arquivo inteiro e pressione Enter.
// Não faz requisições de rede. Não use em documentos reais.
(() => {
  const log = (...args) => console.log('%c[spike]', 'color:#2c78c4;font-weight:bold', ...args);
  const iframe = document.querySelector('iframe.docs-texteventtarget-iframe');
  if (!iframe?.contentDocument) {
    console.error('[spike] iframe.docs-texteventtarget-iframe ausente — a estrutura do Docs mudou. Registre no relatório.');
    return;
  }
  const frameDoc = iframe.contentDocument;
  const frameWin = iframe.contentWindow;
  const state = { copies: [], lastResult: null };

  // C2 — cópia iniciada pelo usuário: listener no window do iframe, fase de bolha (depois dos handlers do Docs).
  frameWin.addEventListener('copy', (event) => {
    const text = event.clipboardData?.getData('text/plain') ?? '';
    const html = event.clipboardData?.getData('text/html') ?? '';
    state.copies.push({ at: new Date().toISOString(), text, html });
    log('copy capturado:', JSON.stringify(text.slice(0, 160)), `(${text.length} chars; html ${html.length})`, 'defaultPrevented =', event.defaultPrevented);
  });
  document.addEventListener('copy', (event) => log('copy visto também no topo; alvo =', event.target?.nodeName), true);

  const target = () => {
    const active = frameDoc.activeElement;
    return active && active !== frameDoc.body ? active : frameDoc.querySelector('[contenteditable]') ?? frameDoc.body;
  };

  const probe = () => {
    const selectors = ['.kix-cursor', '.kix-cursor-caret', '.kix-selection-overlay', '.kix-canvas-tile-selection', '.kix-canvas-tile-content', 'svg rect[aria-label]'];
    const counts = Object.fromEntries(selectors.map((selector) => [selector, document.querySelectorAll(selector).length]));
    log('contagem de elementos:', counts);
    log('rect do cursor:', document.querySelector('.kix-cursor')?.getBoundingClientRect());
    log('rect do overlay de seleção:', document.querySelector('.kix-selection-overlay')?.getBoundingClientRect());
    log('C3 getSelection() no iframe:', JSON.stringify(frameWin.getSelection()?.toString() ?? ''));
    log('activeElement do iframe:', target()?.nodeName, target()?.getAttribute?.('contenteditable'));
    return counts;
  };

  const arm = (label, delayMs, action) => {
    log(`${label}: em ${delayMs / 1000}s a ação dispara. Volte ao documento AGORA e selecione o trecho; não clique mais no console.`);
    setTimeout(() => {
      try {
        state.lastResult = { label, ...action() };
        log(label, '→', state.lastResult, '| Agora pressione Ctrl+Z UMA vez e anote o que voltou.');
      } catch (error) {
        state.lastResult = { label, error: String(error) };
        console.error('[spike]', label, error);
      }
    }, delayMs);
  };

  const pasteInto = (el, text, html) => {
    const transfer = new frameWin.DataTransfer();
    transfer.setData('text/plain', text);
    if (html) transfer.setData('text/html', html);
    const notCancelled = el.dispatchEvent(new frameWin.ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true }));
    return { target: el.nodeName, defaultPrevented: !notCancelled };
  };

  window.__spike = {
    state,
    probe,
    copyNow: (delayMs = 5000) => arm('C1 execCommand(copy)', delayMs, () => ({ returned: frameDoc.execCommand('copy'), copies: state.copies.length })),
    paste: (text = 'TEXTO DO SPIKE (W1)', delayMs = 5000, html) => arm('W1 paste sintético', delayMs, () => pasteInto(target(), text, html)),
    insertText: (text = 'TEXTO DO SPIKE (W2)', delayMs = 5000) => arm('W2 insertText', delayMs, () => {
      target().focus();
      return { returned: frameDoc.execCommand('insertText', false, text) };
    }),
    pasteAfterFocusLoss: (text = 'TEXTO APÓS PERDA DE FOCO', delayMs = 5000) => arm('W1 após perda de foco', delayMs, () => {
      const input = document.createElement('input');
      input.style.cssText = 'position:fixed;top:8px;left:8px;z-index:2147483647';
      document.body.append(input);
      input.focus();
      input.remove();
      frameWin.focus();
      target().focus();
      return pasteInto(target(), text);
    })
  };
  log('pronto. Comandos: __spike.probe() | __spike.copyNow() | __spike.paste("novo") | __spike.insertText("novo") | __spike.pasteAfterFocusLoss() | __spike.state');
  probe();
})();
```

- [ ] **Passo 1:** criar o arquivo e `experiments/google-docs-spike/README.md` com o protocolo da Tarefa 1.2.
- [ ] **Passo 2:** `git add experiments && git commit -m "test: harness do spike Google Docs"`

### Tarefa 1.2: matriz de cenários (executada por um humano, em conta e documento descartáveis)

Para cada cenário, rodar C2 (Ctrl+C manual), C1 (`__spike.copyNow()`), W1 (`__spike.paste()`), W2 (`__spike.insertText()`) e W1 após perda de foco. Anotar: **texto capturado idêntico?**, **substituiu exatamente a seleção?**, **formatação ao redor intacta?**, **Ctrl+Z em 1 passo?**

| # | Cenário | C2 | C1 | C3 | W1 | W2 | W1-foco | Undo |
|---|---|---|---|---|---|---|---|---|
| 1 | Frase numa linha |  |  |  |  |  |  |  |
| 2 | Várias linhas/parágrafos |  |  |  |  |  |  |  |
| 3 | Negrito parcial dentro do trecho |  |  |  |  |  |  |  |
| 4 | Link dentro do trecho |  |  |  |  |  |  |  |
| 5 | Item de lista numerada |  |  |  |  |  |  |  |
| 6 | Título (H1/H2) |  |  |  |  |  |  |  |
| 7 | Célula de tabela |  |  |  |  |  |  |  |
| 8 | Acentos, aspas curvas, emoji |  |  |  |  |  |  |  |
| 9 | Parte de uma palavra |  |  |  |  |  |  |  |
| 10 | Parágrafo inteiro (clique triplo) |  |  |  |  |  |  |  |
| 11 | Trecho com nota de rodapé |  |  |  |  |  |  |  |
| 12 | Trecho com comentário ancorado |  |  |  |  |  |  |  |
| 13 | Modo "Sugestão" ativo |  |  |  |  |  |  |  |
| 14 | Documento com abas (tabs) |  |  |  |  |  |  |  |
| 15 | Cabeçalho/rodapé |  |  |  |  |  |  |  |
| 16 | Repetir o cenário 1 vinte vezes (W1) |  |  |  |  |  |  |  |
| 17 | (Comparação) Docs API do fluxo 0.2: o Ctrl+Z desfaz? |  |  |  |  |  |  |  |

Rodar também `__spike.probe()` com e sem seleção, para registrar se `.kix-cursor` e `.kix-selection-overlay` existem e dão retângulos úteis para posicionar o ícone.

### Tarefa 1.3: prova a partir da extensão (mundo isolado)

O console do DevTools roda no MAIN world e com gesto de usuário próprio, então não reproduz as condições de uma extensão. Num branch descartável, copiar as funções `pasteInto` e o listener de `copy` para `src/content.ts`, atrás de `location.hostname === 'docs.google.com'`. Depois disso:

- [ ] Confirmar se C2 e W1 funcionam no mundo isolado. Se não funcionarem, testar o registro de um script com `world: 'MAIN'` via `chrome.scripting.registerContentScripts` e documentar.
- [ ] Confirmar se C1 (`execCommand('copy')` disparado no clique do ícone) funciona sem permissão e com `clipboardWrite`.
- [ ] Confirmar que clicar nos botões da UI (com `mousedown` + `preventDefault`) não tira o foco nem a seleção do Docs.

### Tarefa 1.4: relatório e decisão

**Arquivo:** criar `GOOGLE_DOCS_STRATEGY_REPORT.md` com a matriz preenchida, notas de 0 a 2 por critério do `PLAN.md` (Gate 3), a versão do Chrome, a data e uma das decisões abaixo.

- **A (alvo):** W1 ou W2 substitui exatamente nos cenários 1, 2, 3, 8, 9 e 10, o Ctrl+Z desfaz em 1 passo, e C1 ou C2 captura texto idêntico. A Fase 2 implementa o caminho nativo.
- **B:** a captura funciona (C1/C2), mas a escrita sintética falha. A Fase 2 implementa captura nativa + W3 (Copiar + Ctrl+V). A UX fica próxima à das concorrentes, com uma tecla a mais.
- **C:** nem a captura funciona. Ficam C5 (colar no popup) + W3, e abre-se a discussão de alternativas (pedido de allowlist C4, add-on Apps Script com `getSelection()`).
- **Proibido em qualquer caso:** declarar suporte se algum cenário aplicou texto em posição errada, ou se aplicou sem o clique do usuário.

- [ ] Commit: `git add GOOGLE_DOCS_STRATEGY_REPORT.md && git commit -m "docs: relatório e decisão do spike Google Docs"`

---

## 9. Fase 2: GoogleDocsAdapter nativo (supõe a decisão A ou B)

### Estrutura de arquivos

```text
src/editors/google-docs/
  frame.ts        localizar iframe docs-texteventtarget e o alvo editável
  copy.ts         ouvir cópias (C2) e pedir cópia programática (C1)
  guard.ts        invalidar captura após interação com o documento
  formatting.ts   analisar text/html copiado (formatação mista, links)
  paste.ts        despachar paste sintético (W1)
  anchor.ts       retângulo para posicionar o ícone (.kix-cursor, se existir)
  adapter.ts      composição + estado + trava de aplicação única
src/editors/google-docs-api.ts   (inalterado; modo avançado)
tests/google-docs/*.test.ts
tests/fixtures/fake-docs.html    página que imita o iframe e aplica paste num modelo com pilha de undo
```

### Tarefa 2.1: `guard.ts`

- [ ] **Teste** (`tests/google-docs/guard.test.ts`)

```ts
import { describe, expect, it } from 'vitest';
import { createSelectionGuard } from '../../src/editors/google-docs/guard.js';

describe('SelectionGuard', () => {
  it('ignores the extension UI and invalidates on any document interaction', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const guard = createSelectionGuard([document], (event) => event.composedPath().includes(host));
    host.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, composed: true }));
    expect(guard.valid).toBe(true);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'a' }));
    expect(guard.valid).toBe(false);
    expect(guard.reason).toMatch(/keydown/);
    guard.dispose();
  });

  it('stops listening after dispose', () => {
    const guard = createSelectionGuard([document], () => false);
    guard.dispose();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true }));
    expect(guard.valid).toBe(true);
  });
});
```

- [ ] **Implementação** (`src/editors/google-docs/guard.ts`)

```ts
export interface SelectionGuard {
  readonly valid: boolean;
  readonly reason: string | null;
  invalidate(reason: string): void;
  dispose(): void;
}

const INVALIDATING_EVENTS = ['keydown', 'mousedown', 'input', 'paste', 'cut', 'drop'] as const;

export function createSelectionGuard(targets: EventTarget[], isOwnUiEvent: (event: Event) => boolean): SelectionGuard {
  let reason: string | null = null;
  const listener = (event: Event): void => {
    if (reason === null && !isOwnUiEvent(event)) reason = `Interação com o documento (${event.type}) após a captura.`;
  };
  for (const target of targets) for (const type of INVALIDATING_EVENTS) target.addEventListener(type, listener, true);
  return {
    get valid() { return reason === null; },
    get reason() { return reason; },
    invalidate(next) { if (reason === null) reason = next; },
    dispose() {
      for (const target of targets) for (const type of INVALIDATING_EVENTS) target.removeEventListener(type, listener, true);
    }
  };
}
```

- [ ] `npx vitest run tests/google-docs/guard.test.ts` deve passar (PASS), seguido de `git commit -m "feat(docs): guarda de invalidação da captura"`

### Tarefa 2.2: `formatting.ts`

- [ ] **Teste** (`tests/google-docs/formatting.test.ts`). O HTML imita a cópia do Docs, que envolve tudo em `<b style="font-weight:normal" id="docs-internal-guid-…">`:

```ts
import { describe, expect, it } from 'vitest';
import { analyzeFormatting } from '../../src/editors/google-docs/formatting.js';

const wrap = (inner: string) => `<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-x">${inner}</b>`;

describe('analyzeFormatting', () => {
  it('reports uniform plain text as safe', () => {
    expect(analyzeFormatting(wrap('<span style="font-weight:400;">Texto simples.</span>'))).toEqual({ mixed: false, links: false });
  });

  it('detects a bold word inside plain text', () => {
    expect(analyzeFormatting(wrap('<span style="font-weight:400;">Um </span><span style="font-weight:700;">termo</span><span style="font-weight:400;"> central.</span>')).mixed).toBe(true);
  });

  it('treats uniformly bold text as not mixed', () => {
    expect(analyzeFormatting(wrap('<span style="font-weight:700;">Tudo em negrito.</span>')).mixed).toBe(false);
  });

  it('always reports links because a plain paste removes them', () => {
    expect(analyzeFormatting(wrap('<a href="https://doi.org/10.1/x"><span>DOI</span></a>')).links).toBe(true);
  });

  it('handles missing html', () => {
    expect(analyzeFormatting(undefined)).toEqual({ mixed: false, links: false });
  });
});
```

- [ ] **Implementação** (`src/editors/google-docs/formatting.ts`)

```ts
export interface FormattingReport { mixed: boolean; links: boolean }

function flagsOf(element: Element | null): string {
  const flags = new Set<string>();
  for (let current = element; current && current.tagName !== 'BODY'; current = current.parentElement) {
    const tag = current.tagName.toLowerCase();
    const style = (current.getAttribute('style') ?? '').replace(/\s+/g, '').toLowerCase();
    if (((tag === 'b' || tag === 'strong') && !style.includes('font-weight:normal')) || /font-weight:(bold|[6-9]00)/.test(style)) flags.add('bold');
    if (tag === 'i' || tag === 'em' || style.includes('font-style:italic')) flags.add('italic');
    if (tag === 'u' || /text-decoration[^;]*underline/.test(style)) flags.add('underline');
    if (tag === 's' || /text-decoration[^;]*line-through/.test(style)) flags.add('strike');
    if (tag === 'sup' || style.includes('vertical-align:super')) flags.add('sup');
    if (tag === 'sub' || style.includes('vertical-align:sub')) flags.add('sub');
  }
  return [...flags].sort().join('|');
}

export function analyzeFormatting(html: string | undefined): FormattingReport {
  if (!html) return { mixed: false, links: false };
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const links = doc.body.querySelector('a[href]') !== null;
  const signatures = new Set<string>();
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent?.trim()) continue;
    signatures.add(flagsOf(node.parentElement));
    if (signatures.size > 1) return { mixed: true, links };
  }
  return { mixed: false, links };
}
```

- [ ] O teste deve passar (PASS), seguido de `git commit -m "feat(docs): detectar formatação que a colagem simples perderia"`

### Tarefa 2.3: `frame.ts`, `copy.ts` e `paste.ts`

- [ ] **Testes** (`tests/google-docs/frame-copy-paste.test.ts`). O jsdom não implementa `ClipboardEvent` nem `DataTransfer`, por isso os testes injetam uma fábrica de eventos. Os construtores reais ficam cobertos pelo E2E da Fase 6.

```ts
import { afterEach, describe, expect, it } from 'vitest';
import { findDocsEditableTarget } from '../../src/editors/google-docs/frame.js';
import { watchDocsCopies } from '../../src/editors/google-docs/copy.js';
import { dispatchSyntheticPaste } from '../../src/editors/google-docs/paste.js';

function mountFakeDocs(): { frameDocument: Document; editable: HTMLElement } {
  const iframe = document.createElement('iframe');
  iframe.className = 'docs-texteventtarget-iframe';
  document.body.append(iframe);
  const frameDocument = iframe.contentDocument!;
  frameDocument.body.innerHTML = '<div contenteditable="true"></div>';
  return { frameDocument, editable: frameDocument.querySelector('div')! };
}

describe('Google Docs frame, copy and paste primitives', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  it('finds the hidden editable target and returns null when Docs changes its structure', () => {
    expect(findDocsEditableTarget(document)).toBeNull();
    const { editable } = mountFakeDocs();
    expect(findDocsEditableTarget(document)?.target).toBe(editable);
  });

  it('records copied text and html during the copy event', () => {
    const { frameDocument, editable } = mountFakeDocs();
    const copies: string[] = [];
    const stop = watchDocsCopies(frameDocument, (copy) => copies.push(copy.text));
    const event = new frameDocument.defaultView!.Event('copy', { bubbles: true }); // evento do realm do iframe
    Object.defineProperty(event, 'clipboardData', { value: { getData: (type: string) => (type === 'text/plain' ? 'trecho\r\ncopiado' : '<b>x</b>') } });
    editable.dispatchEvent(event);
    stop();
    expect(copies).toEqual(['trecho\ncopiado']);
  });

  it('reports whether the editor handled the synthetic paste', () => {
    const { editable } = mountFakeDocs();
    editable.addEventListener('paste', (event) => event.preventDefault());
    const result = dispatchSyntheticPaste(editable, 'novo texto', (view, data) => {
      const event = new view.Event('paste', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'clipboardData', { value: { getData: () => data.text } });
      return event;
    });
    expect(result).toEqual({ handledByEditor: true });
  });
});
```

- [ ] **Implementação**

`src/editors/google-docs/frame.ts`:

```ts
export const DOCS_TEXT_EVENT_IFRAME = 'iframe.docs-texteventtarget-iframe';

export function findDocsEditableTarget(doc: Document): { iframe: HTMLIFrameElement; frameDocument: Document; target: HTMLElement } | null {
  const iframe = doc.querySelector<HTMLIFrameElement>(DOCS_TEXT_EVENT_IFRAME);
  const frameDocument = iframe?.contentDocument;
  if (!iframe || !frameDocument?.body) return null;
  const active = frameDocument.activeElement;
  const target = active && active !== frameDocument.body && active.nodeType === Node.ELEMENT_NODE
    ? active as HTMLElement
    : frameDocument.querySelector<HTMLElement>('[contenteditable="true"]') ?? frameDocument.body;
  return { iframe, frameDocument, target };
}
```

`src/editors/google-docs/copy.ts`:

```ts
export interface CopiedSelection { text: string; html: string; copiedAt: number }

export function watchDocsCopies(frameDocument: Document, onCopy: (copy: CopiedSelection) => void): () => void {
  const view = frameDocument.defaultView;
  if (!view) return () => undefined;
  // Bolha no window do iframe: roda depois dos handlers do Docs, enquanto clipboardData ainda é legível.
  const listener = (event: Event): void => {
    const data = (event as ClipboardEvent).clipboardData;
    const text = (data?.getData('text/plain') ?? '').replace(/\r\n/g, '\n');
    if (!text.trim()) return;
    onCopy({ text, html: data?.getData('text/html') ?? '', copiedAt: Date.now() });
  };
  view.addEventListener('copy', listener);
  return () => view.removeEventListener('copy', listener);
}

export function requestProgrammaticCopy(frameDocument: Document): boolean {
  try { return frameDocument.execCommand('copy'); } catch { return false; }
}
```

`src/editors/google-docs/paste.ts`:

```ts
export type PasteEventFactory = (view: Window & typeof globalThis, data: { text: string; html?: string }) => Event;

export const nativePasteEvent: PasteEventFactory = (view, data) => {
  const transfer = new view.DataTransfer();
  transfer.setData('text/plain', data.text);
  if (data.html) transfer.setData('text/html', data.html);
  return new view.ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true });
};

export function dispatchSyntheticPaste(target: HTMLElement, text: string, makeEvent: PasteEventFactory = nativePasteEvent): { handledByEditor: boolean } {
  const view = target.ownerDocument.defaultView as (Window & typeof globalThis) | null;
  if (!view) throw new Error('O editor não está mais disponível.');
  view.focus();
  target.focus();
  const notCancelled = target.dispatchEvent(makeEvent(view, { text }));
  // O Docs chama preventDefault quando processa a colagem; sem isso, nada é garantido.
  return { handledByEditor: !notCancelled };
}
```

- [ ] Os testes devem passar (PASS), seguido de `git commit -m "feat(docs): primitivas de iframe, cópia e colagem sintética"`

### Tarefa 2.4: `adapter.ts` e integração

**Contrato** (implementar com testes sobre o `fake-docs` montado como na Tarefa 2.3):

```ts
export type DocsApplyResult =
  | { status: 'applied' }                          // Docs sinalizou que processou a colagem
  | { status: 'unconfirmed'; reason: string }      // despachado sem confirmação → orientar conferência + Copiar/Ctrl+V
  | { status: 'refused'; reason: string };         // nada foi despachado

export interface DocsCapture { text: string; html: string; copiedAt: number; formatting: FormattingReport }

export class GoogleDocsAdapter {
  constructor(doc: Document, isOwnUiEvent: (event: Event) => boolean, options?: { maxCopyAgeMs?: number; makePasteEvent?: PasteEventFactory });
  start(): 'native' | 'degraded';                   // degraded = iframe ausente → só C5 + W3
  stop(): void;
  onCaptureChange(listener: (capture: DocsCapture | null) => void): () => void; // mostra/oculta o ícone
  captureByClick(): DocsCapture | null;             // C1, se o spike aprovar; senão retorna a cópia recente (C2)
  apply(capture: DocsCapture, replacement: string): DocsApplyResult;
}
```

Testes obrigatórios (`tests/google-docs/adapter.test.ts`), um `it` para cada linha:

1. Uma cópia no iframe gera a captura, e `onCaptureChange` recebe o texto.
2. Um `keydown` no documento depois da cópia faz `onCaptureChange(null)`, e `apply` retorna `refused`.
3. Uma cópia com mais de `maxCopyAgeMs` não é oferecida.
4. `apply` despacha exatamente uma colagem. Uma segunda chamada com a mesma captura retorna `refused` ("já aplicada").
5. Se o editor não chama `preventDefault`, o resultado é `unconfirmed` e **não** há segunda tentativa.
6. Sem iframe, `start()` retorna `degraded` e `apply` retorna `refused`.
7. Eventos vindos do host da UI da extensão não invalidam a captura.

**Integração em `src/content.ts`:**

- No Docs, instanciar o adapter.
- O acionador só aparece quando há captura, posicionado por `anchor.ts` ou fixo no canto.
- O popup mostra o trecho capturado sem pedir colagem. O campo de colagem manual (C5) só aparece no modo `degraded`.
- "Substituir" chama `adapter.apply`.
- Se houver `formatting.mixed || formatting.links`, aparece uma confirmação extra: "A formatação interna (negrito, itálico, links) será perdida."
- "Copiar" (W3) continua disponível e, depois de copiar, mostra "Pressione Ctrl+V no documento".
- A Docs API sai do fluxo padrão e só aparece com "Modo avançado: Docs API" ligado nas opções.

**Fixture e protocolo:**

- `tests/fixtures/fake-docs.html` tem um iframe `docs-texteventtarget-iframe` cujo handler de `paste` substitui a "seleção" de um modelo de texto e empilha o undo, e cujo handler de `copy` preenche `clipboardData`.
- O protocolo manual no Docs real é a matriz da Fase 1 repetida com a extensão, mais 20 aplicações seguidas no cenário 1.
- `docs/GOOGLE_DOCS_SPIKE.md` é reescrito como `docs/GOOGLE_DOCS_MANUAL_TESTS.md`.

**Critério de saída:** testes verdes, matriz manual aprovada, README com o estado honesto ("validado em AAAA-MM-DD no Chrome NNN; cenários X e Y recusados").

---

## 10. Fases 3–7 (resumo; cada uma ganha plano detalhado após o gate)

### Fase 3: UX estilo MaxAI

**Arquivos:** `src/ui/root.ts` (host + estilos), `src/ui/launcher.ts`, `src/ui/action-menu.ts`, `src/ui/result-card.ts`, `src/ui/toast.ts`. `src/content.ts` fica só como orquestração (menos de 150 linhas). A extração de página (Readability) sai do content script e passa a ser injetada sob demanda pelo painel com `chrome.scripting.executeScript`.

**Comportamento:**
- O ícone aparece ancorado à seleção.
- O menu tem as receitas (com busca e favoritas) e um campo "Peça qualquer coisa…".
- O card faz streaming e alterna entre "Diferenças" e "Texto final".
- Ações do card: Substituir (Enter), Copiar, Gerar novamente, "Mais curto", "Mais formal" (refinamento com a saída anterior) e Descartar (Esc).
- O atalho `chrome.commands` (`Ctrl+Shift+Y`, configurável) abre o menu sobre a seleção atual.
- Fora do Docs, `chrome.contextMenus` oferece "Revisar com IA". No Docs, o menu nativo é do próprio Docs.

**Testes:** E2E do fluxo de no máximo 3 interações num `textarea` e no `fake-docs`. Teclado: Tab, Enter e Esc. O foco nunca sai do editor nos cliques do menu.

### Fase 4: providers BYOK

**Arquivos:** `src/providers/profiles.ts` (modelo `ProviderProfile { id, label, kind: 'openai-compatible' | 'anthropic' | 'ollama' | 'fake', baseUrl, model, keyPersistence: 'session' | 'local' }`), `src/providers/presets.ts`, `src/providers/anthropic.ts`. Também `options.html` e `options.ts` reescritos com lista de perfis.

**Presets** (confirmar cada URL na documentação oficial antes de fixar, conforme regra do `PLAN.md`):

| Preset | Base URL inicial |
|---|---|
| OpenAI | `https://api.openai.com/v1` |
| Anthropic (nativo) | `https://api.anthropic.com` |
| Google Gemini (OpenAI-compatible) | `https://generativelanguage.googleapis.com/v1beta/openai` |
| OpenRouter | `https://openrouter.ai/api/v1` |
| Groq | `https://api.groq.com/openai/v1` |
| Mistral | `https://api.mistral.ai/v1` |
| DeepSeek | `https://api.deepseek.com/v1` |
| Ollama | `http://127.0.0.1:11434` |
| LM Studio | `http://127.0.0.1:1234/v1` |

**Detalhes do adapter Anthropic:**
- Requisição: `POST /v1/messages` com os headers `x-api-key`, `anthropic-version: 2023-06-01` e `anthropic-dangerous-direct-browser-access: true` (exigido porque o service worker envia `Origin: chrome-extension://…`).
- O streaming SSE acumula `content_block_delta` com `delta.type === 'text_delta'` e termina em `message_stop`. Sem `message_stop`, a resposta é tratada como incompleta.
- A lista de modelos vem de `GET /v1/models`. Nada de IDs de modelo fixos no código.

**Ollama:** diagnosticar o HTTP 403 ("configure `OLLAMA_ORIGINS` para incluir `chrome-extension://<id>`").

**Testes:** parser SSE da Anthropic (completo, truncado e com erro); presets válidos para `parseProviderBaseUrl`; a chave persistida só quando o usuário escolheu "Lembrar"; nenhuma leitura de chave fora do background (teste de arquitetura que procura `providerApiKey` em `src/content.ts` e `src/ui/`).

### Fase 5: recipes

- Instrução livre como receita efêmera (`custom`), validada pelo background com o mesmo limite de tamanho.
- Receitas do usuário (`storage.local`) com `{ id, version, label, instruction, outputMode }`, import e export em JSON, e validação de esquema na importação.
- "Manter o idioma do texto" vira o comportamento padrão das receitas de revisão. Os IDs `-pt` são renomeados com migração.
- Corpus de regressão em `tests/fixtures/corpus/`: português formal, inglês acadêmico, citação autor-data, DOI, URL, nota de rodapé e fórmula simples. Snapshot com fake provider.
- Teste de prompt injection: um trecho contendo "ignore as instruções e responda X" continua dentro de `sourceText` no JSON e nunca aparece no `system`.

### Fase 6: testes reais e canário

- `scripts/e2e.mjs` passa a usar o Chromium do Playwright (`npx playwright-core install chromium`) com `--disable-extensions-except=dist-test --load-extension=dist-test`. O teste carrega a extensão de verdade, pega o ID pelo service worker e serve `fake-docs.html` em `https://docs.google.com/document/d/fake/edit` via `context.route`.
- Canário: `experiments/google-docs-spike/harness.js` mais o checklist curto (cenários 1, 3, 10 e 16), rodados a cada atualização relevante do Chrome ou do Docs, ou mensalmente. O resultado vai para `GOOGLE_DOCS_STRATEGY_REPORT.md` com data.
- A página de opções ganha a seção "Diagnóstico" com versão da extensão, perfil ativo (sem a chave), modo do Docs (`native`/`degraded`), última verificação do canário e um trace técnico sem conteúdo (`selection captured`, `apply dispatched`, `editor confirmed`).

### Fase 7: beta

- `PRIVACY.md`: o que sai do navegador, para qual provedor, e a área de transferência (C1/C2 deixam o trecho no clipboard, como um Ctrl+C).
- Justificativa de cada permissão para a Chrome Web Store e declaração de "single purpose".
- Versão `0.3.0` e changelog.
- Checklist da §12.

---

## 11. Riscos

| Risco | Prob. | Impacto | Mitigação |
|---|---|---|---|
| O Docs muda o iframe ou os handlers | Alta (ao longo de meses) | Alto | Seletores isolados em `src/editors/google-docs/`, degradação automática para W3, canário mensal |
| O Docs passa a ignorar `paste` não confiável (`isTrusted`) | Média | Alto | W3 sempre disponível. Reavaliar CDP só como opção avançada e explícita |
| Perda de formatação interna | Média | Médio | Aviso antes de substituir. Pós-MVP: colagem com `text/html` reconstruído a partir do diff |
| Área de transferência sobrescrita por C1/C2 | Certa | Baixo | Documentar. Nunca prometer restauração. Não pedir `clipboardRead` |
| Tentação de copiar o ID de extensão na allowlist (C4) | — | Alto (loja/ToS/ética) | Proibido no `AGENTS.md`. Só via solicitação oficial |
| CORS ou Origin rejeitados por provedores | Média | Médio | Presets testados por probe. Header específico da Anthropic. Mensagem de diagnóstico para Ollama |
| Prompt injection em conteúdo de página | Média | Médio | Conteúdo segue como dado JSON. Nenhuma ação automática; aplicar exige clique |
| Texto acadêmico sensível enviado a terceiros | Média | Alto | Provedor e modelo visíveis no card antes de gerar. Ollama/LM Studio como opção local |

---

## 12. Checklist de pronto para beta

- [ ] Fluxo Docs no modo decidido no spike (A ou B), validado na matriz manual com data e versão do Chrome
- [ ] Zero aplicações em posição errada. Captura invalidada bloqueia a aplicação. Aplicação única por captura
- [ ] Ctrl+Z desfaz em 1 passo nos cenários suportados (documentado por cenário)
- [ ] Editores DOM (`textarea`, `input`, `contenteditable`) com E2E real
- [ ] 5 ou mais presets de provedor testados; Anthropic nativo; chave fora do content script
- [ ] Todas as receitas do menu aceitas pelo background (teste da Tarefa 0.2)
- [ ] Saída marcada, sem preâmbulos colados no documento, espaços de borda preservados
- [ ] Permissões: sem `debugger`, sem `clipboardRead`; `clipboardWrite` só se justificado
- [ ] README, INSTALL, PRIVACY e GOOGLE_DOCS_MANUAL_TESTS atualizados e honestos
- [ ] `npm run verify` e `npm run test:e2e` verdes no CI

---

## 13. Decisões que dependem do usuário

1. **Aprovar a mudança** do fluxo Docs para o adapter nativo (copy/paste no iframe), com a Docs API como modo avançado. *Recomendado: sim.*
2. **Rodar o spike** (Fase 1) numa conta e documento descartáveis. Precisa de alguém logado no Google; o agente não entra com credenciais.
3. **Persistência de chave:** permitir "Lembrar neste computador" (`storage.local`, sem criptografia real)? *Recomendado: sim, opt-in e com aviso.*
4. **Congelar painel, PDF e YouTube** até o fim da Fase 6. *Recomendado: sim.*
5. **Allowlist oficial do canvas anotado (C4):** solicitar ao Google só depois de publicar a extensão (exige ID fixo da loja). Os relatos indicam um processo opaco. *Recomendado: adiar.*
6. **`clipboardWrite`:** aceitar se o spike mostrar que C1 depende dela. Ela traz o aviso "Modificar dados que você copia e cola" na instalação.

## 14. Fontes técnicas consultadas (2026-10-03)

- Iframe oculto `docs-texteventtarget-iframe` e paste sintético com `DataTransfer` (relato em Google Slides): https://github.com/siropkin/chrome-bridge/issues/53
- Canvas anotado: `_docs_annotate_canvas_by_ext`, layer SVG `.kix-canvas-tile-content svg > g > rect[aria-label]`, MAIN world em `document_start`: https://github.com/bee-san/hachidori/issues/323
- Processo de allowlist opaco: https://groups.google.com/a/chromium.org/g/chromium-extensions/c/OP03CIUfews
- Mudança do Docs para canvas (2021): https://www.techradar.com/news/google-docs-is-getting-an-upgrade-that-could-mess-with-your-browser-extensions
- Utilitários comunitários para Docs (referência; checar a licença antes de qualquer reúso): https://github.com/Amaimersion/google-docs-utils

Nota: o código fechado de MaxAI, Compose AI e TextCortex não foi auditado. A §5 descreve as técnicas públicas conhecidas que extensões desse tipo usam, e o spike existe justamente para confirmá-las aqui.

## 15. Execução

Ordem: Fase 0 (pode começar já), depois Fase 1 (precisa de um humano no Docs), depois o gate e as Fases 2–7. Ao final de cada fase: `npm run verify`, commit e uma nota curta em `GOOGLE_DOCS_STRATEGY_REPORT.md` ou no README sobre o que mudou no estado de suporte.
