import { Readability } from '@mozilla/readability';

export interface ExtractedContent {
  kind: 'webpage' | 'youtube-transcript';
  title: string;
  url: string;
  text: string;
  truncated: boolean;
  warning?: string;
}

const MAX_TEXT_CHARS = 120_000;

function limitText(text: string): { text: string; truncated: boolean } {
  const normalized = text.replace(/\u00a0/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return normalized.length > MAX_TEXT_CHARS
    ? { text: normalized.slice(0, MAX_TEXT_CHARS), truncated: true }
    : { text: normalized, truncated: false };
}

export function extractPageContent(doc: Document, url = doc.location?.href ?? ''): ExtractedContent {
  const clone = doc.cloneNode(true) as Document;
  const article = new Readability(clone, { charThreshold: 80 }).parse();
  const content = article?.textContent || clone.querySelector('main, article')?.textContent || clone.body?.textContent || '';
  const limited = limitText(content);
  return {
    kind: 'webpage',
    title: article?.title?.trim() || doc.title || url,
    url,
    text: limited.text,
    truncated: limited.truncated,
    warning: limited.truncated ? `Conteúdo limitado a ${MAX_TEXT_CHARS.toLocaleString('pt-BR')} caracteres.` : undefined
  };
}

export function extractVisibleYouTubeTranscript(doc: Document, url: string): ExtractedContent & { available: boolean } {
  let host = '';
  try { host = new URL(url).hostname; } catch { /* invalid URL */ }
  if (!/(^|\.)youtube\.com$/i.test(host)) {
    return { kind: 'youtube-transcript', title: doc.title || url, url, text: '', truncated: false, available: false, warning: 'A aba atual não é uma página do YouTube.' };
  }

  const selectorGroups = [
    'ytd-transcript-segment-renderer .segment-text',
    '[data-purpose="transcript-segment"]',
    'ytd-transcript-segment-renderer'
  ];
  let nodes: Element[] = [];
  for (const selector of selectorGroups) {
    nodes = Array.from(doc.querySelectorAll(selector));
    if (nodes.length) break;
  }
  const lines = nodes.map((node) => (node.textContent ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^\d{1,2}:\d{2}(?::\d{2})?(?:\s+|$)/, '').trim())
    .filter((line) => line && !/^\d{1,2}:\d{2}(?::\d{2})?$/.test(line))
    .join(' '))
    .filter(Boolean);
  const limited = limitText(lines.join('\n'));
  const available = limited.text.length > 0;
  return {
    kind: 'youtube-transcript',
    title: doc.title || url,
    url,
    text: limited.text,
    truncated: limited.truncated,
    available,
    warning: available
      ? limited.truncated ? `Transcrição limitada a ${MAX_TEXT_CHARS.toLocaleString('pt-BR')} caracteres.` : undefined
      : 'Nenhuma transcrição visível foi encontrada. Abra a transcrição do YouTube e tente novamente.'
  };
}
