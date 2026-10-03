# Instalação e primeiro uso

## 1. Preparar a build estável

Requisitos: Node.js, npm e Chrome/Chromium com mínimo declarado **125** (piso do PDF.js legacy; esta extensão não foi executada especificamente no Chrome 125).

Na pasta `extensao_escrita`, execute:

```bash
npm install
npm run build
```

Isso gera `dist/`, a pasta que deve ser carregada sem compactação no Chrome. Não execute o build experimental se não estiver disposto a conceder uma permissão adicional de debugger.

## 2. Carregar manualmente

1. Abra `chrome://extensions`.
2. Ative **Modo do desenvolvedor**.
3. Clique em **Carregar sem compactação**.
4. Selecione `C:\Users\cardo\Desktop\extensao_escrita\dist`.
5. Fixe o ícone da extensão, se desejar.

A extensão não foi instalada automaticamente pelo agente.

## 3. Habilitar uma origem

Abra uma página HTTP/HTTPS, clique no ícone da extensão e escolha **Ativar neste site**. A permissão é para aquela origem; repita para cada site desejado. Após ativar, selecione um trecho editável para abrir **Revisar com IA**.

## 4. Configurar modelo

Clique em **Configurar provedor**:

- Ollama: informe URL base (padrão local `http://127.0.0.1:11434`) e o identificador exato do modelo.
- OpenAI-compatible: informe endpoint base, modelo e, se exigida, chave de API. Provedores remotos devem usar HTTPS; HTTP é aceito só para loopback. Não coloque credenciais ou parâmetros na URL.

A extensão solicita permissão de rede só para o host informado. **Testar conexão** faz apenas um GET da lista de modelos (sem enviar texto/prompt). A chave é guardada em `chrome.storage.session`; será necessário digitá-la novamente após reiniciar o navegador. Não envie chaves pelo chat.

O provider de demonstração é explicitamente marcado **sem IA** e não envia texto pela rede.

## 5. Leitura de conteúdo

Abra **Espaço de leitura**:

- Página: extraia a página atual depois de autorizar a origem.
- YouTube: abra a transcrição do próprio YouTube e então leia os segmentos visíveis.
- PDF: selecione um arquivo local (até 100 MB e 1.000 páginas). O texto é extraído no navegador, limitado a 120.000 caracteres, e só segue ao provider quando você clicar em gerar.

## Google Docs

Para revisão e aplicação via API oficial, siga [`GOOGLE_DOCS_SETUP.md`](GOOGLE_DOCS_SETUP.md). O fluxo exige OAuth Client ID configurado na build, autorização explícita e Ctrl+C/Ctrl+V da seleção; ele recusa texto repetido ou revisão obsoleta. Sem OAuth, use **Copiar sugestão** e cole manualmente. A integração e o undo ainda não foram validados em documento real.

A build legada `dist-docs-experimental/` pede `debugger`, não faz parte do fluxo novo e não deve ser usada para documentos de trabalho.
