import { describe, expect, it } from 'vitest';
import { extractPageContent, extractVisibleYouTubeTranscript } from '../src/extractors/content.js';

describe('content extractors', () => {
  it('extracts readable page text without navigation chrome', () => {
    document.body.innerHTML = `<nav>menu irrelevante</nav><main><article><h1>Participação digital</h1><p>${'Este artigo analisa instituições participativas e comunicação pública. '.repeat(10)}</p></article></main>`;
    document.title = 'Estudo';

    const result = extractPageContent(document, 'https://example.test/artigo');

    expect(result.title).toBe('Estudo');
    expect(result.text).toContain('instituições participativas');
    expect(result.text).not.toContain('menu irrelevante');
  });

  it('reads YouTube transcript only when the transcript segments are present in the page', () => {
    document.body.innerHTML = '<ytd-transcript-segment-renderer>00:01\nPrimeiro trecho</ytd-transcript-segment-renderer><ytd-transcript-segment-renderer>00:04\nSegundo trecho</ytd-transcript-segment-renderer>';

    const result = extractVisibleYouTubeTranscript(document, 'https://www.youtube.com/watch?v=test');

    expect(result.available).toBe(true);
    expect(result.text).toContain('Primeiro trecho');
    expect(result.text).toContain('Segundo trecho');
  });

  it('prefers transcript text nodes, avoids parent-child duplication, and strips inline timestamps', () => {
    document.body.innerHTML = '<ytd-transcript-segment-renderer><span class="segment-text">00:01 First sentence</span></ytd-transcript-segment-renderer><ytd-transcript-segment-renderer><span class="segment-text">00:04 Second sentence</span></ytd-transcript-segment-renderer>';

    const result = extractVisibleYouTubeTranscript(document, 'https://www.youtube.com/watch?v=test');

    expect(result.text).toBe('First sentence\nSecond sentence');
  });

  it('does not pretend to have a YouTube transcript when none is visible', () => {
    document.body.innerHTML = '<main>Descrição do vídeo sem transcrição</main>';

    expect(extractVisibleYouTubeTranscript(document, 'https://www.youtube.com/watch?v=test').available).toBe(false);
  });
});
