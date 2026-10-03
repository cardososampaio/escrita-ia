# Instalação e primeiro uso

## 1. Gerar a extensão

Requisitos: Node.js 22+ e Chrome/Chromium 125+. Na pasta do projeto:

```bash
npm install
npm run build
```

O comando gera a pasta `dist/`.

## 2. Carregar no Chrome

1. Abra `chrome://extensions`.
2. Ative **Modo do desenvolvedor** (canto superior direito).
3. Clique em **Carregar sem compactação** e selecione `C:\Users\cardo\Desktop\extensao_escrita\dist`.
4. Fixe o ícone ✦ na barra (ícone de quebra-cabeça → alfinete).

Depois de um novo `npm run build`, clique em **↻ Recarregar** no cartão da extensão em `chrome://extensions` e recarregue as abas abertas.

## 3. Configurar o provedor de IA

As opções abrem na primeira instalação. Depois, use o ícone da extensão → **Configurar provedor e chave**.

1. Escolha o provedor: Ollama (local), Ollama Cloud (chave em ollama.com/settings/keys), OpenAI, Anthropic, Gemini, OpenRouter, Groq, Mistral, DeepSeek, LM Studio ou "Outro endpoint compatível com OpenAI".
2. Cole sua chave de API. O link "Onde obter uma chave" leva à página do provedor.
3. Clique em **Listar modelos** e escolha na lista "Modelo" (ou "Outro ID" para digitar).
   Deixe **Respostas rápidas** marcado: revisões não precisam do “raciocínio” do modelo, que pode multiplicar o tempo de espera.
4. Opcional: marque **Lembrar a chave neste computador** para não precisar colá-la de novo ao reabrir o navegador.
5. Clique em **Salvar**. O Chrome pede permissão só para o endereço do provedor.
6. **Testar conexão** confirma o acesso sem enviar nenhum texto seu.

Para usar IA local, instale o [Ollama](https://ollama.com); nenhuma configuração extra é necessária. Os modelos `:cloud` do seu Ollama local (após `ollama signin`) também funcionam pelo preset "Ollama (local)".

## 4. Ativar nos sites

**Google Docs não precisa de ativação**: a extensão já funciona nos documentos. Recarregue (F5) as abas do Docs que estavam abertas antes da instalação.

Nos demais sites onde quiser usar a extensão, clique no ícone ✦ e em **Ativar neste site**. A permissão vale só para aquele site e pode ser removida no mesmo menu (**Desativar neste site**).

Sem ativar, o atalho `Ctrl+Shift+Y` e o menu do botão direito funcionam pontualmente na aba atual.

## 5. Usar

**Google Docs**
1. Selecione o trecho (mouse ou Shift+setas). Aparece o botão **✦ Revisar com IA**.
2. Clique e escolha uma ação, ou escreva uma instrução ("deixe mais direto") e pressione Enter.
3. Confira o **Texto final** e as **Diferenças**. Use "Mais curto" ou "Mais formal" para refinar.
4. Clique em **Substituir no Docs** ou em **Colar abaixo** (mantém o original e insere a sugestão na linha de baixo). Para desfazer, Ctrl+Z.

Se você mexer no documento enquanto o painel está aberto, a substituição é bloqueada por segurança. Selecione de novo e reabra o painel. "Copiar" continua disponível: a sugestão vai para a área de transferência e o foco volta ao documento para você colar com Ctrl+V.

**Outros sites:** selecione o texto num campo ou editor e use o botão **✦ Revisar com IA**. Em páginas que não são editores, a revisão pode ser copiada.

**Espaço de leitura:** ícone ✦ → **Abrir espaço de leitura**, para resumir ou analisar a página atual, uma transcrição do YouTube ou um PDF local.

## 6. Atalho

O padrão é `Ctrl+Shift+Y`. Para mudar, abra as opções → "alterar atalho", ou acesse `chrome://extensions/shortcuts`.
