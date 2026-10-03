/** @vitest-environment node */
import { describe, expect, it } from 'vitest';
import { extractPdfBytes } from '../src/extractors/pdf.js';

function makeMinimalPdf(text: string, pageCount = 1): Uint8Array {
  const encoder = new TextEncoder();
  const stream = `BT /F1 12 Tf 72 720 Td (${text}) Tj ET`;
  const fontId = 3 + pageCount * 2;
  const pageObjects = Array.from({ length: pageCount }, (_, index) => {
    const pageId = 3 + index * 2;
    const contentId = pageId + 1;
    return [
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`,
      `${contentId} 0 obj\n<< /Length ${encoder.encode(stream).length} >>\nstream\n${stream}\nendstream\nendobj\n`
    ];
  }).flat();
  const kids = Array.from({ length: pageCount }, (_, index) => `${3 + index * 2} 0 R`).join(' ');
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    `2 0 obj\n<< /Type /Pages /Kids [${kids}] /Count ${pageCount} >>\nendobj\n`,
    ...pageObjects,
    `${fontId} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`
  ];
  const parts = ['%PDF-1.7\n'];
  const offsets = [0];
  for (const object of objects) {
    offsets.push(encoder.encode(parts.join('')).length);
    parts.push(object);
  }
  const xrefOffset = encoder.encode(parts.join('')).length;
  parts.push(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`);
  for (const offset of offsets.slice(1)) parts.push(`${String(offset).padStart(10, '0')} 00000 n \n`);
  parts.push(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`);
  return encoder.encode(parts.join(''));
}

describe('PDF extraction', () => {
  it('extracts selectable text from a local PDF without a network provider', async () => {
    const result = await extractPdfBytes(makeMinimalPdf('PDF extraction smoke marker'), 'local-fixture.pdf');
    expect(result.title).toBe('local-fixture.pdf');
    expect(result.pageCount).toBe(1);
    expect(result.text).toContain('PDF extraction smoke marker');
    expect(result.truncated).toBe(false);
  });

  it('rejects PDFs whose page count exceeds the extraction budget', async () => {
    await expect(extractPdfBytes(makeMinimalPdf('page', 1_001))).rejects.toThrow(/1\.000 páginas/);
  });
});
