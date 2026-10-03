import { CUSTOM_PROMPTS_KEY, EXAMPLE_PROMPTS, exportCustomPromptsJson, MAX_CUSTOM_PROMPTS, normalizeCustomPrompt, normalizeCustomPrompts, parseCustomPromptsJson, type CustomPrompt } from './core/custom-prompts.js';

/** Seção "Meus comandos" da página de opções. */
export function setupCommandEditor(): void {
  const list = document.querySelector<HTMLUListElement>('#command-list');
  const form = document.querySelector<HTMLFormElement>('#command-form');
  if (!list || !form) return;
  const label = document.querySelector<HTMLInputElement>('#command-label')!;
  const instruction = document.querySelector<HTMLTextAreaElement>('#command-instruction')!;
  const mode = document.querySelector<HTMLSelectElement>('#command-mode')!;
  const status = document.querySelector<HTMLParagraphElement>('#command-status')!;
  const importInput = document.querySelector<HTMLInputElement>('#command-import')!;
  let prompts: CustomPrompt[] = [];

  const setStatus = (text: string, error = false): void => {
    status.textContent = text;
    status.classList.toggle('error', error);
    status.classList.toggle('ok', !error && Boolean(text));
  };

  const save = async (next: CustomPrompt[]): Promise<void> => {
    prompts = normalizeCustomPrompts(next);
    await chrome.storage.local.set({ [CUSTOM_PROMPTS_KEY]: prompts });
    render();
  };

  const render = (): void => {
    list.replaceChildren();
    if (!prompts.length) {
      const empty = document.createElement('li');
      empty.textContent = 'Nenhum comando ainda.';
      list.append(empty);
      return;
    }
    for (const prompt of prompts) {
      const item = document.createElement('li');
      const text = document.createElement('div');
      const name = document.createElement('strong');
      name.textContent = `${prompt.label} · ${prompt.mode === 'analysis' ? 'análise' : 'revisão'}`;
      const detail = document.createElement('small');
      detail.textContent = prompt.instruction;
      text.append(name, detail);
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'quiet';
      remove.textContent = 'Remover';
      remove.setAttribute('aria-label', `Remover ${prompt.label}`);
      remove.addEventListener('click', () => { void save(prompts.filter((entry) => entry.id !== prompt.id)).then(() => setStatus('Comando removido.')); });
      item.append(text, remove);
      list.append(item);
    }
  };

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (prompts.length >= MAX_CUSTOM_PROMPTS) {
      setStatus(`Limite de ${MAX_CUSTOM_PROMPTS} comandos atingido.`, true);
      return;
    }
    const prompt = normalizeCustomPrompt({ label: label.value, instruction: instruction.value, mode: mode.value });
    if (!prompt) {
      setStatus('Informe nome (até 60 caracteres) e instrução (até 2.000).', true);
      return;
    }
    void save([...prompts, prompt]).then(() => {
      label.value = '';
      instruction.value = '';
      setStatus(`Comando “${prompt.label}” adicionado. Ele aparece no painel em “Meus comandos”.`);
    });
  });

  document.querySelector('#command-examples')?.addEventListener('click', () => {
    const existing = new Set(prompts.map((prompt) => prompt.id));
    void save([...prompts, ...EXAMPLE_PROMPTS.filter((prompt) => !existing.has(prompt.id))]).then(() => setStatus('Exemplos adicionados.'));
  });

  document.querySelector('#command-export')?.addEventListener('click', () => {
    const blob = new Blob([exportCustomPromptsJson(prompts)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'escrita-academica-comandos.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1_000);
  });

  importInput.addEventListener('change', async () => {
    const file = importInput.files?.[0];
    importInput.value = '';
    if (!file) return;
    try {
      if (file.size > 200_000) throw new Error('Arquivo grande demais.');
      const imported = parseCustomPromptsJson(await file.text());
      const byId = new Map(prompts.map((prompt) => [prompt.id, prompt]));
      for (const prompt of imported) byId.set(prompt.id, prompt);
      await save([...byId.values()]);
      setStatus(`${imported.length} comando(s) importado(s).`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Falha ao importar.', true);
    }
  });

  void chrome.storage.local.get(CUSTOM_PROMPTS_KEY).then((value) => {
    prompts = normalizeCustomPrompts(value[CUSTOM_PROMPTS_KEY]);
    render();
  });
}
