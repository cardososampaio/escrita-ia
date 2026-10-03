# Google Docs: modo avançado via Docs API (opcional)

> **Você provavelmente não precisa disto.** O modo padrão da extensão já lê a seleção e substitui o trecho no Google Docs pelo próprio editor, sem configuração e com Ctrl+Z nativo (veja `README.md` e `GOOGLE_DOCS_STRATEGY_REPORT.md`). Este modo avançado existe para quem prefere que a escrita passe pela API oficial do Google.

## O que o modo avançado faz, e o que não faz

Com o modo ligado nas opções, ao clicar em **Substituir no Docs** a extensão lê o documento pela Google Docs API, localiza o trecho selecionado (que precisa aparecer uma única vez) e envia um `batchUpdate` condicionado à revisão atual do documento. Ressalvas:
- trechos repetidos, trechos que terminam em quebra de parágrafo, cabeçalhos e rodapés são recusados;
- edições pela API podem **não** ser desfeitas com Ctrl+Z;
- a formatação interna do trecho se perde.

## Pré-requisitos

- Chrome/Chromium com mínimo declarado **125**, alinhado ao PDF.js legacy; a extensão não foi testada especificamente nessa versão.
- Node.js e dependências do projeto instaladas (`npm ci`).
- Projeto Google Cloud controlado por você, Google Docs API habilitada e um OAuth Client ID do tipo **Chrome Extension** vinculado ao ID desta extensão.
- A build precisa permanecer no mesmo diretório para preservar o ID da extensão. Se o ID mudar, atualize o cliente OAuth e gere a build novamente.

## Configuração do Google OAuth

1. Faça uma build inicial sem `GOOGLE_OAUTH_CLIENT_ID` e carregue `dist/` manualmente no Chrome. Abra `chrome://extensions` e copie o ID da extensão. Não mova a pasta `dist` depois disso.
2. No Google Cloud Console, crie/selecione um projeto e habilite **Google Docs API**. Configure a tela de consentimento OAuth e, se o app estiver em modo de teste, inclua sua conta como usuário de teste.
3. Crie um OAuth Client ID para **Chrome Extension** associado ao ID copiado. Para uso pessoal em modo de teste, inclua sua própria conta como test user; o Google pode mostrar aviso de app não verificado. A verificação de propriedade para uso público exige um item correspondente na Chrome Web Store. Não contorne essas proteções: se a conta/projeto impedir o teste manual, use o modo copiar/colar sem aplicação direta.
4. No Git Bash, dentro da pasta do projeto, gere novamente:

   ```bash
   GOOGLE_OAUTH_CLIENT_ID="seu-client-id.apps.googleusercontent.com" npm run build
   ```

   No PowerShell:

   ```powershell
   $env:GOOGLE_OAUTH_CLIENT_ID = "seu-client-id.apps.googleusercontent.com"
   npm run build
   ```

5. Recarregue `dist/` em `chrome://extensions`. Abra as opções da extensão e clique **Conectar conta Google**. A autorização pede o escopo `https://www.googleapis.com/auth/documents`, que concede leitura e edição de documentos Docs da conta autorizada. O token é gerenciado pelo Chrome Identity; a extensão não o grava em `storage.local` nem o inclui em mensagens/logs.
6. Nas opções, marque **Usar a Google Docs API para aplicar alterações**. Na página do Google Docs, ative o site pelo ícone da extensão, selecione um trecho único num documento descartável, gere a revisão e clique em **Substituir no Docs**.
7. Confira prefixo/sufixo, formatação e histórico. Teste Ctrl+Z e Ctrl+Y numa cópia descartável. O comportamento de undo ainda não é atestado por teste real desta extensão.

## Chaves dos provedores de IA

As opções também aceitam Ollama ou endpoint compatível com OpenAI: informe URL base, ID exato do modelo e chave quando o endpoint exigir. A chave de IA é mantida apenas na sessão do navegador e desaparece ao fechar a sessão. Provedores remotos precisam usar HTTPS; HTTP é aceito apenas para loopback local. O texto só é enviado quando você inicia uma tarefa. O modo de demonstração não consulta IA e não envia texto.

## Diagnóstico

- **“Build sem OAuth Client ID”**: repita a build com `GOOGLE_OAUTH_CLIENT_ID` e recarregue a pasta `dist`.
- **“Conecte sua conta”**: abra as opções e conclua **Conectar conta Google**; confirme se a conta autorizada pode editar o documento.
- **Texto não encontrado**: copie novamente a seleção sem acrescentar espaços, comentários ou aspas; a comparação é exata.
- **Texto ambíguo**: selecione uma frase maior e única; a extensão não escolhe ocorrência por conta própria.
- **Documento mudou**: importe a seleção novamente e gere outra sugestão; a aplicação anterior é descartada.
- **Sem escrita direta**: use **Copiar sugestão** e cole manualmente no Docs.
