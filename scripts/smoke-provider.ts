// Teste de fumaça com um provedor real, fora do navegador (usa o mesmo código da extensão).
// Uso: npm run smoke -- <modelo-ollama> [receita]
import { buildMessages, type RecipeId } from '../src/recipes/catalog.js';
import { extractRevisedText } from '../src/recipes/output.js';
import { generateText } from '../src/providers/generate.js';

const model = process.argv[2];
const recipe = (process.argv[3] ?? 'proofread-pt') as RecipeId;
if (!model) {
  console.error('Informe o modelo: npm run smoke -- LiquidAI/lfm2.5-350m:latest');
  process.exit(1);
}
const text = 'os dado mostra que a participação politica aumentou muito nos ultimos anos, mas os autor não explica porque.';
const started = Date.now();
const raw = await generateText({ type: 'ollama', baseUrl: process.env.OLLAMA_URL ?? 'http://127.0.0.1:11434', model }, buildMessages(recipe, { text }));
const extracted = extractRevisedText(raw);
console.log(JSON.stringify({ model, recipe, ms: Date.now() - started, structured: extracted.structured, result: extracted.text, raw: raw.slice(0, 400) }, null, 2));
