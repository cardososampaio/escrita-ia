import { diffWords } from 'diff';
import type { CustomPrompt } from '../core/custom-prompts.js';
import { getRecipe, listMenuRecipes, type RecipeId, type RecipeInput } from '../recipes/catalog.js';
import { composeInsertBelow, countWords, extractTagged, matchEdgeWhitespace, removeIntroducedDashes, stripResidualTags, visibleWhileStreaming } from '../recipes/output.js';
import { copyText } from './clipboard.js';
import { fetchCustomPrompts, fetchProviderSummary, startGeneration } from './generation.js';
import { icon, type IconName } from './icons.js';
import { logoElement } from './logo.js';
import { findIntroducedWords, introducedRanges } from '../recipes/style-words.js';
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
  /** Rótulo do editor de origem ("Google Docs", "Campo de texto"…). */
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

type Mode = 'revisar' | 'analisar';
type Tab = 'diff' | 'final';

/** Títulos curtos, descrições e ícones dos blocos de ação (apenas UI). */
const TILE_UI: Partial<Record<RecipeId, { title: string; sub: string; icon: IconName }>> = {
  'proofread-pt': { title: 'Corrigir gramática', sub: 'Só erros, nada mais', icon: 'checks' },
  'clarity-pt': { title: 'Melhorar clareza', sub: 'Frases mais legíveis', icon: 'focus' },
  concise: { title: 'Tornar conciso', sub: 'Corta redundâncias', icon: 'scissors' },
  'preserve-voice': { title: 'Revisão leve', sub: 'Preserva sua voz', icon: 'feather' },
  formal: { title: 'Mais formal', sub: 'Registro acadêmico', icon: 'landmark' },
  'translate-en': { title: 'Traduzir', sub: 'Para inglês acadêmico', icon: 'languages' },
  summarize: { title: 'Resumir', sub: 'Síntese do trecho', icon: 'alignLeft' },
  'argument-review': { title: 'Argumentação', sub: 'Tese e evidências', icon: 'scale' },
  'method-review': { title: 'Metodologia', sub: 'Coerência do desenho', icon: 'compass' },
  'peer-review': { title: 'Parecer crítico', sub: 'Olhar de parecerista', icon: 'clipboard' },
  'citation-audit': { title: 'Auditar citações', sub: 'Confere autores, anos e lista de referências', icon: 'quote' }
};

const MODE_DESC: Record<Mode, string> = {
  revisar: 'Gera uma nova versão para você comparar antes de substituir.',
  analisar: 'Comenta o trecho ao lado. O texto não muda.'
};

function where(editorLabel: string): string {
  if (editorLabel === 'Google Docs') return 'no Google Docs';
  if (editorLabel === 'Página') return 'na página';
  if (editorLabel === 'Texto colado') return 'colado';
  return `no ${editorLabel.charAt(0).toLowerCase()}${editorLabel.slice(1)}`;
}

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
  let closed = false;
  let applying = false;
  let mode: Mode = 'revisar';
  let chosenRecipe: RecipeId | null = null;
  let chosenTitle = '';
  let lastInput: RecipeInput | null = null;
  let rawOutput = '';
  let finalText = '';
  let outputMode: 'revision' | 'analysis' = 'revision';
  let activeTab: Tab = 'diff';
  let completed = false;
  let diffFrame = 0;
  let startedAt = 0;
  let waitTimer: ReturnType<typeof setInterval> | null = null;
  let waitLabel = 'Aguardando o modelo';
  let customPrompts: CustomPrompt[] = [];
  const seconds = (): string => ((performance.now() - startedAt) / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  const stopTimer = (): void => { if (waitTimer) clearInterval(waitTimer); waitTimer = null; };

  // ---------- Estrutura ----------
  const panel = el(doc, 'section', { className: 'panel' });
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Assistente de escrita');

  const logo = el(doc, 'div', { className: 'logo' }, logoElement(doc, 34));
  const brand = el(doc, 'h2', { className: 'brand', textContent: 'Escrita IA' });
  const providerDot = el(doc, 'span', { className: 'dot' });
  const providerName = el(doc, 'span', { className: 'name', textContent: 'Provedor' });
  const providerSep = el(doc, 'span', { className: 'sep' });
  const providerModel = el(doc, 'span', { className: 'model' });
  const providerButton = el(doc, 'button', { type: 'button', className: 'provider', title: 'Trocar provedor ou modelo' }, providerDot, providerName, providerSep, providerModel, icon(doc, 'chevronDown', 15));
  providerButton.addEventListener('click', () => options.onOpenOptions());
  const closeButton = el(doc, 'button', { type: 'button', className: 'icon-btn close', title: 'Fechar (Esc)' }, icon(doc, 'x', 18));
  closeButton.setAttribute('aria-label', 'Fechar');
  const head = el(doc, 'header', { className: 'head' }, logo, brand, providerButton, closeButton);

  // Tela inicial
  const excerptWhere = el(doc, 'span', { className: 'where' });
  const excerptMeta = el(doc, 'span', { className: 'meta mono' });
  const originalText = el(doc, 'p', { className: 'original-text serif clamp' });
  const moreLabel = el(doc, 'span', { textContent: 'Ver trecho completo' });
  const moreButton = el(doc, 'button', { type: 'button', className: 'more' }, moreLabel, icon(doc, 'chevronDown', 15));
  moreButton.setAttribute('aria-expanded', 'false');
  const warningText = el(doc, 'span');
  const warning = el(doc, 'div', { className: 'caution warning' }, icon(doc, 'alert', 17), warningText);
  warning.hidden = true;
  const excerpt = el(doc, 'section', { className: 'card excerpt' },
    el(doc, 'div', { className: 'excerpt-head' }, icon(doc, 'fileText', 16), el(doc, 'strong', { textContent: 'Trecho selecionado' }), excerptWhere, excerptMeta),
    originalText, moreButton, warning);

  const manualHint = el(doc, 'p');
  const manualArea = el(doc, 'textarea', { placeholder: 'Cole aqui o trecho que deseja revisar' });
  manualArea.setAttribute('aria-label', 'Trecho para revisar');
  const manualBox = el(doc, 'section', { className: 'card manual' }, manualHint, manualArea);

  const askInput = el(doc, 'textarea', { rows: 2, placeholder: 'Peça qualquer coisa sobre o trecho, como “deixe mais direto”' });
  askInput.setAttribute('aria-label', 'Instrução livre');
  askInput.maxLength = 2000;
  const askButton = el(doc, 'button', { type: 'button', className: 'primary send' }, 'Enviar', icon(doc, 'enter', 16));
  const ask = el(doc, 'div', { className: 'ask' }, askInput,
    el(doc, 'div', { className: 'ask-foot' }, el(doc, 'span', { className: 'mono', textContent: 'Enter envia · Shift+Enter quebra linha' }), askButton));

  const reviseRecipes = listMenuRecipes().filter((recipe) => recipe.group === 'revisar');
  const analyzeRecipes = listMenuRecipes().filter((recipe) => recipe.group === 'analisar');
  const modeTab = (target: Mode, label: string, iconName: IconName, count: number): HTMLButtonElement => {
    const button = el(doc, 'button', { type: 'button', className: 'seg' }, icon(doc, iconName, 16), label, el(doc, 'span', { className: 'count', textContent: String(count) }));
    button.setAttribute('role', 'tab');
    button.addEventListener('click', () => { mode = target; renderTiles(); });
    return button;
  };
  const reviseTab = modeTab('revisar', 'Revisar', 'pen', reviseRecipes.length);
  const analyzeTab = modeTab('analisar', 'Analisar', 'search', analyzeRecipes.length);
  const modeTabs = el(doc, 'div', { className: 'segmented' }, reviseTab, analyzeTab);
  modeTabs.setAttribute('role', 'tablist');
  modeTabs.setAttribute('aria-label', 'Tipo de ação');
  const modeDesc = el(doc, 'p', { className: 'mode-desc' });
  const tiles = el(doc, 'div', { className: 'tiles' });
  const chips = el(doc, 'div', { className: 'chips' });
  const mine = el(doc, 'div', { className: 'mine' }, el(doc, 'div', { className: 'group-label', textContent: 'Meus comandos' }), chips);
  mine.hidden = true;
  const homeStatus = el(doc, 'div', { className: 'status' });
  const home = el(doc, 'div', { className: 'scroll home' }, excerpt, manualBox, ask, modeTabs, modeDesc, tiles, mine, homeStatus);

  // Tela de resultado
  const backButton = el(doc, 'button', { type: 'button', className: 'icon-btn back', title: 'Voltar às ações' }, icon(doc, 'arrowLeft', 18));
  backButton.setAttribute('aria-label', 'Voltar');
  const eyebrow = el(doc, 'div', { className: 'eyebrow' });
  const resultTitle = el(doc, 'div', { className: 'rtitle' });
  const wordsMeta = el(doc, 'div');
  const changesMeta = el(doc, 'div');
  const resultHead = el(doc, 'div', { className: 'result-head' }, backButton, el(doc, 'div', {}, eyebrow, resultTitle), el(doc, 'div', { className: 'meta mono' }, wordsMeta, changesMeta));
  const tabDiff = el(doc, 'button', { type: 'button', className: 'seg', textContent: 'Diferenças' });
  const tabFinal = el(doc, 'button', { type: 'button', className: 'seg', textContent: 'Versão final' });
  tabDiff.setAttribute('role', 'tab');
  tabFinal.setAttribute('role', 'tab');
  const viewTabs = el(doc, 'div', { className: 'segmented' }, tabDiff, tabFinal);
  viewTabs.setAttribute('role', 'tablist');
  const legend = el(doc, 'div', { className: 'legend' }, el(doc, 'del', { textContent: 'removido' }), el(doc, 'ins', { textContent: 'incluído' }));
  const viewbar = el(doc, 'div', { className: 'viewbar' }, viewTabs, legend);
  const output = el(doc, 'div', { className: 'card output serif' });
  output.setAttribute('aria-label', 'Sugestão');
  output.tabIndex = 0;
  const status = el(doc, 'div', { className: 'status' });
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  const applyLabel = el(doc, 'span', { textContent: 'Substituir no documento' });
  const applyButton = el(doc, 'button', { type: 'button', className: 'primary apply', title: 'Substituir o trecho selecionado (Ctrl+Enter)' }, icon(doc, 'check', 18), applyLabel);
  const belowButton = el(doc, 'button', { type: 'button', className: 'secondary below', title: 'Mantém o original e insere a sugestão numa nova linha abaixo dele' }, icon(doc, 'insertBelow', 17), 'Colar abaixo');
  const copyLabel = el(doc, 'span', { textContent: 'Copiar' });
  const copyButton = el(doc, 'button', { type: 'button', className: 'secondary copy' }, icon(doc, 'copy', 17), copyLabel);
  const againButton = el(doc, 'button', { type: 'button', className: 'icon-btn boxed again', title: 'Gerar novamente' });
  againButton.setAttribute('aria-label', 'Gerar novamente');
  const row2 = el(doc, 'div', { className: 'row2' }, belowButton, copyButton);
  const actions = el(doc, 'div', { className: 'actions' }, applyButton, againButton, row2);
  const resultWarningText = el(doc, 'span');
  const resultWarning = el(doc, 'p', { className: 'caution-line' }, icon(doc, 'alert', 16), resultWarningText);
  resultWarning.hidden = true;
  const adjustInput = el(doc, 'input', { type: 'text', placeholder: 'Peça um ajuste, como “mantenha o tom mais neutro”' });
  adjustInput.setAttribute('aria-label', 'Ajuste da sugestão');
  adjustInput.maxLength = 2000;
  const adjustButton = el(doc, 'button', { type: 'button', className: 'icon-btn tint', title: 'Aplicar ajuste' }, icon(doc, 'arrowUp', 18));
  adjustButton.setAttribute('aria-label', 'Enviar ajuste');
  const adjust = el(doc, 'div', { className: 'adjust' }, adjustInput, adjustButton);
  const styleWarningText = el(doc, 'span');
  const styleWarning = el(doc, 'p', { className: 'caution-line style-warning' }, icon(doc, 'alert', 16), styleWarningText);
  styleWarning.hidden = true;
  let introduced: string[] = [];
  const result = el(doc, 'div', { className: 'scroll result' }, resultHead, viewbar, output, styleWarning, status, actions, resultWarning, adjust);
  result.hidden = true;

  // Rodapé
  const footIcon = el(doc, 'span', { className: 'foot-icon' });
  const footText = el(doc, 'span', { className: 'grow' });
  const footKeys = el(doc, 'span', { className: 'keys' }, el(doc, 'kbd', { textContent: 'Ctrl' }), ' ', el(doc, 'kbd', { textContent: 'Z' }), ' desfaz');
  const foot = el(doc, 'footer', { className: 'foot' }, footIcon, footText, footKeys);

  panel.append(head, home, result, foot);
  ui.layer.append(panel);

  // No Google Docs, cliques nos botões não podem tirar o foco do documento.
  panel.addEventListener('mousedown', (event) => {
    const target = event.target as HTMLElement | null;
    if (session?.keepEditorFocus && target?.closest('button')) event.preventDefault();
  });

  // ---------- Renderização ----------
  const setFooter = (variant: 'home' | 'result' | 'analysis'): void => {
    footIcon.replaceChildren(icon(doc, variant === 'result' ? 'undo' : 'shield', 16));
    footText.replaceChildren();
    footKeys.hidden = variant !== 'home';
    if (variant === 'result') {
      footText.append('Depois de substituir, o editor desfaz com ', el(doc, 'kbd', { textContent: 'Ctrl' }), ' ', el(doc, 'kbd', { textContent: 'Z' }));
    } else if (variant === 'analysis') {
      footText.append('Análises não alteram o documento.');
    } else {
      footText.append('Nada muda até você clicar em ', el(doc, 'b', { textContent: 'Substituir' }), '.');
    }
  };

  const setStatus = (target: HTMLElement, text: string, isError = false): void => {
    target.textContent = text;
    target.classList.toggle('error', isError);
  };

  const splitWarning = (text: string): Node[] => {
    const match = text.match(/^(.*?[.:])\s+([\s\S]*)$/);
    if (!match) return [doc.createTextNode(text)];
    return [el(doc, 'b', { textContent: match[1]! }), doc.createTextNode(` ${match[2]!}`)];
  };

  const renderTiles = (): void => {
    reviseTab.setAttribute('aria-selected', String(mode === 'revisar'));
    analyzeTab.setAttribute('aria-selected', String(mode === 'analisar'));
    modeDesc.textContent = MODE_DESC[mode];
    tiles.replaceChildren();
    const list = mode === 'revisar' ? reviseRecipes : analyzeRecipes;
    list.forEach((recipe, index) => {
      const meta = TILE_UI[recipe.id] ?? { title: recipe.label, sub: recipe.description, icon: 'pen' as IconName };
      const tile = el(doc, 'button', { type: 'button', className: 'tile', title: recipe.description },
        el(doc, 'span', { className: 'tile-icon' }, icon(doc, meta.icon, 18)),
        el(doc, 'span', { className: 'tile-text' }, el(doc, 'span', { className: 'tile-title', textContent: meta.title }), el(doc, 'span', { className: 'tile-sub', textContent: meta.sub })));
      if (list.length % 2 === 1 && index === list.length - 1) tile.classList.add('wide');
      tile.dataset.recipe = recipe.id;
      tile.addEventListener('click', () => generate(recipe.id, meta.title, {}));
      tiles.append(tile);
    });
    chips.replaceChildren();
    const mineList = customPrompts.filter((prompt) => (prompt.mode === 'analysis') === (mode === 'analisar'));
    for (const prompt of mineList) {
      const chip = el(doc, 'button', { type: 'button', className: 'chip', title: prompt.instruction }, icon(doc, 'pen', 14), prompt.label);
      chip.addEventListener('click', () => generate(prompt.mode === 'analysis' ? 'custom-analysis' : 'custom', prompt.label, { instruction: prompt.instruction }));
      chips.append(chip);
    }
    mine.hidden = mineList.length === 0;
    refreshControls();
  };

  const renderOutput = (): void => {
    view.cancelAnimationFrame(diffFrame);
    diffFrame = 0;
    output.replaceChildren();
    output.classList.toggle('analysis', outputMode === 'analysis');
    tabDiff.setAttribute('aria-selected', String(activeTab === 'diff'));
    tabFinal.setAttribute('aria-selected', String(activeTab === 'final'));
    if (!finalText) {
      if (busy) output.append(el(doc, 'span', { className: 'placeholder dots', textContent: outputMode === 'revision' ? 'Escrevendo a nova versão' : 'Analisando o trecho' }));
      return;
    }
    if (activeTab === 'diff' && outputMode === 'revision' && session && completed) {
      for (const part of diffWords(session.text, finalText)) {
        if (part.added) { const ins = el(doc, 'ins'); appendHighlighted(ins, part.value); output.append(ins); }
        else if (part.removed) output.append(el(doc, 'del', { textContent: part.value }));
        else output.append(part.value);
      }
    } else {
      appendHighlighted(output, finalText);
    }
  };
  const scheduleRender = (): void => {
    if (diffFrame) return;
    diffFrame = view.requestAnimationFrame(() => { diffFrame = 0; renderOutput(); });
  };

  /** Escreve o texto destacando as palavras a evitar que o modelo introduziu. */
  const appendHighlighted = (target: HTMLElement, text: string): void => {
    if (!completed || !introduced.length || outputMode !== 'revision') {
      target.append(text);
      return;
    }
    let cursor = 0;
    for (const [start, end] of introducedRanges(text, introduced)) {
      target.append(text.slice(cursor, start), el(doc, 'mark', { className: 'avoid', textContent: text.slice(start, end), title: 'Palavra a evitar' }));
      cursor = end;
    }
    target.append(text.slice(cursor));
  };

  const updateStyleWarning = (): void => {
    introduced = completed && outputMode === 'revision' && session && finalText ? findIntroducedWords(session.text, finalText) : [];
    styleWarning.hidden = introduced.length === 0;
    styleWarningText.replaceChildren(el(doc, 'b', { textContent: 'Palavras a evitar: ' }), introduced.join(', '), '. Use “Peça um ajuste” para trocá-las ou edite depois de substituir.');
  };

  const updateMeta = (): void => {
    if (!session || outputMode !== 'revision' || !completed || !finalText) {
      wordsMeta.textContent = session ? `${countWords(session.text)} pal` : '';
      changesMeta.textContent = '';
      return;
    }
    wordsMeta.textContent = `${countWords(session.text)} → ${countWords(finalText)} pal`;
    let changes = 0;
    let inChange = false;
    for (const part of diffWords(session.text, finalText)) {
      const changed = Boolean(part.added || part.removed);
      if (changed && !inChange) changes += 1;
      inChange = changed || (inChange && !part.value.trim());
    }
    changesMeta.textContent = `${changes} ${changes === 1 ? 'alteração' : 'alterações'}`;
  };

  const refreshControls = (): void => {
    const hasSession = Boolean(session);
    const valid = session?.isValid() ?? false;
    const hasOutput = completed && Boolean(finalText.trim());
    for (const tile of tiles.querySelectorAll<HTMLButtonElement>('.tile')) tile.disabled = !hasSession || busy;
    for (const chip of chips.querySelectorAll<HTMLButtonElement>('.chip')) chip.disabled = !hasSession || busy;
    askInput.disabled = !hasSession;
    askButton.disabled = !hasSession || busy;
    const revision = outputMode === 'revision';
    viewbar.hidden = !revision;
    applyButton.hidden = !revision || !session?.canApply;
    belowButton.hidden = applyButton.hidden;
    applyLabel.textContent = session?.applyLabel ?? 'Substituir no documento';
    applyButton.disabled = !hasOutput || !valid || applying || busy;
    belowButton.disabled = applyButton.disabled;
    copyButton.disabled = !hasOutput;
    copyLabel.textContent = revision ? 'Copiar' : 'Copiar análise';
    if (applyButton.hidden) {
      actions.insertBefore(copyButton, againButton);
      actions.style.gridTemplateColumns = '1fr auto';
    } else {
      row2.append(copyButton);
      actions.style.gridTemplateColumns = '';
    }
    row2.hidden = applyButton.hidden;
    againButton.replaceChildren(icon(doc, busy ? 'stop' : 'refresh', 18));
    againButton.title = busy ? 'Parar' : 'Gerar novamente';
    againButton.setAttribute('aria-label', busy ? 'Parar' : 'Gerar novamente');
    againButton.disabled = !chosenRecipe;
    adjust.hidden = !revision;
    adjustInput.disabled = !hasOutput || busy;
    adjustButton.disabled = !hasOutput || busy;

    let warningMessage: string | null = null;
    if (hasSession && !valid && session) {
      const why = session.invalidReason();
      warningMessage = `A seleção mudou${why ? ` (${why})` : ''}. Para substituir, selecione o trecho de novo e reabra o assistente. Você ainda pode copiar a sugestão.`;
    } else if (session?.warning) {
      warningMessage = session.warning;
    }
    warning.hidden = !warningMessage;
    warningText.replaceChildren(...(warningMessage ? splitWarning(warningMessage) : []));
    resultWarning.hidden = !warningMessage || !revision;
    resultWarningText.textContent = warningMessage ?? '';
  };

  /** Alarga o painel para textos longos e o mantém dentro da tela. */
  const fitPanel = (): void => {
    const length = Math.max(session?.text.length ?? 0, finalText.length);
    panel.classList.toggle('wide', length > 450 && length <= 1400);
    panel.classList.toggle('wider', length > 1400);
    view.requestAnimationFrame(() => {
      const rect = panel.getBoundingClientRect();
      if (rect.right > view.innerWidth - 8) panel.style.left = `${Math.max(8, view.innerWidth - rect.width - 8)}px`;
      if (rect.bottom > view.innerHeight - 8) panel.style.top = `${Math.max(8, view.innerHeight - rect.height - 8)}px`;
    });
  };

  const showView = (target: 'home' | 'result'): void => {
    home.hidden = target !== 'home';
    result.hidden = target !== 'result';
    setFooter(target === 'home' ? 'home' : outputMode === 'analysis' ? 'analysis' : 'result');
  };

  const showSession = (): void => {
    unsubscribe?.();
    unsubscribe = null;
    if (!session) {
      excerpt.hidden = true;
      manualBox.hidden = false;
      manualHint.textContent = options.manualHint ?? 'Cole o trecho para revisar.';
      refreshControls();
      return;
    }
    manualBox.hidden = true;
    excerpt.hidden = false;
    excerptWhere.textContent = where(session.editorLabel);
    excerptMeta.textContent = `${session.text.length.toLocaleString('pt-BR')} car · ${countWords(session.text).toLocaleString('pt-BR')} pal`;
    originalText.textContent = session.text;
    originalText.classList.add('clamp');
    originalText.classList.remove('open');
    moreButton.setAttribute('aria-expanded', 'false');
    moreLabel.textContent = 'Ver trecho completo';
    view.requestAnimationFrame(() => { moreButton.hidden = originalText.scrollHeight <= originalText.clientHeight + 2; });
    unsubscribe = session.subscribe?.(() => refreshControls()) ?? null;
    refreshControls();
  };

  // ---------- Geração ----------
  function generate(recipeId: RecipeId, title: string, extra: Pick<RecipeInput, 'instruction' | 'previousOutput'>): void {
    if (!session) return;
    cancelGeneration?.();
    stopTimer();
    chosenRecipe = recipeId;
    chosenTitle = title;
    outputMode = getRecipe(recipeId).outputMode;
    activeTab = outputMode === 'revision' ? 'diff' : 'final';
    lastInput = { text: session.text, context: session.context, sourceUrl: session.sourceUrl, pageTitle: session.pageTitle, ...extra };
    rawOutput = '';
    finalText = '';
    completed = false;
    busy = true;
    introduced = [];
    styleWarning.hidden = true;
    eyebrow.textContent = recipeId.startsWith('custom') ? 'Instrução' : outputMode === 'revision' ? 'Revisar' : 'Analisar';
    resultTitle.textContent = title;
    updateMeta();
    showView('result');
    fitPanel();
    renderOutput();
    startedAt = performance.now();
    waitLabel = 'Conectando ao provedor';
    setStatus(status, `${waitLabel}…`);
    refreshControls();
    waitTimer = setInterval(() => {
      if (busy && !finalText) setStatus(status, `${waitLabel}… ${seconds()} s`);
    }, 500);
    const tag = outputMode === 'revision' ? 'revisao' : 'resposta';
    cancelGeneration = startGeneration(recipeId, lastInput, {
      onStatus: (text) => { waitLabel = text.replace(/…$/, ''); setStatus(status, `${waitLabel}… ${seconds()} s`); },
      onToken: (token) => {
        rawOutput += token;
        // Só o conteúdo dentro da marca de resposta aparece; raciocínio e preâmbulos ficam ocultos.
        const visible = visibleWhileStreaming(rawOutput, tag);
        if (visible) {
          finalText = visible;
          setStatus(status, `Escrevendo… ${seconds()} s`);
          scheduleRender();
        } else {
          waitLabel = 'O modelo está preparando a resposta';
        }
      },
      onDone: (text) => {
        stopTimer();
        const took = seconds();
        busy = false;
        cancelGeneration = null;
        completed = true;
        const extracted = extractTagged(text || rawOutput, tag);
        const cleaned = stripResidualTags(removeIntroducedDashes(session?.text ?? '', extracted.text), session?.text ?? '');
        finalText = outputMode === 'revision' && session ? matchEdgeWhitespace(session.text, cleaned) : cleaned;
        updateMeta();
        updateStyleWarning();
        renderOutput();
        fitPanel();
        if (!finalText.trim()) setStatus(status, 'O provedor retornou uma resposta vazia.', true);
        else if (outputMode === 'analysis') setStatus(status, `Pronto em ${took} s.`);
        else if (!extracted.structured) setStatus(status, `Pronto em ${took} s, mas o modelo não usou o formato esperado. Confira se não há comentários misturados ao texto.`, true);
        else setStatus(status, session?.canApply ? `Pronto em ${took} s. Revise as diferenças antes de substituir.` : `Pronto em ${took} s. Revise e copie a sugestão.`);
        refreshControls();
        if (session?.canApply && outputMode === 'revision' && !session.keepEditorFocus) applyButton.focus({ preventScroll: true });
      },
      onError: (message, extra) => {
        stopTimer();
        busy = false;
        cancelGeneration = null;
        completed = false;
        setStatus(status, message, true);
        if (extra?.manageUsageUrl) offerManageUsage(status, extra.manageUsageUrl, true);
        else if (extra?.openOptions || /configur|chave|provedor válido|Conecte/i.test(message)) offerOptions(status);
        renderOutput();
        refreshControls();
      }
    });
  }

  const offerManageUsage = (target: HTMLElement, url: string, primary = false): void => {
    const link = el(doc, 'button', { type: 'button', className: primary ? 'link primary-link' : 'link', textContent: 'Gerenciar uso' });
    link.addEventListener('click', () => { view.open(url, '_blank', 'noopener'); });
    target.append(link);
  };

  const offerOptions = (target: HTMLElement): void => {
    const link = el(doc, 'button', { type: 'button', className: 'link', textContent: 'Abrir configurações' });
    link.addEventListener('click', () => options.onOpenOptions());
    target.append(link);
  };

  const runCustom = (): void => {
    const instruction = askInput.value.trim();
    if (!instruction) {
      askInput.focus();
      return;
    }
    generate('custom', instruction.length > 48 ? `${instruction.slice(0, 46)}…` : instruction, { instruction });
  };
  askButton.addEventListener('click', runCustom);
  askInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      runCustom();
    }
  });
  askInput.addEventListener('input', () => {
    askInput.style.height = 'auto';
    askInput.style.height = `${Math.min(160, askInput.scrollHeight)}px`;
  });

  const runAdjust = (): void => {
    const instruction = adjustInput.value.trim();
    if (!instruction || !finalText) return;
    adjustInput.value = '';
    generate('custom', `Ajuste: ${instruction.length > 40 ? `${instruction.slice(0, 38)}…` : instruction}`, { instruction, previousOutput: finalText });
  };
  adjustButton.addEventListener('click', runAdjust);
  adjustInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      runAdjust();
    }
  });

  manualArea.addEventListener('input', () => {
    if (manualArea.value.trim() && options.makeManualSession) {
      session = options.makeManualSession(manualArea.value);
      refreshControls();
    }
  });

  moreButton.addEventListener('click', () => {
    const open = originalText.classList.toggle('open');
    originalText.classList.toggle('clamp', !open);
    moreButton.setAttribute('aria-expanded', String(open));
    moreLabel.textContent = open ? 'Recolher trecho' : 'Ver trecho completo';
  });

  tabDiff.addEventListener('click', () => { activeTab = 'diff'; renderOutput(); });
  tabFinal.addEventListener('click', () => { activeTab = 'final'; renderOutput(); });

  backButton.addEventListener('click', () => {
    cancelGeneration?.();
    cancelGeneration = null;
    stopTimer();
    busy = false;
    showView('home');
    refreshControls();
  });

  againButton.addEventListener('click', () => {
    if (busy) {
      cancelGeneration?.();
      cancelGeneration = null;
      stopTimer();
      busy = false;
      setStatus(status, 'Geração interrompida.');
      renderOutput();
      refreshControls();
      return;
    }
    if (chosenRecipe && lastInput) generate(chosenRecipe, chosenTitle, { instruction: lastInput.instruction, previousOutput: lastInput.previousOutput });
  });

  copyButton.addEventListener('click', async () => {
    const copied = await copyText(finalText, ui.layer);
    if (!copied) {
      setStatus(status, 'O navegador bloqueou a cópia. Selecione o texto da sugestão e copie manualmente.', true);
      return;
    }
    const hint = session?.afterCopy?.() ?? null;
    setStatus(status, hint ?? 'Copiado.');
  });

  const apply = async (target: 'replace' | 'below' = 'replace'): Promise<void> => {
    if (!session || applyButton.disabled || applyButton.hidden) return;
    applying = true;
    refreshControls();
    setStatus(status, 'Aplicando…');
    let feedback: ApplyFeedback;
    try {
      feedback = await session.apply(target === 'below' ? composeInsertBelow(session.text, finalText) : finalText);
      if (feedback.ok && target === 'below') feedback = { ok: true, message: 'Sugestão colada abaixo do original. Ctrl+Z desfaz.' };
    } catch (error) {
      feedback = { ok: false, message: error instanceof Error ? error.message : 'Falha ao aplicar a sugestão.' };
    }
    applying = false;
    if (feedback.ok) {
      ui.toast(feedback.message);
      handle.close();
      return;
    }
    setStatus(status, feedback.message, true);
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
    const focusable = Array.from(panel.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex="0"]'))
      .filter((element) => element.offsetParent !== null);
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
      showView('home');
      showSession();
    },
    hasSession: () => Boolean(session),
    isBusy: () => busy
  };

  // ---------- Inicialização ----------
  renderTiles();
  showView('home');
  showSession();
  placeNear(panel, options.anchor, doc, 'top-right');
  void fetchProviderSummary().then((summary) => {
    if (closed) return;
    if (!summary || !summary.configured) {
      providerDot.classList.add('off');
      providerName.textContent = 'Configurar provedor';
      providerSep.hidden = true;
      providerModel.hidden = true;
      setStatus(homeStatus, 'Configure um provedor de IA para gerar sugestões.', true);
      offerOptions(homeStatus);
      return;
    }
    providerName.textContent = summary.label;
    if (summary.plan) {
      setStatus(homeStatus, 'Usando o plano ChatGPT');
      offerManageUsage(homeStatus, 'https://chatgpt.com/settings/usage');
    }
    providerModel.textContent = summary.model;
    providerSep.hidden = !summary.model;
    providerModel.hidden = !summary.model;
    providerButton.title = summary.local ? 'Processado localmente. Clique para trocar o provedor.' : `O trecho será enviado para ${summary.label}. Clique para trocar o provedor.`;
  });
  void fetchCustomPrompts().then((prompts) => {
    if (closed || !prompts.length) return;
    customPrompts = prompts;
    renderTiles();
  });
  if (!session?.keepEditorFocus) {
    if (session) askInput.focus({ preventScroll: true });
    else manualArea.focus({ preventScroll: true });
  }
  return handle;
}
