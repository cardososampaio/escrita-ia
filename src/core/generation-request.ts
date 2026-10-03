import type { RecipeId, RecipeInput } from '../recipes/catalog.js';

const RECIPE_IDS: readonly RecipeId[] = ['proofread-pt', 'clarity-pt', 'translate-en', 'summarize'];
const LIMITS = { text: 120_000, context: 10_000, pageTitle: 512, sourceUrl: 2_048 } as const;

export interface ValidatedGenerationRequest {
  recipeId: RecipeId;
  input: RecipeInput;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function optionalString(input: Record<string, unknown>, key: 'context' | 'pageTitle' | 'sourceUrl', maximum: number): string | undefined {
  const value = input[key];
  if (value === undefined) return undefined;
  const label = key === 'pageTitle' ? 'O título' : key === 'sourceUrl' ? 'A URL de origem' : 'O contexto';
  if (typeof value !== 'string') throw new Error(`${label} precisa ser texto.`);
  if (value.length > maximum) throw new Error(`${label} excede o limite de ${maximum.toLocaleString('pt-BR')} caracteres.`);
  return value;
}

export function validateGenerationRequest(value: unknown): ValidatedGenerationRequest {
  if (!isRecord(value) || value.type !== 'GENERATE') throw new Error('A solicitação de geração está malformada.');
  if (typeof value.recipeId !== 'string' || !RECIPE_IDS.includes(value.recipeId as RecipeId)) {
    throw new Error('Tarefa não suportada pela extensão.');
  }
  if (!isRecord(value.input)) throw new Error('Os dados da tarefa estão malformados.');

  const text = value.input.text;
  if (typeof text !== 'string' || !text.trim()) throw new Error('O trecho está vazio ou não é texto.');
  if (text.length > LIMITS.text) throw new Error('O trecho excede o limite de 120.000 caracteres.');

  return {
    recipeId: value.recipeId as RecipeId,
    input: {
      text,
      context: optionalString(value.input, 'context', LIMITS.context),
      pageTitle: optionalString(value.input, 'pageTitle', LIMITS.pageTitle),
      sourceUrl: optionalString(value.input, 'sourceUrl', LIMITS.sourceUrl)
    }
  };
}
