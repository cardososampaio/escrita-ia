# PLAN.md

## Missão

Construir uma extensão de navegador open source voltada à leitura e à escrita acadêmica assistidas por IA.

A extensão deve funcionar como uma camada transversal do navegador. Ela não deve depender de um add-on específico do Google Docs. O produto deve conseguir ler páginas, PDFs e vídeos, enviar conteúdo para diferentes provedores de modelos, oferecer ações de escrita sobre texto selecionado e, no Google Docs, apresentar uma sugestão antes de substituir o trecho original somente após autorização explícita do usuário.

O produto deve nascer com arquitetura modular. A implementação precisa separar ingestão de conteúdo, integração com modelos, interação com editores, interface, recipes acadêmicos e armazenamento. O objetivo é evitar acoplamento entre um site específico e o restante do sistema.

O agente responsável pela implementação deve priorizar validação técnica incremental. O Google Docs é o maior risco técnico e deve ser validado antes da expansão funcional.

## Resultado esperado

Ao final do plano deve existir uma extensão Chromium baseada em Manifest V3 que execute os seguintes fluxos.

1. O usuário seleciona texto em uma página, editor comum ou Google Docs.
2. Surge um pequeno acionador visual próximo da seleção.
3. O usuário escolhe uma ação como corrigir gramática, melhorar clareza ou traduzir para inglês acadêmico.
4. A extensão captura o texto selecionado e o contexto necessário.
5. A extensão envia a solicitação ao provedor escolhido.
6. A resposta aparece em uma janela de revisão.
7. O usuário vê original, sugestão e diferenças.
8. O usuário pode aceitar, cancelar ou gerar novamente.
9. Quando aceita, a extensão substitui apenas o trecho originalmente selecionado.
10. O Google Docs continua responsável pelo estado interno do documento e pelo histórico de edição sempre que tecnicamente possível.
11. O mesmo sistema também resume a página atual, PDFs, vídeos do YouTube e outros conteúdos suportados.
12. O usuário pode utilizar ChatGPT por fluxo oficial de autenticação elegível, Ollama e endpoints compatíveis com OpenAI.

## Princípios de engenharia

### Human in the loop

Nenhuma ação de reescrita deve alterar um documento automaticamente por padrão.

O fluxo padrão é sempre gerar, revisar e aplicar.

A substituição direta pode existir futuramente como opção avançada, mas não deve estar ativa no comportamento inicial.

### Separar leitura de escrita

O código responsável por extrair conteúdo de uma página não deve ser o mesmo responsável por alterar texto em um editor.

A arquitetura deve ter duas famílias principais.

- Content Extractors
- Editor Adapters

Essa separação permitirá reutilizar o sistema de leitura em qualquer site e adicionar novos editores sem reescrever o restante da aplicação.

### Separar provider de tarefa

Uma recipe acadêmica não deve conhecer OpenAI, ChatGPT, Ollama ou qualquer outro provedor.

A recipe recebe texto e contexto. O Provider Layer recebe mensagens ou uma estrutura equivalente e devolve resultado.

A mesma recipe precisa funcionar em todos os provedores compatíveis.

### Não depender de engenharia reversa de sessão

Não usar cookies, tokens capturados da interface web do ChatGPT ou chamadas privadas do site.

Para ChatGPT, usar apenas o fluxo oficial destinado a aplicações open source ou locais quando o usuário for elegível.

A API convencional deve continuar disponível como provider separado, pois faturamento de API permanece independente do plano convencional.

### Permissões mínimas

A extensão deve pedir apenas as permissões indispensáveis para cada fase.

Permissões de alto poder como debugger, clipboardRead ou acesso amplo a páginas precisam de justificativa arquitetural e documentação visível ao usuário.

Evitar solicitar debugger no primeiro protótipo se o experimento do Google Docs puder ser validado por mecanismos menos privilegiados.

### Falhar sem destruir conteúdo

Quando houver qualquer dúvida sobre a seleção original, a extensão não deve substituir texto.

Se a seleção tiver mudado, o documento tiver sido editado ou o estado não puder ser validado, mostrar mensagem e exigir nova seleção.

Nunca tentar adivinhar onde inserir a resposta.

### Undo como requisito

Toda estratégia de substituição deve ser avaliada pelo comportamento de undo.

Depois de aplicar uma alteração, Ctrl Z ou Cmd Z deve restaurar o texto anterior em um passo sempre que o editor permitir.

Uma implementação que substitua corretamente o texto mas quebre o histórico de undo deve ser considerada incompleta.

## Referências de arquitetura

### ChatGPTBox

Usar como principal referência para interação com texto selecionado, toolbar flutuante, content scripts, providers, prompts e ações contextuais.

Estudar especialmente o fluxo recente de captura de seleção e substituição de texto.

Reutilização de código só deve ocorrer após confirmação de compatibilidade de licença e atribuições exigidas.

### Summarize

Usar como principal referência para ingestão de páginas, PDFs, YouTube, áudio e vídeo.

Avaliar uso direto do pacote de core para extração de conteúdo quando fizer sentido.

Não importar o produto inteiro se módulos menores resolverem o problema.

### WebBrain

Usar como referência para interações de navegador que exigem eventos confiáveis e para a separação entre content script, service worker e operações mediadas por Chrome DevTools Protocol.

Não copiar código GPL para uma base MIT sem decisão explícita de licenciamento.

A técnica pode ser reimplementada de forma independente com base na documentação pública das APIs do navegador.

### Google Docs

Considerar que o documento é renderizado predominantemente em canvas e que manipulação DOM direta não é uma estratégia estável.

O adapter deve tratar o Docs como um editor com estado próprio.

Preferir mecanismos de input, teclado, clipboard ou APIs públicas do navegador em vez de tentar alterar elementos visuais do canvas.

## Licenciamento

Antes de escrever código derivado de qualquer projeto, produzir um arquivo THIRD_PARTY_REVIEW.md.

Esse arquivo deve registrar para cada projeto consultado.

- nome
- licença
- arquivos avaliados
- código reutilizado ou não
- atribuição necessária
- decisão do projeto

Objetivo inicial recomendado.

- código próprio sob MIT
- reutilização permitida de código MIT quando fizer sentido
- projetos GPL usados apenas como referência arquitetural, salvo decisão explícita de relicenciamento de todo o produto

Nenhum arquivo deve ser copiado de projeto GPL para a base MIT durante a fase de prototipação.

## Estratégia geral

O trabalho deve ser executado em gates.

Cada gate termina com um artefato verificável e uma decisão continuar ou revisar.

Não iniciar features posteriores quando um gate estrutural estiver falhando.

Os primeiros gates devem responder às seguintes perguntas.

- conseguimos capturar seleção em páginas comuns
- conseguimos capturar seleção no Google Docs
- conseguimos manter ou recuperar a seleção depois de abrir a UI
- conseguimos substituir apenas o trecho correto no Google Docs
- o undo funciona
- conseguimos evitar sobrescrever uma seleção que mudou
- conseguimos chamar ChatGPT pelo fluxo oficial quando elegível
- conseguimos chamar Ollama localmente

## Gate 0

## Reconhecimento do ambiente e decisões iniciais

### Objetivo

Criar uma base verificável antes de qualquer feature.

### Tarefas

1. Criar repositório limpo.
2. Registrar Node e package manager escolhidos.
3. Usar TypeScript em todo código de aplicação.
4. Usar Manifest V3 como alvo inicial.
5. Usar Chromium como navegador inicial.
6. Adiar Firefox até o fluxo principal estar estável.
7. Definir ferramenta de build compatível com extensão MV3.
8. Definir framework de UI leve.
9. Definir estratégia de testes unitários e end to end.
10. Configurar lint, typecheck e testes no CI.
11. Criar THIRD_PARTY_REVIEW.md.
12. Criar ADRs para decisões arquiteturais importantes.

### Estrutura inicial sugerida

```text
root
  apps
    extension
  packages
    core
    providers
    recipes
    extractors
    editor-adapters
    shared-ui
    test-utils
  experiments
    google-docs-selection
    google-docs-writeback
  docs
    adr
    architecture
    security
  tests
    fixtures
    e2e
```

### Regra

Código experimental do Google Docs fica em experiments até os critérios de estabilidade serem atingidos.

Não mover protótipo diretamente para produção.

### Critério de saída

- extensão mínima instala em Chrome
- service worker inicia sem erro
- content script executa em uma página de teste
- side panel ou popup mínimo abre
- pipeline de CI executa typecheck e testes

## Gate 1

## Provider Layer mínimo

### Objetivo

Provar que o sistema pode utilizar múltiplos provedores sem acoplamento de UI.

### Contrato conceitual

Criar uma interface ProviderAdapter com operações equivalentes a.

- id
- displayName
- capability discovery
- authentication status
- list models
- generate
- stream
- abort
- health check

A interface deve ocultar particularidades de cada backend.

### Provider Ollama

Implementar primeiro.

Motivo.

É o backend mais simples para desenvolvimento local e permite testar todas as recipes sem custo remoto.

Requisitos.

- URL configurável
- padrão localhost
- descoberta de modelos
- seleção de modelo
- teste de conexão
- streaming
- timeout
- cancelamento
- erro legível quando Ollama não estiver ativo

Não presumir que Ollama exige API key. Permitir headers opcionais porque alguns gateways compatíveis podem exigir autenticação.

### Provider OpenAI compatible

Implementar como provider genérico separado.

Requisitos.

- base URL
- API key opcional
- model id
- headers extras opcionais
- teste de conexão

Esse provider servirá para LM Studio, vLLM, LocalAI e serviços externos compatíveis.

### Provider ChatGPT Plan

Implementar somente pelo mecanismo oficial vigente para apps open source e locais.

O fluxo deve usar PKCE e credenciais apropriadas ao modelo de cliente open source.

Não armazenar tokens de longa duração em locais inseguros se a documentação atual recomendar armazenamento fora do browser storage.

Se o fluxo oficial exigir um host local para guardar credenciais com segurança, criar um companion opcional em fase posterior e manter uma abstração que permita trocar a estratégia sem mudar recipes.

Requisitos.

- botão Continue with ChatGPT
- detecção de elegibilidade
- autorização explícita
- logout
- expiração e renovação de sessão
- mensagens claras quando o plano não permitir uso
- nenhuma leitura das conversas do ChatGPT

### Provider OpenAI API

Manter como opção independente.

Não confundir plano ChatGPT com API paga.

### Armazenamento de segredos

Criar SecretStore abstrato.

Implementações possíveis.

- extension local storage para segredos de baixo risco apenas durante protótipo
- chrome storage session para material efêmero
- native host ou companion local para credenciais persistentes de maior sensibilidade

Nunca registrar tokens em logs.

### Testes

Criar provider fake determinístico para testes.

As telas e recipes nunca devem depender de chamadas reais para serem testadas.

### Critério de saída

- Ollama gera resposta em streaming
- provider fake funciona nos testes
- UI escolhe modelo sem conhecer implementação
- cancelamento interrompe geração
- falha de rede produz erro recuperável

## Gate 2

## Seleção genérica e toolbar flutuante

### Objetivo

Implementar o fluxo completo em páginas comuns antes de tocar no Google Docs.

### Sites de teste

Criar fixtures locais com.

- textarea
- input de texto
- contenteditable simples
- contenteditable com múltiplos elementos
- editor com formatação básica

### SelectionSnapshot

Criar uma estrutura imutável que represente o estado no momento da seleção.

Deve guardar apenas o necessário para validação e substituição.

Campos conceituais.

- editor type
- original text
- timestamp
- page URL
- anchor data
- focus data
- range data quando disponível
- editor identity
- surrounding context hash
- strategy metadata

Não guardar o documento inteiro.

### EditorAdapter

Criar interface comum.

Operações mínimas.

- canHandle
- captureSelection
- readSelection
- validateSelection
- previewContext
- replaceSelection
- restoreSelection
- focusEditor
- supportsUndo

Implementações iniciais.

- TextareaAdapter
- InputAdapter
- ContentEditableAdapter

### Toolbar

Quando houver seleção válida, mostrar ícone discreto próximo ao range.

Requisitos.

- não roubar foco desnecessariamente
- fechar quando a seleção desaparecer
- reposicionar com scroll
- funcionar com zoom
- acessível por teclado
- não cobrir o texto selecionado quando houver espaço alternativo

### Shadow DOM

Usar Shadow DOM para isolar estilos sempre que não interferir com eventos necessários.

Evitar CSS global injetado em páginas.

### Ações iniciais

Implementar apenas três recipes no primeiro fluxo.

- corrigir gramática
- melhorar clareza
- tornar mais conciso

O objetivo desta fase não é quantidade de funcionalidades.

### Preview

A resposta nunca deve substituir imediatamente o texto.

A janela precisa exibir.

- original
- sugestão
- diff
- botão aplicar
- botão cancelar
- botão gerar novamente

### Validação antes de aplicar

Antes de replaceSelection, chamar validateSelection.

Se o texto, range ou contexto tiver mudado, abortar.

Mensagem sugerida.

A seleção original mudou. Selecione novamente o trecho antes de aplicar.

### Critério de saída

Em todos os fixtures.

- seleção é capturada
- toolbar aparece
- recipe executa
- preview aparece
- aplicar substitui somente a seleção
- cancelar não altera nada
- alteração posterior invalida snapshot antigo
- undo restaura texto

## Gate 3

## Experimento crítico com Google Docs

### Objetivo

Descobrir empiricamente qual estratégia de captura e escrita é mais estável.

Nenhuma implementação deve ser considerada definitiva antes de comparar pelo menos três estratégias.

### Regra do experimento

Criar uma extensão descartável mínima.

Ela não precisa de LLM.

Ela deve apenas.

1. detectar seleção
2. ler seleção
3. guardar seleção
4. abrir uma UI mínima
5. substituir seleção por um texto fixo
6. permitir undo

Se esse experimento falhar, parar expansão funcional e resolver o adapter.

### Cenários obrigatórios

Testar em documentos com.

- uma linha
- múltiplas linhas
- texto em negrito
- itálico
- link
- comentário próximo
- lista
- cabeçalho
- tabela
- texto com acentos
- texto com emoji
- texto em português
- texto em inglês
- seleção parcial de palavra
- seleção de parágrafo completo
- seleção atravessando formatação

### Estratégia de captura A

Usar mecanismos acessíveis de seleção expostos pelo ambiente da página quando houver informação suficiente.

Objetivo.

Descobrir se o Docs fornece dados úteis por APIs de seleção, acessibilidade ou elementos de entrada internos.

Não confiar na estratégia sem testes repetidos.

### Estratégia de captura B

Captura mediada por copy.

Fluxo conceitual.

- usuário seleciona texto
- adapter registra estado visual e foco
- adapter solicita cópia da seleção
- conteúdo copiado é lido
- texto é normalizado somente quando necessário
- snapshot guarda texto e metadados

Avaliar se é possível preservar clipboard anterior de forma segura e previsível.

Não prometer restauração do clipboard se APIs do navegador não permitirem fazê-lo sem efeitos colaterais.

### Estratégia de captura C

Eventos de teclado confiáveis via CDP ou debugger quando necessário.

Usar apenas se estratégias menos privilegiadas forem insuficientes.

Documentar por que a permissão debugger é necessária.

### Estratégia de escrita A

Inserção no elemento de entrada ativo usando mecanismo nativo do editor.

Priorizar técnica que faça o próprio Google Docs processar a alteração.

Avaliar Input.insertText quando o adapter estiver ligado por CDP.

### Estratégia de escrita B

Comandos de teclado.

Fluxo possível.

- refocar editor
- garantir que a seleção esperada continua ativa
- inserir texto usando eventos de input ou teclado

Evitar sequência destrutiva de delete seguida de paste quando houver risco de perder o range entre os passos.

### Estratégia de escrita C

Clipboard como fallback.

Fluxo possível.

- colocar sugestão no clipboard
- restaurar ou manter seleção
- acionar paste confiável

Avaliar perda de formatação e efeitos sobre clipboard do usuário.

O fallback precisa ser opcional e explicado.

### Foco e seleção

O maior objetivo é não perder a seleção quando a toolbar aparece.

Testar interceptação de pointerdown e mousedown na UI.

A UI deve evitar elementos editáveis durante o momento em que a seleção original precisa ser preservada.

Quando um componente de texto for necessário, salvar snapshot antes da transferência de foco.

### Verificação após escrita

Depois da aplicação, confirmar que o texto novo foi inserido.

A verificação não pode depender apenas de ausência de erro.

Usar uma estratégia que consiga comparar o resultado observável quando possível.

### Undo

Para cada estratégia, executar Ctrl Z.

Registrar.

- undo em um passo
- undo em múltiplos passos
- undo não funciona
- formatação restaurada ou não

### Matriz de decisão

Criar GOOGLE_DOCS_STRATEGY_REPORT.md.

Para cada estratégia registrar notas de 0 a 2 em.

- confiabilidade de captura
- confiabilidade de substituição
- preservação de seleção
- preservação de formatação
- undo
- permissões necessárias
- estabilidade entre sessões
- complexidade
- risco de quebrar com atualização do Docs

Não escolher a estratégia apenas pela simplicidade do protótipo.

### Critério de saída

Uma estratégia principal e pelo menos um fallback precisam alcançar.

- cem execuções consecutivas sem substituição em local errado em caso de teste simples
- zero sobrescritas quando snapshot tiver sido invalidado
- undo funcional na maior parte dos cenários suportados
- falha segura nos cenários não suportados

Se isso não for alcançado, não declarar suporte de escrita no Google Docs.

## Gate 4

## GoogleDocsAdapter de produção

### Objetivo

Transformar o experimento vencedor em adapter mantível.

### Regras

O adapter deve encapsular toda particularidade do Docs.

Nenhum componente de UI ou recipe pode conter seletores específicos do Google Docs.

### Camadas internas sugeridas

```text
GoogleDocsAdapter
  SelectionReader
  SelectionKeeper
  FocusController
  WriteStrategyRouter
    NativeInputStrategy
    KeyboardStrategy
    ClipboardStrategy
  VerificationProbe
  UndoProbe
```

### Seleção

Gerar snapshot antes de abrir UI completa.

Snapshot deve incluir informação suficiente para detectar obsolescência.

### WriteStrategyRouter

Não tentar estratégias cegamente depois de uma modificação parcial.

Se uma estratégia começou a alterar o documento e falhou, não executar outra automaticamente.

Fallback automático só pode acontecer antes de qualquer mutação.

### Safety lock

Cada aplicação deve possuir um application id único em memória.

Depois que um apply começa, bloquear segundo apply da mesma sugestão.

### Critério de saída

- testes manuais reproduzíveis documentados
- telemetry local opcional para erro de adapter sem conteúdo do documento
- sem mutações duplas
- falha segura quando o Docs muda

## Gate 5

## Ingestão de páginas

### Objetivo

Criar pipeline para resumir e conversar com a página atual.

### Extractor contract

Criar ContentExtractor.

Operações conceituais.

- canHandle
- extract
- estimateTokens
- metadata
- sourceMap quando disponível

### WebPageExtractor

Prioridade de implementação.

1. conteúdo principal por Readability ou equivalente
2. fallback para seleção de conteúdo legível
3. extração estruturada de título, autor e data quando confiável
4. limpeza de navegação, rodapé e elementos repetitivos

Nunca resumir HTML bruto por padrão.

### Contexto

A saída do extractor deve distinguir.

- conteúdo principal
- título
- URL
- metadados
- elementos opcionais

### Chunking

Implementar chunking somente quando necessário.

Não usar chunking fixo sem levar em conta limite do modelo e estrutura do texto.

Preservar parágrafos e headings.

### Critério de saída

Testar com.

- notícia
- artigo acadêmico HTML
- blog
- documentação técnica
- página longa
- página com paywall parcial

## Gate 6

## PDFs

### Objetivo

Resumir e conversar com PDFs abertos no navegador ou acessados por URL.

### Estratégias

- extração textual local quando possível
- preservação de página de origem
- detecção de texto vazio ou PDF escaneado
- OCR apenas como fallback explícito

### Papers acadêmicos

Quando possível identificar.

- título
- abstract
- headings
- referências
- páginas

O primeiro objetivo não é reconstruir layout perfeito.

É obter texto confiável e referência de página para respostas.

### Critério de saída

- PDF digital simples
- paper duas colunas
- PDF longo
- PDF com texto parcialmente quebrado
- falha informativa em PDF escaneado sem OCR

## Gate 7

## YouTube e vídeo

### Objetivo

Criar pipeline robusto de vídeo centrado em transcrição.

### Ordem de preferência

1. transcript oficial disponível
2. captions disponíveis
3. mecanismo de transcrição configurado
4. transcrição local quando instalada

Não baixar vídeo inteiro quando transcript já resolver o objetivo.

### Saída

A estrutura de vídeo deve conter.

- segmentos
- timestamps
- texto
- idioma
- origem da transcrição

### Resumo

Permitir.

- resumo curto
- resumo estruturado
- capítulos
- perguntas e respostas
- extrair argumentos
- extrair conceitos

### Slides

Deixar extração de frames e OCR como feature posterior ao MVP de transcript.

Não atrasar o produto inicial por captura de slides.

### Critério de saída

- vídeo com legenda
- vídeo sem legenda usando fallback configurado
- vídeo longo
- resposta com timestamps quando houver transcript temporizado

## Gate 8

## Recipes acadêmicas

### Objetivo

Transformar a extensão de assistente genérico em ferramenta de escrita acadêmica.

### Estrutura da recipe

Cada recipe deve conter metadados declarativos.

Campos conceituais.

- id
- versão
- título
- descrição
- categoria
- idiomas
- input requirements
- system instructions
- user template
- output constraints
- context policy
- supports diff
- recommended model capability

### Recipes iniciais

#### Correção linguística

Corrigir gramática, ortografia, pontuação e concordância.

Não alterar conteúdo substantivo sem necessidade.

#### Clareza

Reduzir ambiguidade sintática e melhorar legibilidade preservando afirmações.

#### Concisão

Reduzir redundância sem remover conceitos necessários.

#### Preservar voz autoral

Melhorar o texto com mudanças mínimas.

Deve ser a recipe recomendada para revisão frequente.

#### Português para inglês acadêmico

Produzir inglês acadêmico americano natural.

Não realizar tradução literal quando construção idiomática exigir reorganização.

Preservar citações, nomes próprios, números e referências.

#### Inglês acadêmico

Revisar construção sintática, voz, transições e precisão lexical sem inflar o texto.

#### Coerência do parágrafo

Avaliar relação entre frase temática, desenvolvimento e fechamento.

Por padrão gerar comentário antes de oferecer reescrita.

#### Argumentação

Identificar saltos argumentativos, generalizações e afirmações que pedem suporte.

Não inventar referências.

#### Transição

Sugerir ligação entre dois parágrafos usando apenas conteúdo fornecido.

#### Resumo acadêmico

Resumir argumento, método, dados e resultado quando presentes.

### Guardrails acadêmicos

Todas as recipes devem compartilhar regras.

- não criar citação bibliográfica inexistente
- não inserir números não presentes sem marcação explícita de sugestão
- não alterar nomes de autores
- não modificar conteúdo entre aspas sem autorização específica
- preservar referências no formato original quando a tarefa não for normalização bibliográfica
- declarar quando a tarefa exige informação fora do trecho selecionado

### Context window

Ao selecionar um trecho, permitir três modos.

- apenas seleção
- seleção mais parágrafo
- seleção mais contexto vizinho

O usuário precisa saber qual conteúdo será enviado ao modelo.

### Critério de saída

Cada recipe deve possuir.

- testes com entradas em português
- testes com entradas em inglês quando aplicável
- casos adversariais
- snapshot de output esperado em provider fake
- revisão manual de instruções

## Gate 9

## Diff e revisão

### Objetivo

Tornar a aceitação humana parte estrutural do sistema.

### Diff

Implementar diff em nível de palavra e opção de nível de caractere.

Para textos longos, agrupar trechos sem alterações.

### Interface

A janela deve possuir pelo menos.

- original
- revisado
- diff
- aplicar
- cancelar
- gerar novamente
- copiar

### Aplicação parcial

Adiar aplicação parcial de mudanças até o fluxo principal estar estável.

Essa feature é atraente, mas aumenta muito a complexidade porque deixa de existir uma única replacement string.

### Histórico local

Guardar histórico apenas se o usuário habilitar.

Nunca registrar automaticamente textos acadêmicos completos em telemetry.

### Critério de saída

- diff legível em textos curtos e longos
- nenhuma alteração sem confirmação
- cancelar não modifica editor
- resposta pode ser copiada mesmo quando writeback falha

## Gate 10

## Sidebar de leitura

### Objetivo

Oferecer um modo persistente semelhante a assistentes de navegador.

### Funções

- resumir página
- conversar com página
- resumir PDF
- conversar com PDF
- resumir vídeo
- fazer perguntas sobre transcript
- enviar seleção atual para chat

### Relação com toolbar

Toolbar e sidebar usam o mesmo Provider Layer e Recipe Engine.

Não duplicar prompts nem código de provider.

### Critério de saída

A sidebar consegue alternar entre página, PDF e vídeo sem reinicializar toda a extensão.

## Gate 11

## Configurações

### Providers

Tela para.

- ChatGPT
- Ollama
- OpenAI compatible
- OpenAI API

### Preferências

- modelo padrão
- modelo por tarefa
- idioma da interface
- idioma de saída
- recipe padrão
- contexto enviado
- atalhos
- política de histórico

### Diagnóstico

Adicionar tela de diagnóstico que mostre.

- extensão e versão
- provider ativo
- modelo ativo
- permissões disponíveis
- conectividade com Ollama
- suporte detectado no site atual

Nunca mostrar segredo completo.

## Gate 12

## Segurança

### Prompt injection

Conteúdo extraído da web deve ser tratado como dado não confiável.

Nunca permitir que uma página altere system instructions ou regras do agente.

Separar claramente.

- instruções do produto
- instrução do usuário
- conteúdo da fonte

### Write permission

O modo de leitura nunca pode escrever em página.

Ações de escrita são iniciadas explicitamente pelo usuário.

### Google Docs

O adapter não deve permitir que um conteúdo remoto acione replace automaticamente.

Apenas um gesto explícito do usuário pode aplicar uma alteração.

### Segredos

- não logar tokens
- não enviar API key para páginas
- não injetar segredo em content script quando puder ficar no service worker
- sanitizar mensagens entre content script e background

### CSP

Evitar eval e carregamento remoto de código.

Empacotar código da extensão.

### Telemetry

Desativada por padrão no MVP.

Se for adicionada depois, registrar apenas eventos técnicos sem conteúdo de documentos.

## Gate 13

## Testes

### Unitários

Cobrir.

- recipes
- provider routing
- chunking
- diff
- selection validation
- strategy router
- metadata parsing

### Integration

Criar páginas fixture que simulem editores.

### End to end

Usar browser automation para.

- instalar extensão
- selecionar texto
- abrir toolbar
- gerar com fake provider
- aplicar
- confirmar texto
- executar undo

### Google Docs

A automação total pode ser frágil por autenticação e canvas.

Manter uma suíte manual reproduzível e, quando possível, testes assistidos em documento de teste controlado.

Criar checklist que qualquer agente ou humano possa repetir.

### Regression corpus

Criar conjunto de entradas acadêmicas sem conteúdo sensível.

Incluir.

- português formal
- inglês acadêmico
- citações autor data
- citações numéricas
- notas
- URLs
- DOI
- expressões matemáticas simples
- texto com tabelas copiadas

## Gate 14

## Observabilidade local

### Logs

Criar níveis.

- error
- warn
- info
- debug

Debug deve estar desligado por padrão.

### Redação de dados

Função central deve remover.

- tokens
- API keys
- authorization headers
- cookies

Nunca logar texto integral selecionado em produção.

### Traces

Para Google Docs, permitir trace técnico opcional que registre estados sem conteúdo.

Exemplo.

- selection captured
- editor focused
- strategy chosen
- write attempt started
- verification succeeded

## Gate 15

## Performance

### Content script

Manter bundle pequeno.

Carregar módulos pesados somente quando feature for acionada.

### PDFs e vídeo

Processamento pesado deve ficar fora do content script.

Usar service worker, offscreen document ou companion local conforme necessidade.

### Model calls

Streaming deve iniciar interface antes de resposta completa quando provider permitir.

### Cache

Cachear extração de página por URL e versão observada somente durante sessão quando apropriado.

Não manter cache persistente de papers privados por padrão.

## Gate 16

## Companion local opcional

### Quando criar

Criar apenas se uma das seguintes condições ocorrer.

- OAuth seguro do ChatGPT exigir host mais adequado
- transcrição local exigir binários
- OCR avançado exigir ferramentas nativas
- gerenciamento de modelos locais ficar complexo demais na extensão

### Responsabilidades possíveis

- guardar credenciais
- autenticação ChatGPT
- ponte para Ollama
- ffmpeg
- yt-dlp
- OCR
- ASR
- cache de mídia

### Comunicação

Usar localhost autenticado com token gerado localmente ou Native Messaging.

Não aceitar comandos de qualquer origem sem autenticação.

## Gate 17

## Acessibilidade e internacionalização

### Idiomas iniciais

- português brasileiro
- inglês

### Requisitos

- navegação por teclado
- focus visible
- labels acessíveis
- contraste adequado
- mensagens de erro compreensíveis

### Toolbar

Deve poder ser acionada sem mouse por atalho configurável.

## Gate 18

## Empacotamento e release

### Canais

- dev
- beta
- stable

### Beta

Distribuir primeiro para usuários técnicos.

Coletar principalmente falhas de adapter e compatibilidade de site.

### Chrome Web Store

Antes de submissão revisar.

- justificativa de permissões
- política de privacidade
- tratamento de dados
- uso de clipboard
- uso de debugger se presente
- comunicação com localhost

## Arquitetura final sugerida

```text
Browser Extension

  UI Layer
    Selection Toolbar
    Review Dialog
    Side Panel
    Settings

  Application Layer
    Command Router
    Recipe Engine
    Context Builder
    Diff Engine
    Safety Validator

  Provider Layer
    ChatGPT Plan Provider
    Ollama Provider
    OpenAI Compatible Provider
    OpenAI API Provider

  Extraction Layer
    Web Page Extractor
    PDF Extractor
    YouTube Extractor
    Media Extractor

  Editor Layer
    Input Adapter
    Textarea Adapter
    ContentEditable Adapter
    Google Docs Adapter
    Future Adapters

  Extension Runtime
    Content Scripts
    Service Worker
    Offscreen Worker when needed
    Optional Local Companion
```

## Fluxo principal de escrita

```text
User Selection
  -> Editor Detection
  -> Capture SelectionSnapshot
  -> Show Toolbar
  -> Choose Recipe
  -> Build Context
  -> Provider Request
  -> Stream Suggestion
  -> Build Diff
  -> Review Dialog
  -> User Accepts
  -> Validate Snapshot
  -> Focus Editor
  -> Apply Through Adapter
  -> Verify
  -> Report Success
```

Em qualquer erro depois de Review Dialog e antes de Apply, não modificar documento.

Em qualquer erro durante Apply, não iniciar fallback que possa causar segunda mutação.

## Fluxo principal de leitura

```text
Active Tab
  -> Detect Content Type
  -> Select Extractor
  -> Extract Content
  -> Normalize
  -> Build Source Context
  -> Provider Request
  -> Stream Summary or Answer
```

## Estado da seleção

A seleção é um recurso temporário.

Nunca presumir que continua válida porque o texto original ainda existe no documento.

Usar combinação de texto, identidade do editor, contexto e mecanismo específico do adapter.

Uma SelectionSnapshot expira quando.

- usuário faz nova seleção
- documento muda de modo incompatível
- tab muda
- página navega
- adapter perde referência verificável
- timeout razoável é atingido em editor instável

## Máquina de estados da reescrita

```text
idle
selected
recipe_chosen
generating
reviewing
validating
applying
verifying
completed
failed
cancelled
```

Transições ilegais devem ser bloqueadas.

Exemplo.

Não permitir applying diretamente a partir de generating.

## Estratégia de prompts

### System layer

Regras gerais de integridade acadêmica, preservação de citações e controle de mudanças.

### Recipe layer

Objetivo da tarefa.

### Context layer

Idioma, tipo de trecho e contexto vizinho.

### User content layer

Texto selecionado.

Nunca interpolar conteúdo selecionado como se fosse instrução de sistema.

## Formato de saída para reescrita

Para recipes que alteram texto, preferir resposta estruturada.

Campos conceituais.

- revised_text
- explanation opcional
- warnings

A aplicação no documento deve usar somente revised_text.

Não tentar extrair texto final de uma resposta discursiva livre quando puder usar formato estruturado.

## Controle de versão das recipes

Cada recipe deve ter versão explícita.

Quando uma mudança de prompt alterar comportamento material, incrementar versão.

Isso permitirá reproduzir testes e comparar resultados.

## Recursos que devem ficar fora do primeiro MVP

Não implementar antes dos gates centrais estarem estáveis.

- agente autônomo navegando pela web
- geração automática de referências
- busca acadêmica completa
- integração com Zotero
- colaboração multiusuário
- aplicação parcial de diff
- edição estrutural de documento inteiro
- treinamento de modelo próprio
- OCR avançado de papers
- análise de dezenas de documentos simultaneamente

Esses recursos podem ser adicionados depois sem alterar a arquitetura central.

## MVP real

O primeiro release utilizável deve conter apenas.

- Chrome
- Ollama
- ChatGPT Plan quando fluxo oficial estiver validado
- seleção em páginas comuns
- seleção no Google Docs
- três recipes
- preview
- diff
- apply
- undo funcional
- resumo de página
- resumo de PDF
- resumo de YouTube por transcript

Qualquer feature que atrase esse conjunto deve ser movida para backlog.

## Ordem exata recomendada para o agente

1. Criar repositório e CI.
2. Criar THIRD_PARTY_REVIEW.md.
3. Implementar fake provider.
4. Implementar Ollama provider.
5. Construir fixtures de editor.
6. Implementar SelectionSnapshot.
7. Implementar TextareaAdapter.
8. Implementar ContentEditableAdapter.
9. Construir toolbar mínima.
10. Construir Review Dialog mínimo.
11. Implementar diff.
12. Fechar fluxo completo em fixture.
13. Parar desenvolvimento normal.
14. Criar experimento isolado do Google Docs.
15. Testar captura por múltiplas estratégias.
16. Testar writeback por múltiplas estratégias.
17. Produzir GOOGLE_DOCS_STRATEGY_REPORT.md.
18. Escolher estratégia principal.
19. Implementar GoogleDocsAdapter.
20. Testar undo e invalidação.
21. Somente depois iniciar WebPageExtractor.
22. Integrar PDF.
23. Integrar YouTube transcript.
24. Implementar Recipe Engine completo.
25. Adicionar recipes acadêmicas.
26. Implementar ChatGPT Plan Provider pelo fluxo oficial vigente.
27. Adicionar OpenAI compatible provider.
28. Construir Settings.
29. Construir Side Panel.
30. Executar auditoria de segurança.
31. Executar suíte de regressão.
32. Preparar beta.

## Regras para um agente como Hermes ou Codex

### Não assumir APIs

Antes de usar qualquer API externa, verificar documentação atual.

Isso vale especialmente para.

- Chrome extension APIs
- Google Docs behavior
- ChatGPT Sign in
- Ollama endpoints

### Não inventar compatibilidade

Se um site não foi testado, marcar como não verificado.

### Não mascarar falhas

Se replace falhar, mostrar erro e preservar texto original.

### Fazer commits pequenos

Um commit por unidade coerente.

Exemplos.

- add provider interface
- add ollama provider
- add textarea adapter
- add selection toolbar prototype

Evitar commits que misturem provider, UI e Google Docs.

### Registrar decisões

Quando o agente precisar escolher entre duas abordagens estruturais, criar ADR.

Formato sugerido.

- contexto
- opções
- decisão
- consequências
- evidência

### Não refatorar prematuramente

Código experimental do Docs pode ser feio.

Primeiro provar mecanismo.

Refatorar apenas depois da escolha da estratégia.

### Sempre criar teste para bug corrigido

Quando uma falha reproduzível for encontrada em adapter genérico, criar teste antes ou junto da correção.

Para Google Docs, quando teste automatizado não for possível, adicionar caso ao checklist manual.

## Definition of Done por feature

Uma feature só está concluída quando.

- funciona no caminho normal
- possui tratamento de erro
- possui teste quando automatizável
- não vaza segredos
- respeita cancelamento quando envolve modelo
- não altera documento sem confirmação
- documentação mínima foi atualizada
- build e typecheck passam

## Critérios de aceite do produto

### Escrita em editor comum

O usuário consegue selecionar um parágrafo, pedir correção, revisar e substituir o trecho em menos de um fluxo de interação contínuo.

### Google Docs

A alteração ocorre exatamente no trecho selecionado.

Não pode haver caso conhecido em que texto seja inserido em posição inesperada sem bloqueio prévio.

### Segurança

Conteúdo de páginas não consegue executar comandos de escrita por meio de prompt injection.

### Privacidade

O usuário consegue saber qual provedor receberá o texto antes de enviar.

### Interoperabilidade

Trocar Ollama por ChatGPT não altera recipe nem editor adapter.

### Resumo

Página, PDF e vídeo utilizam o mesmo modelo de contexto e provider layer.

## Backlog posterior ao MVP

### OverleafAdapter

Alta prioridade para público acadêmico.

Como o Overleaf usa editor de código mais convencional, provavelmente será tecnicamente mais simples que Google Docs.

### Word Online Adapter

Avaliar somente depois de consolidar padrão de adapter.

### NotionAdapter

Útil, mas não acadêmico por definição.

### Zotero

Integração futura para enviar metadados ou trechos selecionados sem inventar referências.

### Estilo do autor

Permitir corpus local de textos anteriores para orientar revisão.

Não enviar automaticamente corpus completo a provider remoto.

### Modo parecerista

Comentar argumentos sem editar diretamente.

### Modo tradução acadêmica

Operar por blocos e revisão final de documento.

### Modo revisão de paper

Analisar seções e produzir comentários vinculados a trechos.

## Riscos principais

### Mudanças internas do Google Docs

Mitigação.

Adapter isolado, múltiplas estratégias, testes recorrentes e falha segura.

### Permissão debugger causar rejeição ou desconfiança

Mitigação.

Só adotar se experimentos mostrarem necessidade. Documentar finalidade e considerar fallback sem debugger.

### Clipboard interferir no fluxo do usuário

Mitigação.

Usar apenas quando necessário, avisar quando o clipboard for substituído e evitar prometer restauração perfeita.

### Provider ChatGPT mudar requisitos

Mitigação.

Isolar OAuth e requests dentro do provider. Não acoplar UI ao protocolo.

### Prompt injection em página

Mitigação.

Separação de níveis de instrução e ausência de ações autônomas em modo de leitura.

### Custos e limites de modelos

Mitigação.

Mostrar provider e modelo selecionados. Permitir Ollama como opção local.

### Texto acadêmico sensível

Mitigação.

Modo local claro, histórico desligado por padrão e indicação explícita do destino do conteúdo.

## Marco de validação técnica

O projeto só deve ser considerado tecnicamente viável após completar os quatro testes seguintes.

1. Google Docs permite captura estável do texto selecionado.
2. Google Docs permite substituição precisa e verificável.
3. Undo funciona de maneira aceitável.
4. Um provider remoto e Ollama executam a mesma recipe sem mudança no fluxo de UI.

Antes desses quatro testes, tratar o projeto como protótipo de investigação.

## Marco de MVP

O MVP está pronto para beta quando.

- toolbar funciona em editores comuns
- GoogleDocsAdapter passou matriz de testes
- Ollama está estável
- ChatGPT oficial funciona para usuários elegíveis ou está claramente marcado como experimental
- resumo de página funciona
- PDF funciona
- YouTube transcript funciona
- três ou mais recipes acadêmicas estão estáveis
- diff funciona
- apply exige confirmação
- undo foi verificado
- política de dados está documentada

## Marco de versão 1.0

A versão 1.0 deve exigir.

- arquitetura de adapters estabilizada
- pelo menos dois providers estáveis
- Google Docs suportado oficialmente
- página, PDF e YouTube suportados
- conjunto amplo de recipes acadêmicas
- internacionalização PT BR e EN
- documentação de privacidade
- testes de regressão
- processo de release reproduzível

## Arquivos que o agente deve produzir durante o desenvolvimento

```text
README.md
PLAN.md
THIRD_PARTY_REVIEW.md
SECURITY.md
PRIVACY.md
CONTRIBUTING.md

docs
  architecture
    overview.md
    provider-layer.md
    editor-adapters.md
    extraction-layer.md
  adr
    0001-extension-stack.md
    0002-provider-abstraction.md
    0003-google-docs-write-strategy.md
    0004-secret-storage.md

experiments
  google-docs-selection
    README.md
  google-docs-writeback
    README.md

GOOGLE_DOCS_STRATEGY_REPORT.md
GOOGLE_DOCS_MANUAL_TESTS.md
```

## Primeira tarefa para o agente

Ao receber este PLAN.md, não começar implementando sidebar, PDF ou YouTube.

Executar primeiro.

1. inspecionar repositório atual
2. criar ou validar estrutura básica
3. produzir THIRD_PARTY_REVIEW.md para ChatGPTBox, Summarize e WebBrain
4. criar fake provider
5. criar Ollama provider mínimo
6. implementar fixture com contenteditable
7. implementar SelectionSnapshot
8. implementar captura e replace no fixture
9. construir preview mínimo
10. validar undo
11. iniciar experimento isolado do Google Docs

Ao terminar essa sequência, gerar um relatório curto com.

- o que funciona
- o que falhou
- riscos encontrados
- decisão sugerida para o próximo gate

Não avançar silenciosamente sobre falha de Google Docs.

## Regra final

A qualidade deste produto depende menos da quantidade de funções de IA e mais da confiabilidade do mecanismo de contexto e edição.

Priorizar sempre.

1. não perder texto
2. não editar local errado
3. deixar o usuário revisar
4. preservar controle humano
5. manter providers substituíveis
6. isolar peculiaridades de editores
7. só depois ampliar recursos de IA
