# Plano de implementação — Escrita Acadêmica 0.2

## Objetivo
Transformar o protótipo em uma extensão de revisão acadêmica que tenha um fluxo utilizável, configuração verificável de provedores e um caminho honesto e seguro para revisar texto selecionado no Google Docs. Não declarar compatibilidade com Docs até validar em documento real.

## Decisões de produto e segurança
1. **Google Docs sem APIs privadas do editor.** O Docs API oficial não expõe a seleção visual atual. O fluxo será explícito: selecionar e copiar no Docs → colar o trecho na extensão → revisar → localizar o trecho no documento via Docs API → só habilitar escrita se a correspondência for inequívoca e a revisão do documento continuar atual. Rejeitar seleção ausente, repetida, alterada ou fora dos limites suportados. A aplicação será um `batchUpdate` com controle de revisão; nenhuma alteração antes de consentimento explícito.
2. **OAuth configurável pelo usuário.** Criar configuração/documentação do OAuth Client ID de Google Cloud, pedir escopo e acesso à API apenas quando o usuário ativar Docs. Nenhum token em mensagens/logs; manter tokens transitórios na sessão. O usuário configura suas chaves/modelos de IA nas opções; nunca enviar texto durante um teste de conexão.
3. **Revisão acadêmica com tarefas distintas.** Acrescentar revisão crítica de argumento/evidências, parecer de manuscrito e revisão metodológica, separadas da correção/reescrita. Exigir que o modelo não invente referências ou fatos e sinalize inferências/limitações. Sempre mostrar original, sugestão e diferenças.
4. **Compatibilidade baseada em evidência.** O build atual usa PDF.js moderno, destinado a navegadores recentes, enquanto os manifestos/README anunciam Chrome 114. Trocar para o build legacy do PDF.js e alinhar a versão mínima ao suporte upstream do próprio pacote (Chrome 125+); testar artefatos e não alegar que o E2E atual comprova cada versão mínima.
5. **Permissão `debugger` não entra na build estável.** Manter/remover o experimento separado apenas se continuar útil; não o vender como integração funcional.

## Ordem de execução
- [ ] Confirmar estado real de manifestos, PDF.js, opções, providers, fluxo de revisão e testes; preservar as alterações existentes.
- [ ] Implementar e testar primeiro a camada Google Docs independente de UI: leitura/achatamento de conteúdo com índices UTF-16, correspondência única, limites e recusa em caso ambíguo; cliente OAuth/API com revisão obrigatória e erros seguros.
- [ ] Ligar o fluxo à interface: colar seleção, escolher tarefa acadêmica, revisar diff, atualizar o documento somente após confirmação; instruções de configuração de OAuth e autorização do endpoint.
- [ ] Melhorar configuração do provedor (testar endpoint/modelo sem texto do usuário; explicar suporte OpenAI-compatible/Ollama e estado da chave).
- [ ] Acrescentar recipes acadêmicas e testes de invariantes (argumento, citações, ausência de invenções).
- [ ] Empacotar PDF.js legacy; alinhar manifestos, README, instalação e CI à versão mínima suportada.
- [ ] Executar suíte completa, build estável e experimental, E2E em perfil temporário isolado, auditoria de dependências e verificador de build.

## Critérios de aceite e limites
- A edição de Docs só ocorre após mostrar o trecho identificado e o diff, confirmar que ele aparece uma única vez e usar a revisão atual do documento; edição concorrente/ambiguidade resulta em nenhuma escrita.
- Testes automatizados cobrem seleção repetida, Unicode/acentos, quebras de linha, tabelas/estruturas não suportadas, revisão obsoleta, falhas OAuth/API e texto preservado antes do consentimento.
- Teste E2E deve carregar a extensão real em perfil temporário e cobrir configuração, fluxo de revisão e não alteração antes do clique; fixtures isoladas continuam sendo apenas testes parciais.
- Google Docs real, OAuth real e undo do Docs só serão chamados de validados depois de um teste manual em documento descartável com uma conta do usuário. Até isso ocorrer, a documentação dirá claramente “implementado, ainda não validado ao vivo”.
- Nunca instalar a extensão no perfil pessoal do usuário nem solicitar/guardar credenciais em chat. Chaves de IA e dados do documento não aparecem em logs.
