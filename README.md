# Escrita Acadêmica — extensão Chromium

Extensão Manifest V3 para leitura e escrita acadêmica assistidas por IA, com revisão humana antes de qualquer alteração. A arquitetura mantém separadas as recipes, os providers, os content extractors e os editor adapters.

## Estado da versão

Versão em desenvolvimento em `dist/`: acionador de seleção em páginas autorizadas, revisão lado a lado, diff, regeneração, cancelamento, cópia e substituição em `textarea`, `input` e `contenteditable`; recipes acadêmicas; Ollama e endpoints OpenAI-compatible; extração de páginas, transcrições visíveis do YouTube e PDFs locais pelo painel lateral.

**Google Docs: fluxo direto implementado, mas ainda não validado ao vivo.** A extensão não consegue ler a seleção visual do Docs por uma API pública; o fluxo pede Ctrl+C/Ctrl+V, localiza uma correspondência única via Google Docs API, mostra o diff e só aplica depois do clique explícito, com controle de revisão. Exige OAuth Client ID configurado na build. Não use em documentos importantes antes do protocolo em `docs/GOOGLE_DOCS_SPIKE.md` passar num documento descartável real.

ChatGPT via login do plano não está implementado. A API da OpenAI pode ser configurada como endpoint OpenAI-compatible, com credencial de API independente. Não há cookies, tokens de sessão do ChatGPT, scraping de endpoints privados ou envio automático.

## Instalação manual

Requisitos: Node.js e npm; Chrome/Chromium com mínimo declarado **125**. Esse piso acompanha o build legacy do PDF.js (upstream declara Chrome 125+), mas não significa que esta extensão tenha sido executada especificamente no Chrome 125; o E2E não certifica a versão mínima.

```bash
npm install
npm run build
```

No Chrome: abra `chrome://extensions`, ative **Modo do desenvolvedor**, clique em **Carregar sem compactação** e selecione a pasta `dist/`. Depois, no site que quiser usar, clique no ícone da extensão e em **Ativar neste site**. A permissão de leitura é solicitada por origem; não é concedido acesso amplo automaticamente.

Para habilitar a integração direta com Google Docs, siga [`docs/GOOGLE_DOCS_SETUP.md`](docs/GOOGLE_DOCS_SETUP.md). A build padrão, sem Client ID OAuth, mantém revisão e cópia manual, mas não autoriza leitura/escrita direta via Docs API.

A build legada `dist-docs-experimental/` existe apenas para preservar um spike antigo de Chrome DevTools Protocol; pede a permissão de alto alcance `debugger`, não é necessária para a integração nova e não deve ser usada como build de trabalho.
Configuração de modelo: abra **Configurar provedor**. Ollama usa sua API nativa; o padrão local é `http://127.0.0.1:11434`. Endpoints remotos precisam usar HTTPS; HTTP só é aceito para `localhost`, `127.0.0.1` ou `[::1]`. URLs com credenciais, parâmetros ou fragmentos são recusadas. Endpoints OpenAI-compatible usam `/chat/completions`. **Testar conexão** consulta somente `/models` (OpenAI-compatible) ou `/api/tags` (Ollama), sem enviar texto; alguns provedores não expõem lista de modelos, então a primeira geração confirma a configuração. A extensão pede acesso somente à origem do endpoint. A chave, quando necessária, fica em `chrome.storage.session` e é removida ao encerrar a sessão do navegador.

## Desenvolvimento e verificação

```bash
npm run typecheck
npm test
npm run build
npm run test:e2e
```

`npm run test:e2e` cria uma build de teste com permissão limitada ao servidor local de fixture, injeta o content script empacotado em um Chrome com perfil temporário isolado e simula o provider. Ele cobre foco e navegação por teclado do diálogo, recusa de uma seleção obsoleta, preview, aplicação e undo em textarea. **Não carrega a extensão MV3 como extensão instalada nem valida Google Docs.**

## Estrutura principal

- `src/editors/`: captura, validação de contexto e substituição em editores DOM; `google-docs-api.ts` faz mapeamento único de texto copiado e substituição condicionada à revisão.
- `src/extractors/`: leitura de páginas, transcrição já visível e PDF local.
- `src/providers/`: Ollama, OpenAI-compatible e provider de demonstração sem rede.
- `src/recipes/`: tarefas acadêmicas independentes do provedor.
- `src/background.ts`: permissões, OAuth Google Docs, chamadas seguras de provider e gateway da Docs API.
- `src/content.ts`: acionador de seleção, preview e interface de revisão.
- `src/panel.ts` / `src/options.ts`: painel lateral de leitura e configuração local.
- `PLAN.md`: plano recebido e preservado para rastreabilidade.
- `README.md`: visão geral e comandos de build.
- `docs/INSTALL.md`: instalação manual e primeiro uso.
- `docs/GOOGLE_DOCS_SETUP.md`: configuração de OAuth, autorização e uso do fluxo Docs.
- `docs/PRIVACY_SECURITY.md`: fluxo de dados, chaves e permissões.
- `THIRD_PARTY_REVIEW.md`: análise arquitetural e de licenças dos projetos de referência.
- `THIRD_PARTY_NOTICES.md`: dependências efetivamente empacotadas.

## Limites conhecidos

- Google Docs exige OAuth configurado na build e fluxo explícito Ctrl+C/Ctrl+V; a localização usa correspondência exata única, não a seleção visual ativa. API, formatação e undo ainda não foram testados ao vivo; veja `docs/GOOGLE_DOCS_SPIKE.md`.
- Páginas somente de leitura permitem gerar/copy, não substituir conteúdo da página.
- PDF é importado por arquivo local no painel (máx. 100 MB e 1.000 páginas; texto limitado a 120.000 caracteres). A extensão não captura automaticamente o PDF exibido no visualizador interno do Chrome.
- YouTube: extrai somente segmentos de transcrição presentes no DOM após o usuário abrir a transcrição; não chama endpoints privados.
- ChatGPT por login de plano, sincronização em nuvem, providers adicionais e extração automática de conteúdo de vídeo estão fora desta versão.

## Licença

MIT, adotada como licença inicial; titularidade/copyright devem ser confirmados antes de uma publicação pública.
