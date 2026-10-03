# Google Docs: testes manuais e canário

Use sempre um **documento descartável**. Os testes automatizados (`npm test`, `npm run test:e2e`) cobrem a lógica sobre uma simulação do Docs. Este roteiro confirma que o Docs real continua se comportando como a simulação supõe.

## A. Teste rápido com a extensão instalada (5 minutos)

1. Carregue `dist/` em `chrome://extensions` (Modo do desenvolvedor → Carregar sem compactação).
2. Configure um provedor nas opções. Para testar sem IA, use **Demonstração**.
3. Abra o documento (recarregue se ele já estava aberto antes da instalação). Não é preciso ativar o site.
4. Rode os cenários e marque cada um:

| # | Cenário | Esperado | OK? |
|---|---|---|---|
| 1 | Arrastar para selecionar uma frase | O botão **✦ Revisar com IA** aparece perto do ponteiro | |
| 2 | Clicar no botão → **Corrigir gramática** → **Substituir no Docs** | Só a frase é trocada; toast "Aplicado no Google Docs" | |
| 3 | Ctrl+Z uma vez | A frase original volta, selecionada | |
| 4 | Clique duplo numa palavra (inclui o espaço final) e substituir | A palavra seguinte não fica grudada | |
| 5 | Selecionar dois parágrafos e substituir | Continuam dois parágrafos, sem parágrafo vazio extra | |
| 6 | Gerar sugestão, apertar uma seta no documento e tentar substituir | Botão desabilitado e aviso "A seleção mudou"; documento intacto | |
| 7 | Trecho com link ou negrito parcial | Aviso de perda de formatação antes de substituir | |
| 8 | Digitar uma instrução livre no painel e substituir | Funciona (a seleção persiste com o foco no painel) | |
| 9 | Esc com o painel aberto | O painel fecha | |
| 10 | Sem seleção, pressionar Ctrl+Shift+Y (ou clicar em **Escrita IA**, se o botão fixo estiver ligado nas opções) | Abre o modo de colagem manual; ao selecionar texto no documento, o painel se preenche sozinho | |
| 11 | Copiar a sugestão | Mensagem pede Ctrl+V; o foco volta ao documento | |
| 12 | **Colar abaixo** | Original mantido; sugestão em nova linha logo abaixo; o resto do parágrafo segue em outra linha; Ctrl+Z desfaz | |

## B. Canário sem instalar a extensão (para quem mantém o código)

1. `npm run canary:docs` gera `experiments/google-docs-spike/out/canary.js`.
2. No documento descartável, abra o DevTools (F12) → Console, cole o conteúdo do arquivo e pressione Enter. O resultado esperado é `modo: native`.
3. Selecione um trecho no documento e rode `await __docsCanary()`. Esperado: `inputIframe: true` e `selectionRead` igual ao trecho.
4. Selecione de novo e rode `await __docsCanary("TEXTO NOVO ")`. Esperado: `apply.status: "applied"` e o trecho substituído. Ctrl+Z restaura.
5. Registre data, navegador e resultado em `GOOGLE_DOCS_STRATEGY_REPORT.md`.

**Se o canário falhar:**
- `inputIframe: false` significa que o Docs mudou a estrutura. A extensão entra sozinha em modo degradado (colagem manual + Ctrl+V), mas o adapter precisa ser revisado.
- `selectionRead: null` com texto selecionado significa que a leitura por cópia sintética parou de funcionar.
- `apply.status: "not-applied"` significa que a colagem sintética parou de funcionar. O fallback "Copiar + Ctrl+V" continua válido.

Nenhuma dessas falhas causa escrita em lugar errado: o adapter só escreve depois de reler a seleção e confirmar que ela é idêntica ao trecho revisado.
