# Privacidade e segurança

## Dados que podem sair do navegador

- Ao gerar uma sugestão com Ollama ou endpoint OpenAI-compatible, a extensão envia ao endereço configurado pelo usuário o texto selecionado ou o conteúdo que foi extraído/importado, a recipe escolhida, o contexto incluído e, quando disponível, título e URL de origem. A aplicação não envia isso a um provedor até o usuário iniciar a geração.
- Em endpoint remoto, a retenção e o uso desses dados dependem do operador do endpoint e dos termos do provedor. Não use material confidencial, sob embargo ou identificável sem autorização institucional e sem verificar o contrato do provedor.
- Provider **Demonstração (sem IA)** é local e não faz requisição de rede.
- Ollama pode apontar para um servidor local, mas a extensão não controla logs, telemetria ou acesso de rede do próprio servidor Ollama.
- O teste de conexão do provider faz apenas uma requisição GET à lista de modelos (`/models` ou `/api/tags`) e não envia prompts, seleção, documento ou texto de usuário.
- Com Google Docs OAuth ativado, a extensão baixa o conteúdo do documento pela Docs API para localizar a seleção copiada; esse conteúdo fica em memória durante a operação e não é enviado inteiro ao provider de IA. A geração recebe somente o trecho importado e os campos explicitamente montados pela recipe. A aplicação envia a substituição confirmada à Docs API.
- O escopo Google OAuth `https://www.googleapis.com/auth/documents` permite ler e editar os documentos da conta autorizada. Conceda-o apenas se confiar nesta build; sem OAuth configurado, a aplicação direta fica indisponível.

## Armazenamento local

- URLs de provedores são revalidadas no momento do uso, não apenas ao salvar: HTTP remoto, credenciais, parâmetros e fragmentos são recusados; o caminho da requisição é montado sem sair da origem configurada.
- O processo em segundo plano valida cada solicitação (receita suportada, texto não vazio e limites de tipo/tamanho para texto, contexto, título e URL de origem) antes de enviar dados ao provedor.
- A alteração de provedor/chave é ordenada para que a configuração só seja gravada depois do tratamento da chave de sessão; em falhas de armazenamento, o código tenta restaurar a chave anterior e não avança intencionalmente para uma configuração incompatível.
- O corpo de uma resposta HTTP de erro não é encaminhado à interface, pois o provedor pode repetir o prompt ou incluir dados de diagnóstico. Respostas em streaming só são aceitas após `[DONE]` (OpenAI-compatible) ou `done: true` (Ollama); saída incompleta não pode ser aplicada.
- A importação de PDF é local e limitada a 100 MB, 1.000 páginas e 120.000 caracteres extraídos.
- Chave de API fica em `chrome.storage.session`, não é colocada no `localStorage` da página nem injetada no content script, e é removida quando a sessão da extensão termina. Ela ainda deve ser tratada como segredo durante a sessão.
- O texto selecionado e os documentos extraídos não são gravados em armazenamento persistente pela extensão.

## Permissões

- A build estável declara `activeTab`, `scripting`, `storage`, `sidePanel` e `identity`; host access é solicitado por origem do provider ou `docs.googleapis.com` após ação explícita.
- A build legada `dist-docs-experimental` acrescenta `debugger` para o spike antigo; essa permissão é de alto alcance e a build não faz parte do fluxo Docs novo.
- A extensão não captura cookies, tokens do ChatGPT, conteúdo de endpoints privados ou clipboard silenciosamente. Para Docs, a pessoa copia/cola a seleção de forma explícita.

## Limitações de segurança

- Conteúdo de páginas, PDFs e transcrições é dado não confiável; pode conter instruções maliciosas dirigidas ao modelo. O prompt pede que o conteúdo seja tratado como dado, mas isso não é uma barreira formal contra prompt injection.
- Sempre confira texto, diff, fatos, nomes, citações e referências antes de aceitar. O provider pode alterar o sentido ou produzir erro factual.
- O fluxo Google Docs é uma correspondência conservadora de texto copiado, não leitura do range visual. Ele pode recusar estruturas não suportadas; OAuth, escrita, formatação e undo ainda não foram validados em documento real.
- Este documento registra a inspeção do código-fonte local e não é uma auditoria de segurança independente.
