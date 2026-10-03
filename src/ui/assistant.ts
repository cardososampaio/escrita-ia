import { diffWords } from 'diff';
import { getRecipe, listMenuRecipes, type RecipeId, type RecipeInput } from '../recipes/catalog.js';
import { composeInsertBelow, extractRevisedText, matchEdgeWhitespace, stripRevisionTags } from '../recipes/output.js';
import { copyText } from './clipboard.js';
import { fetchCustomPrompts, fetchProviderSummary, startGeneration } from './generation.js';
import { placeNear, type UiRoot } from './root.js';

export interface ApplyFeedback {
  ok: boolean;
  message: string;
}

/** Uma seleção capturada num editor, independente de qual editor seja. */
export interface EditSession {
  text: string;
  context: string;
  sourceUrl: string;
  pageTitle?: string;
  /** Rótulo do editor de origem, exibido no painel. */
  editorLabel: string;
  canApply: boolean;
  applyLabel: string;
  /** Aviso exibido antes da aplicação (formatação, página somente leitura…). */
  warning: string | null;
  /** Mantém o foco no editor de origem ao abrir (necessário no Google Docs). */
  keepEditorFocus: boolean;
  isValid(): boolean;
  invalidReason(): string | null;
  apply(text: string): Promise<ApplyFeedback>;
  /** Chamado depois de copiar a sugestão; pode devolver a instrução de colagem. */
  afterCopy?(): string | null;
  subscribe?(listener: () => void): () => void;
}

export interface AssistantOptions {
  ui: UiRoot;
  anchor: DOMRect | null;
  session: EditSession | null;
  /** Explica por que não há seleção (modo de colagem manual). */
  manualHint?: string;
  makeManualSession?(text: string): EditSession;
  onClose(): void;
  onOpenOptions(): void;
}

export interface AssistantHandle {
  readonly element: HTMLElement;
  close(): void;
  setSession(session: EditSession): void;
  hasSession(): boolean;
  isBusy(): boolean;
}

type Tab = 'final' | 'diff';

function el<K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, props: Partial<HTMLElementTagNameMap[K]> & { className?: string } = {}, ...children: Array<Node | string>): HTMLElementTagNameMap[K] {
  const element = doc.createElement(tag);
  Object.assign(element, props);
  for (const child of children) element.append(child);
  return element;
}

export function openAssistant(options: AssistantOptions): AssistantHandle {
  const { ui } = options;
  const doc = ui.host.ownerDocument;
  const view = doc.defaultView!;
  let session = options.session;
  let unsubscribe: (() => void) | null = null;
  let cancelGeneration: (() => void) | null = null;
  let busy = false;
  let startedAt = 0;
  let waitTimer: ReturnType<typeof setInterval> | null = null;
  let waitLabel = 'Aguardando o modelo…';
  const seconds = (): string => ((performance.now() - startedAt) / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  const stopTimer = (): void => { if (waitTimer) clearInterval(waitTimer); waitTimer = null; };
  let closed = false;
  let chosenRecipe: RecipeId | null = null;
  let lastInput: RecipeInput | null = null;
  let rawOutput = '';
  let finalText = '';
  let outputMode: 'revision' | 'analysis' = 'revision';
  let activeTab: Tab = 'final';
  let completed = false;
  let applying = false;
  let diffFrame = 0;

  const panel = el(doc, 'section', { className: 'panel' });
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Assistente de escrita');

  const providerChip = el(doc, 'span', { className: 'chip', textContent: 'Provedor…' });
  const closeButton = el(doc, 'button', { type: 'button', className: 'icon-button close', textContent: '✕' });
  closeButton.setAttribute('aria-label', 'Fechar');
  closeButton.title = 'Fechar (Esc)';
  const head = el(doc, 'header', { className: 'head' }, el(doc, 'h2', { textContent: '✦ Escrita IA' }), providerChip, closeButton);

  const originalSummary = el(doc, 'summary');
  const originalText = el(doc, 'pre', { className: 'original-text' });
  const originalBox = el(doc, 'details', { className: 'original' }, originalSummary, originalText);

  const manualArea = el(doc, 'textarea');
  manualArea.setAttribute('aria-label', 'Trecho para revisar');
  manualArea.placeholder = 'Cole aqui o trecho que deseja revisar';
  const manualHint = el(doc, 'p', { className: 'hint' });
  const manualBox = el(doc, 'div', { className: 'manual' }, manualHint, manualArea);

  const warning = el(doc, 'div', { className: 'warning' });
  warning.hidden = true;

  const askInput = el(doc, 'input', { type: 'text', placeholder: 'Peça qualquer coisa… (ex.: deixe mais direto)' });
  askInput.setAttribute('aria-label', 'Instrução livre');
  askInput.maxLength = 2000;
  const askButton = el(doc, 'button', { type: 'button', textContent: 'Enviar' });
  const ask = el(doc, 'div', { className: 'ask' }, askInput, askButton);

  const reviseRecipes = el(doc, 'div', { className: 'recipes' });
  const analysisRecipes = el(doc, 'div', { className: 'recipes' });
  const analyses = el(doc, 'details', { className: 'analyses' }, el(doc, 'summary', { textContent: 'Análises críticas (não alteram o texto)' }), analysisRecipes);
  const recipeButtons = new Map<RecipeId, HTMLButtonElement>();
  for (const recipe of listMenuRecipes()) {
    const button = el(doc, 'button', { type: 'button', textContent: recipe.label, title: recipe.description });
    button.addEventListener('click', () => generate(recipe.id, {}));
    recipeButtons.set(recipe.id, button);
    (recipe.group === 'revisar' ? reviseRecipes : analysisRecipes).append(button);
  }
  const actionsBlock = el(doc, 'div', {}, el(doc, 'div', { className: 'group-label', textContent: 'Revisar' }), reviseRecipes);
  const customRecipes = el(doc, 'div', { className: 'recipes' });
  const customBlock = el(doc, 'div', {}, el(doc, 'div', { className: 'group-label', textContent: 'Meus comandos' }), customRecipes);
  customBlock.hidden = true;
  const customButtons: HTMLButtonElement[] = [];

  const status = el(doc, 'div', { className: 'status' });
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');

  const tabFinal = el(doc, 'button', { type: 'button', textContent: 'Texto final' });
  const tabDiff = el(doc, 'button', { type: 'button', textContent: 'Diferenças' });
  tabFinal.setAttribute('role', 'tab');
  tabDiff.setAttribute('role', 'tab');
  const tabs = el(doc, 'div', { className: 'tabs' }, tabFinal, tabDiff);
  tabs.setAttribute('role', 'tablist');
  const output = el(doc, 'div', { className: 'output' });
  output.setAttribute('aria-label', 'Sugestão');
  output.tabIndex = 0;

  const applyButton = el(doc, 'button', { type: 'button', className: 'apply', textContent: 'Substituir' });
  applyButton.title = 'Substituir o trecho selecionado (Ctrl+Enter)';
  const copyButton = el(doc, 'button', { type: 'button', className: 'copy', textContent: 'Copiar' });
  const againButton = el(doc, 'button', { type: 'button', className: 'again', textContent: 'Gerar novamente' });
  const shorterButton = el(doc, 'button', { type: 'button', textContent: 'Mais curto' });
  const formalButton = el(doc, 'button', { type: 'button', textContent: 'Mais formal' });
  const belowButton = el(doc, 'button', { type: 'button', className: 'below', textContent: 'Colar abaixo' });
  belowButton.title = 'Mantém o original e insere a sugestão em uma nova linha logo abaixo dele';
  const actions = el(doc, 'div', { className: 'actions' }, applyButton, belowButton, copyButton, againButton, shorterButton, formalButton);
  const result = el(doc, 'div', { className: 'result' }, tabs, output, actions);
  result.hidden = true;
  const footer = el(doc, 'p', { className: 'hint', textContent: 'Nada é alterado sem clicar em “Substituir”. Ctrl+Z desfaz no editor.' });

  const body = el(doc, 'div', { className: 'body' }, originalBox, manualBox, warning, ask, actionsBlock, customBlock, analyses, status, result, footer);
  panel.append(head, body);
  ui.layer.append(panel);

  // No Google Docs, nenhum clique nos botões pode tirar o foco do documento.
  panel.addEventListener('mousedown', (event) => {
    const target = event.target as HTMLElement | null;
    if (session?.keepEditorFocus && target?.closest('button, summary')) event.preventDefault();
  });

  const setStatus = (text: string, isError = false): void => {
    status.textContent = text;
    status.classList.toggle('error', isError);
  };

  const renderOutput = (): void => {
    view.cancelAnimationFrame(diffFrame);
    diffFrame = 0;
    output.replaceChildren();
    tabFinal.setAttribute('aria-selected', String(activeTab === 'final'));
    tabDiff.setAttribute('aria-selected', String(activeTab === 'diff'));
    if (activeTab === 'diff' && outputMode === 'revision' && session) {
      for (const part of diffWords(session.text, finalText)) {
        if (part.added) output.append(el(doc, 'ins', { textContent: part.value }));
        else if (part.removed) output.append(el(doc, 'del', { textContent: part.value }));
        else output.append(part.value);
      }
    } else {
      output.textContent = finalText;
    }
  };
  const scheduleRender = (): void => {
    if (diffFrame) return;
    diffFrame = view.requestAnimationFrame(() => { diffFrame = 0; renderOutput(); });
  };

  const refreshControls = (): void => {
    const hasSession = Boolean(session);
    const valid = session?.isValid() ?? false;
    const hasOutput = completed && Boolean(finalText.trim());
    for (const button of recipeButtons.values()) {
      button.disabled = !hasSession || busy;
      button.classList.toggle('active', button === recipeButtons.get(chosenRecipe as RecipeId));
    }
    for (const button of customButtons) button.disabled = !hasSession || busy;
    askInput.disabled = !hasSession || busy;
    askButton.disabled = !hasSession || busy;
    const revision = outputMode === 'revision';
    tabs.hidden = !revision;
    applyButton.hidden = !revision || !session?.canApply;
    applyButton.textContent = session?.applyLabel ?? 'Substituir';
    applyButton.disabled = !hasOutput || !valid || applying || busy;
    belowButton.hidden = applyButton.hidden;
    belowButton.disabled = applyButton.disabled;
    copyButton.disabled = !hasOutput;
    copyButton.textContent = revision ? 'Copiar' : 'Copiar análise';
    againButton.disabled = busy || !chosenRecipe;
    againButton.textContent = busy ? 'Parar' : 'Gerar novamente';
    againButton.disabled = !chosenRecipe;
    shorterButton.hidden = !revision;
    formalButton.hidden = !revision;
    shorterButton.disabled = !hasOutput || busy;
    formalButton.disabled = !hasOutput || busy;
    if (hasSession && !valid && session) {
      warning.hidden = false;
      const why = session.invalidReason();
      warning.textContent = `A seleção mudou${why ? ` (${why})` : ''}. Para substituir, selecione o trecho de novo e reabra o assistente. Você ainda pode copiar a sugestão.`;
    } else if (session?.warning) {
      warning.hidden = false;
      warning.textContent = session.warning;
    } else {
      warning.hidden = true;
    }
  };

  const showSession = (): void => {
    unsubscribe?.();
    unsubscribe = null;
    if (!session) {
      originalBox.hidden = true;
      manualBox.hidden = false;
      manualHint.textContent = options.manualHint ?? 'Cole o trecho para revisar.';
      setStatus('');
      refreshControls();
      return;
    }
    manualBox.hidden = true;
    originalBox.hidden = false;
    const count = session.text.length;
    originalSummary.textContent = `${session.editorLabel} · trecho selecionado (${count.toLocaleString('pt-BR')} caractere${count === 1 ? '' : 's'})`;
    originalText.textContent = session.text;
    unsubscribe = session.subscribe?.(() => refreshControls()) ?? null;
    if (!chosenRecipe) setStatus('Escolha uma ação ou escreva uma instrução.');
    refreshControls();
  };

  function generate(recipeId: RecipeId, extra: Pick<RecipeInput, 'instruction' | 'previousOutput'>): void {
    if (!session) return;
    cancelGeneration?.();
    chosenRecipe = recipeId;
    outputMode = getRecipe(recipeId).outputMode;
    activeTab = 'final';
    lastInput = { text: session.text, context: session.context, sourceUrl: session.sourceUrl, pageTitle: session.pageTitle, ...extra };
    rawOutput = '';
    finalText = '';
    completed = false;
    busy = true;
    result.hidden = false;
    renderOutput();
    setStatus('Conectando ao provedor…');
    refreshControls();
    stopTimer();
    startedAt = performance.now();
    waitLabel = 'Aguardando o modelo…';
    waitTimer = setInterval(() => {
      if (busy && !rawOutput) setStatus(`${waitLabel} ${seconds()} s`);
    }, 500);
    cancelGeneration = startGeneration(recipeId, lastInput, {
      onStatus: (text) => { waitLabel = text; setStatus(`${text} ${seconds()} s`); },
      onToken: (token) => {
        rawOutput += token;
        finalText = outputMode === 'revision' ? stripRevisionTags(rawOutput) : rawOutput;
        setStatus(`Gerando… ${seconds()} s`);
        scheduleRender();
      },
      onDone: (text) => {
        stopTimer();
        const took = seconds();
        busy = false;
        cancelGeneration = null;
        completed = true;
        const raw = text || rawOutput;
        let structured = true;
        if (outputMode === 'revision' && session) {
          const extracted = extractRevisedText(raw);
          structured = extracted.structured;
          finalText = matchEdgeWhitespace(session.text, extracted.text);
        } else {
          finalText = raw.trim();
        }
        renderOutput();
        if (!finalText.trim()) setStatus('O provedor retornou uma resposta vazia.', true);
        else if (outputMode === 'analysis') setStatus(`Análise pronta em ${took} s. O texto do documento não será alterado.`);
        else if (!structured) setStatus(`Pronto em ${took} s, mas o modelo não usou o formato esperado. Confira se não há comentários misturados ao texto antes de substituir.`, true);
        else setStatus(session?.canApply ? `Pronto em ${took} s. Revise a sugestão e as diferenças antes de substituir.` : `Pronto em ${took} s. Revise e copie a sugestão.`);
        refreshControls();
        if (session?.canApply && outputMode === 'revision' && !session.keepEditorFocus) applyButton.focus({ preventScroll: true });
      },
      onError: (message) => {
        stopTimer();
        busy = false;
        cancelGeneration = null;
        completed = false;
        setStatus(message, true);
        if (/configur|chave|provedor válido/i.test(message)) offerOptions();
        refreshControls();
      }
    });
  }

  const offerOptions = (): void => {
    const link = el(doc, 'button', { type: 'button', textContent: 'Abrir configurações' });
    link.style.marginLeft = '6px';
    link.addEventListener('click', () => options.onOpenOptions());
    status.append(link);
  };

  const runCustom = (): void => {
    const instruction = askInput.value.trim();
    if (!instruction) {
      setStatus('Escreva uma instrução.', true);
      askInput.focus();
      return;
    }
    generate('custom', { instruction });
  };
  askButton.addEventListener('click', runCustom);
  askInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      runCustom();
    }
  });

  manualArea.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && manualArea.value.trim() && options.makeManualSession) {
      event.preventDefault();
      handle.setSession(options.makeManualSession(manualArea.value));
    }
  });
  manualArea.addEventListener('input', () => {
    if (manualArea.value.trim() && options.makeManualSession) {
      const text = manualArea.value;
      session = options.makeManualSession(text);
      // Mantém a área de colagem visível enquanto o usuário edita.
      originalBox.hidden = true;
      refreshControls();
    }
  });

  tabFinal.addEventListener('click', () => { activeTab = 'final'; renderOutput(); });
  tabDiff.addEventListener('click', () => { activeTab = 'diff'; renderOutput(); });

  againButton.addEventListener('click', () => {
    if (busy) {
      cancelGeneration?.();
      cancelGeneration = null;
      stopTimer();
      busy = false;
      setStatus('Geração interrompida.');
      refreshControls();
      return;
    }
    if (chosenRecipe && lastInput) generate(chosenRecipe, { instruction: lastInput.instruction });
  });
  shorterButton.addEventListener('click', () => generate('concise', { previousOutput: finalText }));
  formalButton.addEventListener('click', () => generate('formal', { previousOutput: finalText }));

  copyButton.addEventListener('click', async () => {
    const copied = await copyText(finalText, ui.layer);
    if (!copied) {
      setStatus('O navegador bloqueou a cópia. Selecione o texto da sugestão e copie manualmente.', true);
      return;
    }
    const hint = session?.afterCopy?.() ?? null;
    setStatus(hint ?? 'Copiado.');
  });

  const apply = async (mode: 'replace' | 'below' = 'replace'): Promise<void> => {
    if (!session || applyButton.disabled || applyButton.hidden) return;
    applying = true;
    refreshControls();
    setStatus('Aplicando…');
    let feedback: ApplyFeedback;
    try {
      feedback = await session.apply(mode === 'below' ? composeInsertBelow(session.text, finalText) : finalText);
      if (feedback.ok && mode === 'below') feedback = { ok: true, message: 'Sugestão colada abaixo do original. Ctrl+Z desfaz.' };
    } catch (error) {
      feedback = { ok: false, message: error instanceof Error ? error.message : 'Falha ao aplicar a sugestão.' };
    }
    applying = false;
    if (feedback.ok) {
      ui.toast(feedback.message);
      handle.close();
      return;
    }
    setStatus(feedback.message, true);
    refreshControls();
  };
  applyButton.addEventListener('click', () => { void apply(); });
  belowButton.addEventListener('click', () => { void apply('below'); });

  panel.addEventListener('keydown', (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      handle.close();
      return;
    }
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && event.target !== manualArea) {
      event.preventDefault();
      void apply();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = Array.from(panel.querySelectorAll<HTMLElement>('button:not([disabled]):not([hidden]), input:not([disabled]), textarea:not([disabled]), summary, [tabindex="0"]'))
      .filter((element) => element.offsetParent !== null || element === doc.activeElement);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) return;
    const active = ui.root.activeElement;
    if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  });
  closeButton.addEventListener('click', () => handle.close());

  const handle: AssistantHandle = {
    element: panel,
    close() {
      if (closed) return;
      closed = true;
      cancelGeneration?.();
      stopTimer();
      unsubscribe?.();
      view.cancelAnimationFrame(diffFrame);
      panel.remove();
      options.onClose();
    },
    setSession(next) {
      session = next;
      chosenRecipe = null;
      completed = false;
      finalText = '';
      result.hidden = true;
      showSession();
    },
    hasSession: () => Boolean(session),
    isBusy: () => busy
  };

  showSession();
  placeNear(panel, options.anchor, doc, 'top-right');
  void fetchCustomPrompts().then((prompts) => {
    if (closed || !prompts.length) return;
    for (const prompt of prompts) {
      const button = el(doc, 'button', { type: 'button', textContent: prompt.label, title: prompt.instruction });
      button.addEventListener('click', () => generate(prompt.mode === 'analysis' ? 'custom-analysis' : 'custom', { instruction: prompt.instruction }));
      customButtons.push(button);
      customRecipes.append(button);
    }
    customBlock.hidden = false;
    refreshControls();
    placeNear(panel, options.anchor, doc, 'top-right');
  });
  void fetchProviderSummary().then((summary) => {
    if (closed) return;
    if (!summary || !summary.configured) {
      providerChip.textContent = 'Sem provedor';
      providerChip.title = 'Configure um provedor nas opções da extensão.';
      if (!chosenRecipe) {
        setStatus('Configure um provedor de IA para gerar sugestões.', true);
        offerOptions();
      }
      return;
    }
    providerChip.textContent = summary.model ? `${summary.label} · ${summary.model}` : summary.label;
    providerChip.title = summary.local ? 'O texto é processado localmente.' : `O trecho será enviado para ${summary.label}.`;
    providerChip.classList.toggle('local', summary.local);
  });
  if (!session?.keepEditorFocus) {
    if (session) (recipeButtons.values().next().value as HTMLButtonElement | undefined)?.focus({ preventScroll: true });
    else manualArea.focus({ preventScroll: true });
  }
  return handle;
}
