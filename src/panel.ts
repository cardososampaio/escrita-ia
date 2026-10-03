import { configurePdfWorker, extractPdfFile } from './extractors/pdf.js';
import { listMenuRecipes, type RecipeId } from './recipes/catalog.js';
import { extractTagged } from './recipes/output.js';

const status = document.querySelector<HTMLParagraphElement>('#status')!;
const titleField = document.querySelector<HTMLInputElement>('#source-title')!;
const sourceField = document.querySelector<HTMLTextAreaElement>('#source-text')!;
const resultField = document.querySelector<HTMLTextAreaElement>('#result')!;
const warning = document.querySelector<HTMLParagraphElement>('#source-warning')!;
const recipeField = document.querySelector<HTMLSelectElement>('#recipe')!;
const generateButton = document.querySelector<HTMLButtonElement>('#generate')!;
const copyButton = document.querySelector<HTMLButtonElement>('#copy-result')!;
const fileInput = document.querySelector<HTMLInputElement>('#pdf-file')!;
let sourceUrl = '';
recipeField.replaceChildren(...listMenuRecipes().map((recipe) => new Option(recipe.label, recipe.id)));
recipeField.value = 'summarize';
let activePort: chrome.runtime.Port | null = null;

function preservedSourceNotice(): string {
  return sourceField.value.trim()
    ? ' O conteúdo anterior foi preservado no campo; confira a fonte antes de gerar.'
    : '';
}

configurePdfWorker(
  chrome.runtime.getURL('assets/pdf.worker.min.mjs'),
  chrome.runtime.getURL('assets/standard_fonts/')
);

async function activeTab(): Promise<chrome.tabs.Tab | undefined> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function requestTabContent(type: 'GET_PAGE_CONTENT' | 'GET_YOUTUBE_TRANSCRIPT'): Promise<void> {
  status.textContent = 'Extraindo conteúdo da aba…';
  warning.textContent = '';
  try {
    const tab = await activeTab();
    if (!tab?.id) throw new Error('Não foi possível identificar a aba ativa.');
    const response = await chrome.tabs.sendMessage(tab.id, { type }) as {
      ok?: boolean;
      content?: { title: string; url: string; text: string; warning?: string; available?: boolean };
    };
    const content = response?.content;
    if (!content) throw new Error('O extrator não retornou conteúdo.');
    if (type === 'GET_YOUTUBE_TRANSCRIPT' && content.available === false) {
      const message = content.warning ?? 'Nenhuma transcrição visível foi encontrada.';
      warning.textContent = message;
      status.textContent = `${message}${preservedSourceNotice()}`;
      return;
    }
    titleField.value = content.title;
    sourceUrl = content.url;
    sourceField.value = content.text;
    warning.textContent = content.warning ?? '';
    status.textContent = content.text ? `Extraídos ${content.text.length.toLocaleString('pt-BR')} caracteres. Revise o conteúdo antes de enviar.` : 'Nenhum texto foi encontrado.';
  } catch (error) {
    status.textContent = error instanceof Error
      ? `${error.message} Se necessário, abra o ícone da extensão e ative o acesso para este site.${preservedSourceNotice()}`
      : `${String(error)}${preservedSourceNotice()}`;
  }
}

document.querySelector('#extract-page')?.addEventListener('click', () => { void requestTabContent('GET_PAGE_CONTENT'); });
document.querySelector('#extract-youtube')?.addEventListener('click', () => { void requestTabContent('GET_YOUTUBE_TRANSCRIPT'); });

document.querySelector('#options')?.addEventListener('click', () => { void chrome.runtime.openOptionsPage(); });

fileInput.addEventListener('change', async () => {
  const file = fileInput.files?.[0];
  if (!file) return;
  status.textContent = 'Lendo o PDF localmente…';
  warning.textContent = '';
  try {
    const extracted = await extractPdfFile(file);
    titleField.value = extracted.title;
    sourceUrl = '';
    sourceField.value = extracted.text;
    warning.textContent = extracted.truncated ? 'O texto foi limitado a 120.000 caracteres. O arquivo não foi enviado automaticamente.' : `${extracted.pageCount} página(s) extraída(s) no navegador.`;
    status.textContent = `Extraído texto de ${extracted.pageCount} página(s). Revise antes de enviar.`;
  } catch (error) {
    status.textContent = `${error instanceof Error ? error.message : String(error)}${preservedSourceNotice()}`;
  }
});

function startGeneration(): void {
  const text = sourceField.value.trim();
  if (!text) {
    status.textContent = 'Extraia ou cole algum conteúdo antes de gerar.';
    return;
  }
  activePort?.disconnect();
  resultField.value = '';
  copyButton.disabled = true;
  generateButton.disabled = true;
  status.textContent = 'Conectando ao provedor…';
  try {
    const port = chrome.runtime.connect({ name: 'generate' });
    activePort = port;
    let completed = false;
    port.onMessage.addListener((message: { type?: string; token?: string; text?: string; error?: string }) => {
      if (message.type === 'status') status.textContent = message.text ?? 'Processando…';
      if (message.type === 'token' && message.token) resultField.value += message.token;
      if (message.type === 'done') {
        completed = true;
        const raw = message.text ?? resultField.value;
        resultField.value = raw.includes('<revisao>') ? extractTagged(raw, 'revisao').text : extractTagged(raw, 'resposta').text;
        status.textContent = 'Resposta pronta. Revise; a fonte não foi alterada.';
        copyButton.disabled = !resultField.value;
        generateButton.disabled = false;
      }
      if (message.type === 'error') {
        completed = true;
        status.textContent = message.error ?? 'Falha ao gerar resposta.';
        generateButton.disabled = false;
      }
    });
    port.onDisconnect.addListener(() => {
      if (activePort === port) activePort = null;
      if (!completed && !chrome.runtime.lastError) status.textContent = 'A conexão com o provedor foi encerrada.';
      generateButton.disabled = false;
    });
    port.postMessage({
      type: 'GENERATE',
      recipeId: recipeField.value as RecipeId,
      input: { text, pageTitle: titleField.value, sourceUrl }
    });
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : String(error);
    generateButton.disabled = false;
  }
}

generateButton.addEventListener('click', startGeneration);
copyButton.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(resultField.value);
    status.textContent = 'Resultado copiado.';
  } catch {
    resultField.focus();
    resultField.select();
    status.textContent = 'Selecione o texto do resultado e use Ctrl+C.';
  }
});
