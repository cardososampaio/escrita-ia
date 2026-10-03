# Google Docs — experimento de viabilidade

## Pergunta

Uma extensão Chromium consegue capturar a seleção ativa no Google Docs, exibir um preview e inserir somente a sugestão autorizada, sem substituir texto diferente e preservando undo?

## Estado

**IMPLEMENTADO, NÃO VALIDADO AO VIVO.** A build estável agora tem um fluxo por Google Docs API, mas nenhum login nem substituição foi executado contra documento real. Não declarar compatibilidade confirmada até passar o protocolo manual abaixo.

O teste E2E anterior usa uma fixture local e prova somente uma parte do content script em textarea. Não prova OAuth, leitura/escrita da Docs API, formatação ou undo no Google Docs.

## Estratégia implementada

1. O Google Docs não oferece a esta extensão uma API pública para consultar a seleção visual atual. O fluxo estável pede que a pessoa selecione e copie o trecho no Docs (Ctrl+C), depois cole na extensão (Ctrl+V); nenhum acesso programático à área de transferência é solicitado.
2. A extensão pede autorização OAuth do escopo `documents` somente quando a pessoa clica em **Conectar conta Google** nas opções. A integração exige build com `GOOGLE_OAUTH_CLIENT_ID`; instruções estão em `docs/GOOGLE_DOCS_SETUP.md`.
3. Para capturar, a extensão consulta o documento pela Google Docs API oficial, procura correspondência exata única em conteúdo textual suportado, registra índices e `revisionId`, e só então habilita tarefas.
4. Ao aplicar, a extensão relê o documento, recusa mudança de revisão ou localização, e envia um `batchUpdate` com exclusão+inserção e `requiredRevisionId`. A escrita só acontece após revisão humana e clique explícito; a chamada usa a API oficial, não `chrome.debugger`.
5. Correspondências repetidas, cabeçalho/rodapé, seleção sem mapeamento exato, seleção terminada em quebra de parágrafo, revisão obsoleta ou falha de API não fazem escrita. O fallback permanece copiar a sugestão e colar manualmente.
6. A permissão `debugger` está apenas na build experimental antiga e não é necessária para o fluxo novo. Não use a build experimental para documentos importantes.
7. O comportamento de undo/redo e a preservação de formatação ainda não foram validados num documento real.

Referências oficiais:

- Chrome Identity: https://developer.chrome.com/docs/extensions/reference/api/identity
- Chrome permissões opcionais: https://developer.chrome.com/docs/extensions/reference/api/permissions
- Google Docs API `documents.get`: https://developers.google.com/workspace/docs/api/reference/rest/v1/documents/get
- Google Docs API `batchUpdate`: https://developers.google.com/workspace/docs/api/reference/rest/v1/documents/batchUpdate
- Apps Script `Document.getSelection()` (disponível a scripts vinculados, não à extensão): https://developers.google.com/apps-script/reference/document/document#getSelection

O Google Docs API permite ler o conteúdo e executar pedidos de atualização; não fornece a seleção visual atual da UI. A extensão usa portanto cópia explícita + correspondência exata/única, que é mais segura que tentar inferir a seleção via DOM/canvas, mas não equivale a ler o range ativo.

## Evidências disponíveis

- Testes unitários cobrem correspondência exata única, repetição ambígua, runs de formatação, quebras de linha, índices UTF-16/emoji, múltiplas abas, chamadas Docs API e ausência de escrita em conflito de revisão.
- E2E atual cobre apenas o content script/textarea numa fixture local e o undo dessa fixture; não carrega a extensão MV3 nem chama Google OAuth/Docs API.
- **Ainda não executado:** login, captura por cópia, escrita, formatação ou undo/redo num Google Doc real.

## Roteiro manual de validação — documento descartável

1. Siga `docs/GOOGLE_DOCS_SETUP.md`; habilite a Docs API, configure OAuth, conecte uma conta de teste e carregue a build estável `dist/`.
2. Use provider **Demonstração (sem IA)** e crie uma cópia descartável contendo uma frase única com acentos e pontuação.
3. No Docs, selecione a frase e pressione `Ctrl+C`; abra o acionador da extensão, cole o trecho se não tiver sido detectado e clique **Localizar seleção única no documento**.
4. Confirme que título e trecho exibidos são os corretos. Se aparecer duas vezes, nada deve ser aplicado.
5. Gere a sugestão de demonstração, confira original e diff; cancele e verifique que o documento permaneceu inalterado.
6. Repita e confirme **Aplicar ao Google Docs**. Compare prefixo/sufixo, acentos, pontuação e formatação em torno do trecho.
7. Pressione `Ctrl+Z` e `Ctrl+Y` e anote exatamente o que o Docs desfaz/refaz. Não presuma undo da edição via API.
8. Com preview aberto, faça uma alteração no documento em outra aba/dispositivo; a aplicação deve falhar por revisão obsoleta. Reimporte e gere novamente.
9. Teste seleção repetida, final de parágrafo, seleção multilinha e conteúdo em tabela/abas. Casos recusados são esperados; nunca aceite substituição ambígua.

## Critério de decisão

- **VALIDADO** somente depois de mais de uma substituição correta em documento descartável real, bloqueio confirmado para texto repetido/revisão alterada, formatação conferida e comportamento de undo documentado.
- **PARTIAL** enquanto OAuth/Docs real, formatação ou undo não tiverem sido testados. Esse é o estado atual.
- **INVALIDADO** se qualquer substituição atingir trecho errado ou editar documento sem consentimento; desabilitar aplicação direta e manter apenas copiar/colar até corrigir.

Até completar esse protocolo, não use a integração em documentos importantes e não a descreva como compatibilidade Google Docs confirmada.
