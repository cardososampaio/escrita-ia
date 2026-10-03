import { isRecipeId, type RecipeId, type RecipeInput } from '../recipes/catalog.js';

const LIMITS = { text: 120_000, context: 10_000, pageTitle: 512, sourceUrl: 2_048, instruction: 2_000, previousOutput: 120_000 } as const;

type OptionalField = 'context' | 'pageTitle' | 'sourceUrl' | 'instruction' | 'previousOutput';

const LABELS: Record<OptionalField, string> = {
  context: 'O contexto',
  pageTitle: 'O título',
  sourceUrl: 'A URL de origem',
  instruction: 'A instrução',
  previousOutput: 'A versão anterior'
};

export interface ValidatedGenerationRequest {
  recipeId: RecipeId;
  input: RecipeInput;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function optionalString(input: Record<string, unknown>, key: OptionalField): string | undefined {
  const value = input[key];
  if (value === undefined) return undefined;
  const maximum = LIMITS[key];
  if (typeof value !== 'string') throw new Error(`${LABELS[key]} precisa ser texto.`);
  if (value.length > maximum) throw new Error(`${LABELS[key]} excede o limite de ${maximum.toLocaleString('pt-BR')} caracteres.`);
  return value;
}

export function validateGenerationRequest(value: unknown): ValidatedGenerationRequest {
  if (!isRecord(value) || value.type !== 'GENERATE') throw new Error('A solicitação de geração está malformada.');
  if (!isRecipeId(value.recipeId)) throw new Error('Tarefa não suportada pela extensão.');
  if (!isRecord(value.input)) throw new Error('Os dados da tarefa estão malformados.');

  const text = value.input.text;
  if (typeof text !== 'string' || !text.trim()) throw new Error('O trecho está vazio ou não é texto.');
  if (text.length > LIMITS.text) throw new Error('O trecho excede o limite de 120.000 caracteres.');

  const input: RecipeInput = { text };
  for (const key of Object.keys(LABELS) as OptionalField[]) {
    const field = optionalString(value.input, key);
    if (field !== undefined) input[key] = field;
  }
  if ((value.recipeId === 'custom' || value.recipeId === 'custom-analysis') && !input.instruction?.trim()) throw new Error('Escreva uma instrução antes de gerar.');
  return { recipeId: value.recipeId, input };
}
