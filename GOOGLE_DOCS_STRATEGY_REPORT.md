# Google Docs: relatório de estratégia (spike de 2026-10-03)

**Decisão: A (caminho nativo).** A extensão lê a seleção e substitui o trecho pelo próprio editor do Docs, sem OAuth, sem `debugger` e sem usar a área de transferência. A Google Docs API continua disponível só como modo avançado opcional.

## Ambiente do teste

- Documento real e descartável (`docs.google.com/document/d/1Ex5…/edit`), editado anonimamente por link de edição.
- Navegador integrado do Claude Desktop (Chromium). O código foi injetado no mundo principal da página pelo DevTools Protocol. As seleções foram feitas com mouse e teclado reais (arrastar, clique duplo, setas).
- O mesmo mecanismo rodando do **mundo isolado** de um content script foi validado pelo E2E (`npm run test:e2e`), com a extensão real carregada no Chromium do Playwright, sobre uma simulação do Docs calibrada por este spike.

## Estrutura observada

- Existe `iframe.docs-texteventtarget-iframe` (mesma origem). Dentro dele há um `div[contenteditable=true][role=textbox][aria-label="Conteúdo do documento"]`, que é o `activeElement` enquanto o documento tem foco.
- O texto é desenhado em `<canvas>`. O canvas anotado (`svg rect[aria-label]`) não está ativo, e `getSelection()` no iframe devolve só `" "`.
- `.kix-cursor-caret` tem retângulo útil com o cursor recolhido. Durante uma seleção, não há retângulo para a seleção (`.kix-selection-overlay` está ausente). O ícone é ancorado na posição do `mouseup`.

## Resultados

| Id | Mecanismo | Resultado | Observações |
|---|---|---|---|
| C1 | `execCommand('copy')` no iframe | ❌ sem gesto do usuário | Retornou `false`. Descartado. |
| C2 | Ctrl+C do usuário + listener de `copy` | ⚠️ não verificável no harness | O Ctrl+C injetado por CDP não executa o comando de copiar. O listener está mantido como caminho extra. |
| **C1′** | **`ClipboardEvent('copy')` sintético com `DataTransfer` próprio** | **✅** | O Docs preenche `text/plain`, `text/html` e formatos internos (`application/x-vnd.google-docs-document-slice-clip+wrapped`). Não toca a área de transferência, não exige permissão e funciona em seleções para frente e para trás. |
| W1 | `ClipboardEvent('paste')` sintético só com `text/plain` | ⚠️ | Aplica, mas **descarta espaços nas bordas** ("comparação " virou "análise", grudando na palavra seguinte). |
| **W1′** | **`paste` sintético com `text/plain` + `text/html` (`<span style="white-space:pre-wrap">`, `<br>` entre linhas)** | **✅** | Preserva espaços. Herda a fonte do entorno (Times New Roman 12 continuou). `<br>` vira parágrafos sem parágrafo vazio; `<p>` criava parágrafos extras e foi descartado. |
| — | Sinal `preventDefault` do paste | ❌ não confiável | O Docs **não** chama `preventDefault` e processa a colagem de forma **assíncrona**. |
| — | Verificação pós-colagem | ✅ | Ler a seleção de novo (C1′) logo depois devolve `""` (seleção recolhida) quando a colagem foi aplicada. Se continuar igual ao trecho original até o tempo-limite, nada mudou. |
| — | Ctrl+Z | ✅ | Desfaz a substituição **em um passo** e restaura o trecho original **selecionado**. |
| — | Foco fora do documento (campo de texto do painel focado) | ✅ | A seleção do Docs persiste. Focar o iframe e colar funciona. |
| — | Clique num botão `position:fixed` em Shadow DOM com `mousedown.preventDefault()` | ✅ | A seleção e o foco do Docs se mantêm. |
| — | Guarda: tecla no documento depois da captura | ✅ | `ArrowRight` invalidou a captura; `apply` foi recusado e o documento não mudou. |
| — | Formatação: trecho com link | ✅ | `links: true, mixed: true`. O painel avisa que link e formatação interna serão perdidos. |
| — | Detecção automática da seleção no `mouseup` | ✅ | Arrastar com o mouse gerou a captura sem Ctrl+C e sem invalidação espúria. |

Nota de risco: na colagem com `text/html`, o Docs aplica o HTML. Um `<span>` sem estilo herdou a formatação do entorno no teste. Trechos com formatação interna recebem aviso antes da substituição.

## Notas (0 a 2) pelos critérios do PLAN.md

| Critério | C1′ + W1′ | Docs API (modo avançado) | CDP/debugger (removido) |
|---|---|---|---|
| Confiabilidade de captura | 2 | 1 (correspondência textual única) | 2 |
| Confiabilidade de substituição | 2 (com verificação) | 2 | 2 |
| Preservação de seleção | 2 | 0 | 1 |
| Preservação de formatação | 1 (perde formatação interna, com aviso) | 1 | 1 |
| Undo | 2 | 0 (edição remota) | 2 |
| Permissões | 2 (nenhuma extra) | 0 (OAuth `documents`) | 0 (`debugger`) |
| Estabilidade entre sessões | 1 (depende da classe do iframe) | 2 | 1 |
| Complexidade | 2 | 1 | 1 |
| Risco com atualização do Docs | 1 (canário + modo degradado) | 2 | 1 |

## Salvaguardas implementadas (`src/editors/google-docs/`)

1. A captura é invalidada por qualquer `keydown`, `mousedown`, `input`, `paste`, `cut` ou `drop` no documento que não venha da UI da extensão.
2. Antes de colar, a seleção é **relida ao vivo** e precisa ser idêntica ao trecho revisado.
3. Cada captura é aplicada no máximo uma vez. Não há fallback automático depois de uma possível mutação.
4. Depois da colagem, a verificação assíncrona produz um de dois resultados: `applied` (sucesso) ou `not-applied` (nada mudou; o painel oferece "Copiar" com o foco devolvido ao documento para Ctrl+V).
5. Sem o iframe de entrada, o adapter entra em modo `degraded`, não escreve e oferece colagem manual.

## Como repetir (canário)

`npm run canary:docs` e depois siga `docs/GOOGLE_DOCS_MANUAL_TESTS.md`. Rode a cada atualização relevante do Chrome ou do Docs, ou uma vez por mês, e registre o resultado abaixo.

| Data | Navegador | Resultado | Quem |
|---|---|---|---|
| 2026-10-03 | Chromium (navegador integrado do Claude Desktop) | Todos os itens ✅ acima | agente, com documento cedido pelo usuário |
