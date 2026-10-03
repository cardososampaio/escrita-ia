/** Comandos salvos pelo usuário ("Meus comandos"), executados pelas recipes `custom` / `custom-analysis`. */
export interface CustomPrompt {
  id: string;
  label: string;
  instruction: string;
  mode: 'revision' | 'analysis';
}

export const CUSTOM_PROMPTS_KEY = 'customPrompts';
export const MAX_CUSTOM_PROMPTS = 30;
const LIMITS = { label: 60, instruction: 2_000 } as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Valida um comando; devolve null quando inválido (nunca lança, para tolerar dados antigos). */
export function normalizeCustomPrompt(value: unknown): CustomPrompt | null {
  if (!isRecord(value)) return null;
  const label = typeof value.label === 'string' ? value.label.trim() : '';
  const instruction = typeof value.instruction === 'string' ? value.instruction.trim() : '';
  if (!label || !instruction || label.length > LIMITS.label || instruction.length > LIMITS.instruction) return null;
  const mode = value.mode === 'analysis' ? 'analysis' : 'revision';
  const id = typeof value.id === 'string' && /^[a-z0-9-]{1,64}$/.test(value.id) ? value.id : `cmd-${Math.random().toString(36).slice(2, 10)}`;
  return { id, label, instruction, mode };
}

export function normalizeCustomPrompts(value: unknown): CustomPrompt[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: CustomPrompt[] = [];
  for (const raw of value) {
    const prompt = normalizeCustomPrompt(raw);
    if (!prompt || seen.has(prompt.id)) continue;
    seen.add(prompt.id);
    result.push(prompt);
    if (result.length >= MAX_CUSTOM_PROMPTS) break;
  }
  return result;
}

/** Importa JSON exportado (lista de comandos), validando cada item. */
export function parseCustomPromptsJson(json: string): CustomPrompt[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error('O arquivo não é um JSON válido.');
  }
  const list = isRecord(parsed) && Array.isArray(parsed.commands) ? parsed.commands : parsed;
  const prompts = normalizeCustomPrompts(list);
  if (!prompts.length) throw new Error('Nenhum comando válido encontrado (cada item precisa de "label" e "instruction").');
  return prompts;
}

export function exportCustomPromptsJson(prompts: CustomPrompt[]): string {
  return JSON.stringify({ format: 'escrita-academica-comandos', version: 1, commands: prompts }, null, 2);
}

export const EXAMPLE_PROMPTS: CustomPrompt[] = [
  { id: 'cmd-abnt-voz-ativa', label: 'Voz ativa', instruction: 'Reescreva usando voz ativa sempre que possível, sem mudar o sentido.', mode: 'revision' },
  { id: 'cmd-titulo', label: 'Sugerir títulos', instruction: 'Sugira 5 títulos acadêmicos curtos e precisos para este trecho.', mode: 'analysis' }
];
