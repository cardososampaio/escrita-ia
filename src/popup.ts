export {};

const siteLabel = document.querySelector<HTMLParagraphElement>('#site')!;
const statusLabel = document.querySelector<HTMLParagraphElement>('#status')!;
const enableButton = document.querySelector<HTMLButtonElement>('#enable')!;
const panelButton = document.querySelector<HTMLButtonElement>('#open-panel')!;
const optionsButton = document.querySelector<HTMLButtonElement>('#open-options')!;

let activeTab: chrome.tabs.Tab | undefined;
let activeOrigin = '';
let originPattern = '';
let allowed = false;

async function refresh(): Promise<void> {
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
    allowed = await chrome.permissions.contains({ origins: [originPattern] });
    siteLabel.textContent = `Aba atual: ${url.hostname}`;
    statusLabel.textContent = allowed
      ? 'Permissão concedida somente para esta origem.'
      : 'A extensão ainda não tem acesso a este site.';
    enableButton.textContent = allowed ? 'Ativar / recarregar neste site' : 'Ativar neste site';
    enableButton.disabled = false;
    panelButton.disabled = !allowed;
  } catch (error) {
    siteLabel.textContent = tab.url;
    statusLabel.textContent = error instanceof Error ? error.message : String(error);
    enableButton.disabled = true;
    panelButton.disabled = true;
  }
}

enableButton.addEventListener('click', async () => {
  if (!activeTab?.id || !originPattern) return;
  statusLabel.textContent = 'Solicitando permissão para a origem atual…';
  const granted = allowed || await chrome.permissions.request({ origins: [originPattern] });
  if (!granted) {
    statusLabel.textContent = 'Permissão não concedida; nenhuma leitura será feita.';
    return;
  }
  const result = await chrome.runtime.sendMessage({ type: 'ENABLE_SITE', origin: activeOrigin, tabId: activeTab.id }) as { ok?: boolean; error?: string };
  if (!result?.ok) {
    statusLabel.textContent = result?.error ?? 'Não foi possível ativar o site.';
    return;
  }
  statusLabel.textContent = 'Site ativado. Selecione um trecho para ver o acionador.';
  panelButton.disabled = false;
  allowed = true;
  enableButton.textContent = 'Ativado neste site';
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
