export {};

const siteLabel = document.querySelector<HTMLParagraphElement>('#site')!;
const statusLabel = document.querySelector<HTMLParagraphElement>('#status')!;
const providerLabel = document.querySelector<HTMLParagraphElement>('#provider')!;
const usage = document.querySelector<HTMLParagraphElement>('#usage')!;
const enableButton = document.querySelector<HTMLButtonElement>('#enable')!;
const disableButton = document.querySelector<HTMLButtonElement>('#disable')!;
const panelButton = document.querySelector<HTMLButtonElement>('#open-panel')!;
const optionsButton = document.querySelector<HTMLButtonElement>('#open-options')!;

let activeTab: chrome.tabs.Tab | undefined;
let activeOrigin = '';
let originPattern = '';
let allowed = false;
let isDocs = false;

function showUsage(): void {
  usage.hidden = false;
  usage.textContent = isDocs
    ? 'No Google Docs: selecione o trecho; o botão “✦ Revisar com IA” aparece. Escolha a ação e use “Substituir no Docs”. Ctrl+Z desfaz.'
    : 'Selecione um trecho: o botão “✦ Revisar com IA” aparece ao lado da seleção.';
}

async function refresh(): Promise<void> {
  try {
    const summary = await chrome.runtime.sendMessage({ type: 'GET_PROVIDER_SUMMARY' }) as { configured?: boolean; label?: string; model?: string } | undefined;
    providerLabel.textContent = summary?.configured
      ? `Provedor: ${summary.label}${summary.model ? ` · ${summary.model}` : ''}`
      : 'Provedor: não configurado (clique em “Configurar provedor e chave”).';
  } catch {
    providerLabel.textContent = 'Provedor: indisponível.';
  }
  try {
    const commands = await chrome.commands.getAll();
    const shortcut = commands.find((command) => command.name === 'open-assistant')?.shortcut;
    document.querySelector('#shortcut')!.textContent = shortcut || 'não definido';
  } catch { /* commands indisponível */ }

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  activeTab = tab;
  if (!tab?.id || !tab.url) {
    siteLabel.textContent = 'A aba atual não está disponível.';
    statusLabel.textContent = 'Abra uma página HTTP ou HTTPS.';
    enableButton.disabled = true;
    panelButton.disabled = true;
    return;
  }
  try {
    const url = new URL(tab.url);
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Este tipo de página é protegido pelo Chrome.');
    activeOrigin = url.origin;
    originPattern = `${url.origin}/*`;
    isDocs = url.hostname === 'docs.google.com';
    allowed = await chrome.permissions.contains({ origins: [isDocs ? 'https://docs.google.com/document/*' : originPattern] });
    siteLabel.textContent = `Aba atual: ${isDocs ? 'Google Docs' : url.hostname}`;
    statusLabel.textContent = isDocs ? 'Ativo automaticamente nos documentos do Google Docs. Se acabou de instalar, recarregue a aba (F5).' : allowed ? 'Ativo neste site.' : 'Ainda não ativado neste site.';
    enableButton.hidden = isDocs;
    if (isDocs) { panelButton.disabled = false; disableButton.hidden = true; showUsage(); return; }
    enableButton.textContent = allowed ? 'Recarregar neste site' : 'Ativar neste site';
    enableButton.disabled = false;
    panelButton.disabled = !allowed;
    disableButton.hidden = !allowed;
    if (allowed) showUsage();
  } catch (error) {
    siteLabel.textContent = tab.url;
    statusLabel.textContent = error instanceof Error ? error.message : String(error);
    enableButton.disabled = true;
    panelButton.disabled = true;
  }
}

enableButton.addEventListener('click', async () => {
  if (!activeTab?.id || !originPattern) return;
  statusLabel.textContent = 'Solicitando permissão para este site…';
  const granted = allowed || await chrome.permissions.request({ origins: [originPattern] });
  if (!granted) {
    statusLabel.textContent = 'Permissão não concedida; nada será lido.';
    return;
  }
  const result = await chrome.runtime.sendMessage({ type: 'ENABLE_SITE', origin: activeOrigin, tabId: activeTab.id }) as { ok?: boolean; error?: string };
  if (!result?.ok) {
    statusLabel.textContent = result?.error ?? 'Não foi possível ativar o site.';
    return;
  }
  allowed = true;
  statusLabel.textContent = isDocs ? 'Ativado. Se o documento já estava aberto há muito tempo, recarregue a aba (F5).' : 'Ativado.';
  enableButton.textContent = 'Recarregar neste site';
  panelButton.disabled = false;
  disableButton.hidden = false;
  showUsage();
});

disableButton.addEventListener('click', async () => {
  const result = await chrome.runtime.sendMessage({ type: 'DISABLE_SITE', origin: activeOrigin }) as { ok?: boolean; error?: string };
  statusLabel.textContent = result?.ok ? 'Desativado. Recarregue a aba para remover o botão.' : result?.error ?? 'Falha ao desativar.';
  if (result?.ok) {
    allowed = false;
    disableButton.hidden = true;
    usage.hidden = true;
    enableButton.textContent = 'Ativar neste site';
  }
});

panelButton.addEventListener('click', async () => {
  try {
    if (activeTab?.id) await chrome.sidePanel.open({ tabId: activeTab.id });
  } catch {
    await chrome.tabs.create({ url: chrome.runtime.getURL('panel.html') });
  }
});

optionsButton.addEventListener('click', () => { void chrome.runtime.openOptionsPage(); });
void refresh();
