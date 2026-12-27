# Ficha da Chrome Web Store

Textos para copiar no painel de desenvolvedor. O pacote enviado é `store/build/escrita-ia-0.4.0.zip`, gerado por `npm run package:store`.

## Aba "Detalhes do app" (Store listing)

**Nome e resumo:** vêm do pacote e não são editáveis no painel.

**Descrição detalhada** (não listar nomes de provedores: a loja trata a enumeração de marcas como spam de palavras-chave e rejeita o envio)

```text
Revise trechos de artigos, teses e projetos sem sair do Google Docs, com a IA que você escolher. Nada muda no documento sem a sua confirmação.

COMO FUNCIONA
1. Selecione um trecho no Google Docs ou em outro editor.
2. Clique em "Revisar com IA" e escolha uma ação, ou escreva a sua instrução.
3. Compare o original com a sugestão, com as diferenças marcadas.
4. Substitua o trecho, cole a sugestão abaixo dele ou apenas copie. Ctrl+Z desfaz.

AÇÕES DE REVISÃO
• Corrigir a gramática
• Melhorar a clareza e a concisão
• Deixar o texto mais formal, preservando a sua voz
• Traduzir para inglês acadêmico

AÇÕES DE ANÁLISE (não alteram o texto)
• Resumo
• Argumentos e evidências
• Coerência metodológica
• Parecer
• Auditoria de citações

Você também pode salvar os seus próprios comandos e usar o espaço de leitura para resumir e fazer perguntas sobre a página aberta, um PDF ou a transcrição de um vídeo.

VOCÊ ESCOLHE A IA
Use a chave de API do provedor de sua preferência ou um modelo de IA instalado no seu próprio computador. A lista de opções aparece nas configurações. Há também um modo de demonstração, sem IA e sem rede. A extensão é gratuita, mas o provedor pode cobrar pelo uso da sua conta.

PRIVACIDADE
A extensão não tem servidor. O texto só é enviado quando você aciona uma ação, direto do seu navegador para o provedor escolhido. O desenvolvedor não recebe nenhum dado seu.

LIMITES
No Google Docs, negrito, itálico e links dentro do trecho substituído se perdem; o painel avisa antes. A IA pode errar: confira fatos, citações e referências.

Código aberto, licença MIT. Projeto independente, sem vínculo com o Google ou com os provedores de IA citados.
```

| Campo | Valor |
|---|---|
| Categoria | Ferramentas (Tools) |
| Idioma | Português (Brasil) |
| Ícone da loja | `store/assets/icon-128.png` |
| Capturas de tela | os cinco arquivos `store/assets/screenshot-*.png`, na ordem |
| Bloco promocional pequeno | `store/assets/promo-small-440x280.png` |
| Bloco promocional de destaque | `store/assets/marquee-1400x560.png` |
| URL da página inicial | `https://cardososampaio.github.io/escrita-ia/` |
| URL de suporte | `https://github.com/cardososampaio/escrita-ia/issues` |
| Conteúdo adulto | Não |

## Aba "Privacidade"

**Finalidade única**

```text
Ajudar a revisar e analisar textos acadêmicos: o usuário seleciona ou abre um texto, pede uma revisão ou análise ao provedor de IA que ele mesmo configurou, confere o resultado e decide se o aplica.
```

**Justificativas de permissão**

`activeTab`

```text
Permite abrir o assistente na aba atual quando o usuário usa o atalho de teclado, o menu do botão direito ou o ícone da extensão, sem acesso permanente ao site.
```

`contextMenus`

```text
Adiciona o item "Revisar com IA" ao menu do botão direito quando há texto selecionado ou um campo editável.
```

`declarativeNetRequestWithHostAccess`

```text
Remove o cabeçalho Origin somente das requisições feitas pela própria extensão ao servidor de IA local do usuário (como o Ollama em 127.0.0.1), que recusa a origem chrome-extension://. Não bloqueia nem altera o tráfego de páginas da web.
```

`scripting`

```text
Insere o assistente de revisão nos sites que o usuário ativou e lê o texto da página quando ele pede um resumo no espaço de leitura. Todo o código inserido faz parte do pacote.
```

`sidePanel`

```text
Mostra o espaço de leitura, onde o usuário resume e faz perguntas sobre a página aberta ou um PDF.
```

`storage`

```text
Guarda no navegador as preferências, os comandos salvos, a lista de sites ativados, a configuração do provedor e, se o usuário quiser, a chave de API.
```

Permissão de host

```text
https://docs.google.com/document/* é necessária para ler o trecho selecionado e aplicar a revisão confirmada no Google Docs, principal uso da extensão. O acesso aos demais sites é opcional e pedido um a um, durante o uso: quando o usuário clica em "Ativar neste site" ou salva o endereço do provedor de IA. O padrão amplo em optional_host_permissions existe porque o usuário pode escolher qualquer editor da web e qualquer provedor, inclusive um servidor próprio ou local. Nenhum acesso amplo é concedido na instalação.
```

**Código remoto:** Não, não uso código remoto.

**Uso de dados:** marcar

- Informações de identificação pessoal (nome e e-mail da conta ChatGPT, guardados só no navegador);
- Informações de autenticação (chave de API e credenciais);
- Conteúdo do site (o texto que o usuário pede para revisar).

Marcar também as três declarações finais: não vender dados, não usar para fins alheios à finalidade única e não usar para análise de crédito.

**Política de privacidade:** `https://cardososampaio.github.io/escrita-ia/privacidade.html`

## Aba "Distribuição"

Gratuita, visibilidade pública, todas as regiões.

## Aba "Instruções de teste"

```text
Não é preciso conta nem chave para testar.
1. Após instalar, a página de opções abre. Em "Provedor", escolha "Demonstração (sem IA, sem rede)" e clique em "Salvar".
2. Abra um documento do Google Docs (recarregue a aba se já estava aberta) e selecione uma frase com o mouse.
3. Clique em "Revisar com IA", escolha uma ação e confira as diferenças.
4. Clique em "Substituir no documento". Ctrl+Z desfaz.

No modo de demonstração, a resposta é um texto fixo marcado como demonstração.

--- English ---
No account or API key is needed. After installing, the options page opens. Under "Provedor" (provider), choose "Demonstração (sem IA, sem rede)" and click "Salvar" (save). Open a Google Docs document (reload it if already open), select a sentence with the mouse, click "Revisar com IA", choose an action, review the diff, and click "Substituir no documento" (replace). Ctrl+Z undoes it.
```
