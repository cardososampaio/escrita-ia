import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs';

const MAX_BYTES = 100 * 1024 * 1024;
const MAX_PAGES = 1_000;
const MAX_TEXT_CHARS = 120_000;

export interface PdfExtraction {
  title: string;
  pageCount: number;
  text: string;
  truncated: boolean;
}

let pdfStandardFontDataUrl: string | undefined;

export function configurePdfWorker(workerUrl?: string, standardFontUrl?: string): void {
  if (workerUrl) GlobalWorkerOptions.workerSrc = workerUrl;
  pdfStandardFontDataUrl = standardFontUrl;
}

export async function extractPdfFile(file: File): Promise<PdfExtraction> {
  if (file.size === 0) throw new Error('O arquivo PDF está vazio.');
  if (file.size > MAX_BYTES) throw new Error('O PDF excede o limite local de 100 MB.');
  if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
    throw new Error('Selecione um arquivo PDF.');
  }
  return extractPdfBytes(new Uint8Array(await file.arrayBuffer()), file.name);
}

export async function extractPdfBytes(data: Uint8Array, title = 'Documento PDF'): Promise<PdfExtraction> {
  const task = getDocument({ data, standardFontDataUrl: pdfStandardFontDataUrl });
  const pdf = await task.promise;
  const pages: string[] = [];
  let length = 0;
  let truncated = false;
  try {
    if (pdf.numPages > MAX_PAGES) throw new Error(`O PDF excede o limite local de ${MAX_PAGES.toLocaleString('pt-BR')} páginas.`);
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const pageText = content.items.map((item) => 'str' in item ? item.str : '').filter(Boolean).join(' ');
      const separator = pages.length ? '\n\n' : '';
      const remaining = MAX_TEXT_CHARS - length - separator.length;
      if (remaining <= 0) {
        truncated = true;
        break;
      }
      if (pageText.length > remaining) {
        pages.push(separator + pageText.slice(0, remaining));
        truncated = true;
        break;
      }
      pages.push(separator + pageText);
      length += separator.length + pageText.length;
    }
    return { title, pageCount: pdf.numPages, text: pages.join('').trim(), truncated };
  } finally {
    await task.destroy();
  }
}
